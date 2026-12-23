"""Capture webcam frames independently of model inference and the browser."""
import json
from threading import Condition, Event, Lock, Thread
from time import monotonic
from urllib.request import Request, urlopen

import cv2
from flask import Blueprint, Response, jsonify, request

from parking_tracks import ParkingTracks


def send(path, body, content_type, method="POST"):
    req = Request("http://127.0.0.1:8765/internal/" + path, data=body,
                  headers={"Content-Type": content_type}, method=method)
    try:
        with urlopen(req, timeout=0.25):
            pass
    except OSError:
        pass


def jpeg(frame):
    ok, encoded = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 65])
    return encoded.tobytes() if ok else None


def annotated_image(frame, boxes):
    result = frame.copy()
    height, width = result.shape[:2]
    for x1, y1, x2, y2, kind, score in boxes:
        a, b, c, d = int(x1 * width), int(y1 * height), int(x2 * width), int(y2 * height)
        color = (166, 225, 75) if kind == 0 else (60, 195, 255)
        label = ("Kosong" if kind == 0 else "Terisi") + f" {score:.0%}"
        cv2.rectangle(result, (a, b), (c, d), color, 2)
        cv2.putText(result, label, (a, max(13, b-3)), cv2.FONT_HERSHEY_SIMPLEX,
                    .43, color, 1, cv2.LINE_AA)
    return jpeg(result)


class Camera:
    def __init__(self, detector, model_lock):
        self.detector = detector
        self.model_lock = model_lock
        self.lock = Lock()
        self.share_lock = Lock()
        self.frames = Condition()
        self.stop = Event()
        self.thread = None
        self.raw = None
        self.result = None
        self.sample = None
        self.share = False
        self.confidence = .25
        self.status = {"phase": "idle"}
        self.seq = 0

    def halt(self):
        self.stop.set()
        with self.frames:
            self.frames.notify_all()

    def capture(self, index, size):
        capture = None
        inference = None
        error = None
        try:
            capture = cv2.VideoCapture(index, cv2.CAP_DSHOW)
            if not capture.isOpened():
                capture.release()
                capture = cv2.VideoCapture(index)
            if not capture.isOpened():
                raise RuntimeError("Kamera tidak bisa dibuka. Coba nomor lain atau tutup aplikasi yang memakai webcam.")
            capture.set(cv2.CAP_PROP_FRAME_WIDTH, 640)
            capture.set(cv2.CAP_PROP_FRAME_HEIGHT, 480)
            inference = Thread(target=self.detect, args=(size,), daemon=True)
            inference.start()
            next_preview = 0
            while not self.stop.is_set():
                ok, frame = capture.read()
                if self.stop.is_set():
                    break
                if not ok:
                    raise RuntimeError("Koneksi kamera terputus.")
                now = monotonic()
                height, width = frame.shape[:2]
                target = min(width, 480)
                raw = cv2.resize(frame, (target, max(1, round(target * height / width))),
                                 interpolation=cv2.INTER_AREA)
                with self.frames:
                    self.sample = (now, raw)
                    self.frames.notify()
                if now >= next_preview:
                    next_preview = now + .10
                    image = jpeg(raw)
                    if image:
                        self.seq += 1
                        self.raw = (self.seq, image)
                        with self.share_lock:
                            if self.share and not self.stop.is_set():
                                send("preview", image, "image/jpeg")
                self.stop.wait(.015)
        except Exception as exc:
            error = str(exc)
        finally:
            self.halt()
            if capture is not None:
                capture.release()
            self.raw = self.result = self.sample = None
            with self.share_lock:
                if self.share:
                    send("preview", None, "image/jpeg", "DELETE")
                self.share = False
            if inference is not None:
                inference.join()
            send("detection", b'{"source":"stopped"}', "application/json")
            error = error or self.status.get("error")
            self.status = {"phase": "error", "error": error} if error else {"phase": "idle"}

    def detect(self, size):
        try:
            with self.model_lock:
                backend = self.detector.prepare(size)
            previous_sample = None
            previous_scene = None
            previous_threshold = None
            tracks = ParkingTracks()
            last_status = 0
            while not self.stop.is_set():
                with self.frames:
                    self.frames.wait_for(lambda: self.stop.is_set() or self.sample is not previous_sample)
                    sample = self.sample
                if self.stop.is_set():
                    break
                previous_sample = sample
                captured, raw = sample
                threshold = self.confidence
                scene = cv2.resize(raw, (24, 14), interpolation=cv2.INTER_AREA)
                if previous_threshold != threshold or (previous_scene is not None and cv2.absdiff(scene, previous_scene).mean() > .16 * 255):
                    tracks = ParkingTracks()
                previous_scene, previous_threshold = scene, threshold
                detect_frame = raw
                if max(raw.shape[:2]) > size:
                    scale = size / max(raw.shape[:2])
                    detect_frame = cv2.resize(raw, (round(raw.shape[1]*scale), round(raw.shape[0]*scale)),
                                              interpolation=cv2.INTER_AREA)
                with self.model_lock:
                    result = self.detector.predict(detect_frame, size, max(.05, max(.08, threshold-.07)-.07))
                if self.stop.is_set():
                    break
                boxes = tracks.update(result["boxes"], captured, threshold)
                empty = sum(box[4] == 0 for box in boxes)
                image = annotated_image(raw, boxes)
                self.result = (captured, image) if image else None
                finished = monotonic()
                payload = dict(source="camera", size=size, confidence=threshold, empty=empty,
                               occupied=len(boxes)-empty, inference_ms=result["inference_ms"],
                               latency_ms=round((finished-captured)*1000))
                self.status = dict(payload, phase="running", backend=backend)
                if finished - last_status >= .25:
                    send("detection", json.dumps(payload).encode(), "application/json")
                    last_status = finished
                self.stop.wait(.04)
        except Exception as exc:
            self.status = {"phase": "error", "error": str(exc)}
            self.halt()


def camera_routes(detector, model_lock):
    camera = Camera(detector, model_lock)
    api = Blueprint("usb_camera", __name__, url_prefix="/api/usb")

    @api.before_request
    def local_only():
        if (request.remote_addr != "127.0.0.1" or request.host != "127.0.0.1:5000"
                or request.headers.get("Origin") not in (None, "http://127.0.0.1:5000")):
            return jsonify(error="Khusus monitor laptop."), 403

    @api.get("/status")
    def status():
        return jsonify({**camera.status, "shared": camera.share})

    @api.get("/frame")
    def frame():
        source = camera.result if request.args.get("view") == "result" else camera.raw
        if not source or str(source[0]) == request.args.get("after"):
            return Response(status=204)
        seq, image = source
        return Response(image, mimetype="image/jpeg", headers={"X-Frame": str(seq)})

    @api.post("/control")
    def control():
        data = request.get_json(silent=True)
        if not isinstance(data, dict):
            return jsonify(error="Perintah tidak valid."), 400
        action = data.get("action")
        with camera.lock:
            if action == "stop":
                camera.halt()
                return jsonify(accepted=True)
            if action not in ("start", "options"):
                return jsonify(error="Perintah tidak dikenal."), 400
            confidence = data.get("confidence")
            if not isinstance(confidence, (int, float)) or not .05 <= confidence <= .95:
                return jsonify(error="Ambang tidak valid."), 400
            if action == "start":
                size, index = data.get("size"), data.get("index")
                if type(size) is not int or size not in (320, 416, 480, 640) or type(index) is not int or not 0 <= index <= 20:
                    return jsonify(error="Pilihan kamera tidak valid."), 400
                if camera.thread and camera.thread.is_alive():
                    return jsonify(error="Kamera masih aktif atau sedang berhenti."), 409
                camera.stop.clear()
                camera.status = {"phase": "loading", "size": size, "confidence": confidence}
            camera.confidence = confidence
            with camera.share_lock:
                share = data.get("share") is True
                if camera.share and not share:
                    send("preview", None, "image/jpeg", "DELETE")
                camera.share = share
            if action == "start":
                camera.thread = Thread(target=camera.capture, args=(index, size), daemon=True)
                camera.thread.start()
        return jsonify(accepted=True)

    return api
