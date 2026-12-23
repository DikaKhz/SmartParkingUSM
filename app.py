"""SmartParkingUSM v3. Aplikasi webcam lokal untuk Chrome dan Edge."""

from hashlib import file_digest
import logging
from pathlib import Path
import shutil
from statistics import median
from tempfile import TemporaryDirectory
from threading import Lock
from time import perf_counter

from flask import Flask, jsonify, render_template, request
from mqtt_bridge import bridge


ROOT = Path(__file__).resolve().parent
SIZES = (320, 416, 480, 640)


def class_ids(names):
    if isinstance(names, list):
        names = dict(enumerate(names))
    by_name = {str(name).strip().lower(): int(index) for index, name in names.items()}
    try:
        return by_name["slot_kosong"], by_name["slot_terisi"]
    except KeyError as exc:
        raise ValueError("best.pt harus memuat kelas slot_kosong dan slot_terisi.") from exc


class Detector:
    def __init__(self, weights, cache):
        self.weights = Path(weights)
        self.cache = Path(cache)
        self.model = None
        self.key = None
        self.options = {}
        self.ids = ()
        self.backend = None

    def _onnx_path(self, torch_model, size):
        self.cache.mkdir(exist_ok=True)
        with self.weights.open("rb") as weights:
            digest = file_digest(weights, "sha256").hexdigest()
        # Export in a temporary directory so an interrupted export cannot poison the cache.
        path = self.cache / f"{digest[:24]}-{size}-fp32-v1.onnx"
        if not path.is_file():
            with TemporaryDirectory(dir=self.cache) as temporary:
                copy_path = Path(temporary) / self.weights.name
                shutil.copyfile(self.weights, copy_path)
                exported = torch_model(str(copy_path), task="detect").export(
                    format="onnx", imgsz=size, dynamic=False, simplify=False, device="cpu",
                )
                Path(exported).replace(path)
        return path

    def prepare(self, size):
        if not self.weights.is_file():
            raise FileNotFoundError("Letakkan best.pt di folder yang sama dengan app.py.")
        stat = self.weights.stat()
        key = (stat.st_mtime_ns, stat.st_size, size)
        if self.key == key:
            return self.backend

        import numpy as np
        import torch
        from ultralytics import YOLO

        torch.set_num_threads(min(4, torch.get_num_threads()))
        base = YOLO(str(self.weights), task="detect")
        if base.task != "detect":
            raise ValueError("Gunakan best.pt dari training object detection.")
        ids = class_ids(base.names)
        sample = np.zeros((int(size * 0.75), size, 3), dtype=np.uint8)

        if torch.cuda.is_available():
            try:
                model, options = base, {"device": 0, "half": True}
                model.predict(source=sample, imgsz=size, verbose=False, **options)
                backend = "GPU NVIDIA"
            except Exception as exc:
                app.logger.warning("GPU tidak siap, beralih ke CPU: %s", exc)
                base = YOLO(str(self.weights), task="detect")
                model, options, backend = self._prepare_cpu(YOLO, base, sample, size)
        else:
            model, options, backend = self._prepare_cpu(YOLO, base, sample, size)

        self.model, self.key = model, key
        self.options, self.ids, self.backend = options, ids, backend
        return backend

    def _prepare_cpu(self, yolo, base, sample, size):
        options = {"device": "cpu"}
        params = dict(source=sample, imgsz=size, verbose=False, **options)
        base.predict(**params)
        try:
            import onnxruntime  # Installed by the launcher; check before exporting.

            path = self._onnx_path(yolo, size)
            accelerated = yolo(str(path), task="detect")
            result = accelerated.predict(**params)[0]
            if class_ids(result.names) != class_ids(base.names):
                raise ValueError("Urutan kelas pada cache ONNX berbeda dari bobot asli.")
            timings = []
            for model in (base, accelerated):
                samples = []
                for _ in range(3):
                    started = perf_counter()
                    model.predict(**params)
                    samples.append(perf_counter() - started)
                timings.append(median(samples))
            if timings[1] < timings[0]:
                return accelerated, options, "CPU · ONNX"
        except Exception as exc:
            app.logger.warning("ONNX tidak siap, memakai PyTorch CPU: %s", exc)
        return base, options, "CPU · PyTorch"

    def predict(self, image, size, confidence):
        if self.key is None or self.key[-1] != size:
            raise RuntimeError("Model belum siap untuk ukuran deteksi ini.")
        started = perf_counter()
        result = self.model.predict(
            source=image, imgsz=size, conf=confidence, classes=list(self.ids),
            max_det=300, verbose=False, **self.options,
        )[0]
        h, w = image.shape[:2]
        boxes = []
        counts = [0, 0]
        if result.boxes is not None:
            for x1, y1, x2, y2, score, class_id in result.boxes.cpu().data.tolist():
                if class_id not in self.ids or x1 >= x2 or y1 >= y2:
                    continue
                index = self.ids.index(class_id)
                counts[index] += 1
                boxes.append([
                    round(x1 / w, 5), round(y1 / h, 5), round(x2 / w, 5), round(y2 / h, 5),
                    index, round(score, 3),
                ])
        return {
            "boxes": boxes, "empty": counts[0], "occupied": counts[1],
            "inference_ms": round((perf_counter() - started) * 1000),
        }


app = Flask(__name__)
app.register_blueprint(bridge)
app.config["MAX_CONTENT_LENGTH"] = 512 * 1024
monitor = Detector(ROOT / "best.pt", ROOT / "model_cache")
model_lock = Lock()
from camera_service import camera_routes
app.register_blueprint(camera_routes(monitor, model_lock))


@app.after_request
def configure_response(response):
    if request.path.startswith("/api/") or request.path == "/":
        response.headers["Cache-Control"] = "no-store"
    return response


@app.get("/")
def index():
    return render_template("index.html")


@app.post("/api/prepare")
def prepare():
    data = request.get_json(silent=True)
    size = data.get("size") if isinstance(data, dict) else None
    if type(size) is not int or size not in SIZES:
        return jsonify(error="Ukuran deteksi tidak didukung."), 400
    if not model_lock.acquire(blocking=False):
        return jsonify(error="Model masih menyiapkan atau memproses cuplikan."), 409
    try:
        return jsonify(backend=monitor.prepare(size))
    except (FileNotFoundError, ValueError) as exc:
        return jsonify(error=str(exc)), 422
    except Exception:
        app.logger.exception("Gagal menyiapkan model.")
        return jsonify(error="Model gagal disiapkan. Lihat detail pada terminal."), 500
    finally:
        model_lock.release()


@app.post("/api/predict")
def predict():
    import cv2
    import numpy as np

    size = request.args.get("size", type=int)
    confidence = request.args.get("confidence", type=float)
    if size not in SIZES or confidence is None or not 0.05 <= confidence <= 0.95:
        return jsonify(error="Ukuran deteksi atau ambang tidak valid."), 400
    if request.mimetype != "image/jpeg":
        return jsonify(error="Format cuplikan harus JPEG."), 415
    if not model_lock.acquire(blocking=False):
        return jsonify(error="Model masih memproses cuplikan lain."), 409
    try:
        if monitor.key is None or monitor.key[-1] != size:
            return jsonify(error="Model belum siap untuk ukuran ini."), 409
        jpeg = request.get_data(cache=False)
        image = cv2.imdecode(np.frombuffer(jpeg, dtype=np.uint8), cv2.IMREAD_COLOR) if jpeg else None
        if image is None or max(image.shape[:2]) > size:
            return jsonify(error="Cuplikan webcam tidak valid."), 400
        return jsonify(monitor.predict(image, size, confidence))
    except Exception:
        app.logger.exception("Gagal memproses cuplikan.")
        return jsonify(error="Deteksi gagal. Lihat detail pada terminal."), 500
    finally:
        model_lock.release()


if __name__ == "__main__":
    import cv2

    cv2.setNumThreads(1)
    logging.getLogger("werkzeug").setLevel(logging.WARNING)
    print("Buka http://127.0.0.1:5000 di Chrome atau Edge. Tekan Ctrl+C untuk menutup.", flush=True)
    app.run(host="127.0.0.1", port=5000, threaded=True, use_reloader=False)
