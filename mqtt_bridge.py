"""Forward detection counts and optional JPEG previews to the local receiver."""

import json
from urllib.error import URLError
from urllib.request import Request, urlopen

from flask import Blueprint, jsonify, request

bridge = Blueprint("parking_mqtt", __name__)


@bridge.before_request
def require_local_monitor():
    if request.remote_addr != "127.0.0.1" or request.host != "127.0.0.1:5000":
        return jsonify(error="Buka monitor dari 127.0.0.1:5000."), 403
    if request.headers.get("Origin") not in (None, "http://127.0.0.1:5000"):
        return jsonify(error="Permintaan harus berasal dari monitor parkir."), 403


def forward(path, method, content_type=None, body=None):
    headers = {"Content-Type": content_type} if content_type else {}
    outgoing = Request(
        f"http://127.0.0.1:8765/internal/{path}",
        data=body,
        headers=headers,
        method=method,
    )
    try:
        with urlopen(outgoing, timeout=1.0) as response:
            if response.status == 202:
                return jsonify(accepted=True), 202
    except (URLError, TimeoutError):
        pass
    return jsonify(error="Layanan penerima belum tersedia."), 503


@bridge.post("/api/mqtt-status")
def mqtt_status():
    if request.content_length is None or request.content_length > 1024:
        return jsonify(error="Ukuran pesan tidak valid."), 400
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify(error="Pesan status harus berupa JSON."), 400
    payload = {key: data.get(key) for key in ("empty", "occupied", "inference_ms", "source")}
    return forward("detection", "POST", "application/json", json.dumps(payload).encode())


@bridge.route("/api/mqtt-preview", methods=["POST", "DELETE"])
def mqtt_preview():
    if request.method == "DELETE":
        return forward("preview", "DELETE")
    if request.mimetype != "image/jpeg" or not request.content_length or request.content_length > 96000:
        return jsonify(error="Cuplikan harus berupa JPEG berukuran maksimal 96 KB."), 400
    return forward("preview", "POST", "image/jpeg", request.get_data())
