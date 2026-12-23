"use strict";

const byId = id => document.getElementById(id);
const video = byId("preview");
const resultCanvas = byId("result");
const resultContext = resultCanvas.getContext("2d");
function fitCameraFrame() {
  const width = video.videoWidth;
  const height = video.videoHeight;
  if (width && height && (video.srcObject || session?.fileUrl)) {
    document.documentElement.style.setProperty("--feed-ratio", width + " / " + height);
  }
}
video.addEventListener("loadedmetadata", fitCameraFrame);
video.addEventListener("resize", fitCameraFrame);

const controls = ["camera", "size", "video-file"];
const frameInterval = 100;
const staleAfter = 1200;
const requestTimeout = 2700;
const fileSource = "local-file";
let session = null;

function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const label = theme === "dark" ? "Mode terang" : "Mode gelap";
  byId("theme-label").textContent = label;
  byId("theme").setAttribute("aria-checked", String(theme === "dark"));
  byId("theme").title = "Aktifkan " + label.toLowerCase();
}

setTheme(document.documentElement.dataset.theme ||
  (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
byId("theme").addEventListener("click", () => {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  setTheme(next);
  try { localStorage.setItem("parking-theme", next); } catch {}
});

const format = new Intl.NumberFormat("id-ID", {maximumFractionDigits: 1});
const clock = new Intl.DateTimeFormat("id-ID", {hour: "2-digit", minute: "2-digit", second: "2-digit"});

byId("confidence").addEventListener("input", () => {
  const slider = byId("confidence");
  const value = Number(slider.value);
  if (session && session.confidence !== value) {
    session.confidence = value;
    session.stabilizer.reset();
  }
  slider.style.setProperty("--progress", (100 * (value - Number(slider.min)) / (Number(slider.max) - Number(slider.min))) + "%");
  byId("confidence-value").textContent = value.toFixed(2).replace(".", ",");
});

function setStatus(phase, label) {
  if (byId("status").dataset.phase === phase && byId("status-text").textContent === label) return;
  byId("status").dataset.phase = phase;
  byId("status-text").textContent = label;
}

function message(text = "", kind = "") {
  const node = byId("message");
  if (node.textContent !== text) node.textContent = text;
  node.dataset.kind = kind;
  node.hidden = !text;
}

function clearResult(hint) {
  byId("result").hidden = true;
  byId("result").removeAttribute("data-stale");
  byId("result-placeholder").hidden = false;
  byId("result-message").textContent = hint;
  for (const id of ["total", "empty", "occupied", "inference-latency", "end-to-end"]) {
    byId(id).textContent = "—";
  }
  byId("detect-fps").textContent = "— deteksi/dtk";
  byId("captured").textContent = "Belum ada hasil";
}

async function loadCameras() {
  const selector = byId("camera");
  const previous = selector.value;
  const devices = await navigator.mediaDevices?.enumerateDevices().catch(() => []) || [];
  selector.replaceChildren();
  const count = Math.max(3, devices.filter(device => device.kind === "videoinput").length);
  for (let i=0; i<count; i++) selector.add(new Option("Kamera " + (i+1), "usb:" + i));
  devices.filter(device => device.kind === "videoinput" && device.deviceId).forEach((device, index) => {
    selector.add(new Option((device.label || `Webcam ${index + 1}`) + " (browser)", device.deviceId));
  });
  selector.add(new Option("Video lokal", fileSource));
  if ([...selector.options].some(option => option.value === previous)) selector.value = previous;
}

function stopCamera(error = "") {
  const old = session;
  session = null;
  if (old) {
    window.parkingMQTT?.stop();
    old.controller.abort();
    clearInterval(old.healthTimer);
    if (old.callback !== null) {
      if (old.usesVideoCallback) video.cancelVideoFrameCallback(old.callback);
      else cancelAnimationFrame(old.callback);
    }
    old.stream?.getTracks().forEach(track => track.stop());
    if (old.fileUrl) URL.revokeObjectURL(old.fileUrl);
  }
  video.pause();
  video.srcObject = null;
  video.loop = false;
  if (old?.fileUrl) {
    video.removeAttribute("src");
    video.load();
  }
  document.documentElement.style.removeProperty("--feed-ratio");
  video.hidden = true;
  byId("preview-placeholder").hidden = false;
  byId("preview-fps").textContent = "— FPS";
  byId("backend").textContent = "—";
  byId("source-resolution").textContent = "—";
  byId("capture-breakdown").textContent = "—";
  for (const id of controls) byId(id).disabled = false;
  byId("start").disabled = false;
  byId("stop").disabled = true;
  clearResult("Menunggu cuplikan");
  setStatus(error ? "error" : "idle", error ? "Perlu diperiksa" : "Kamera berhenti");
  message(error, "error");
}

async function readResponse(response) {
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Permintaan gagal.");
  return data;
}

async function prepareModel(state) {
  while (session === state) {
    const response = await fetch("/api/prepare", {
      method: "POST", headers: {"Content-Type": "application/json"},
      body: JSON.stringify({size: state.size}), signal: state.controller.signal,
    });
    if (response.status !== 409) return readResponse(response);
    await response.json();
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  return null;
}

function drawDetection(state, data, takenAt, captured, encodeMs, requestMs) {
  const {width, height} = state.displayFrame;
  if (resultCanvas.width !== width) resultCanvas.width = width;
  if (resultCanvas.height !== height) resultCanvas.height = height;
  resultContext.drawImage(state.displayFrame, 0, 0);
  const font = Math.max(12, Math.round(width * .024));
  const labelHeight = font + 6;
  resultContext.font = `600 ${font}px system-ui`;
  resultContext.lineWidth = Math.max(2, width / 320);
  for (const [x1, y1, x2, y2, kind, confidence] of data.boxes) {
    const x = x1 * width;
    const y = y1 * height;
    const color = kind === 0 ? "#61e8b3" : "#ffcb45";
    resultContext.strokeStyle = color;
    resultContext.strokeRect(x, y, (x2 - x1) * width, (y2 - y1) * height);
    const label = `${kind === 0 ? "Kosong" : "Terisi"} ${Math.round(confidence * 100)}%`;
    const labelWidth = resultContext.measureText(label).width + 10;
    const labelX = Math.max(0, Math.min(x, width - labelWidth));
    const labelY = Math.max(0, y - labelHeight);
    resultContext.fillStyle = color;
    resultContext.fillRect(labelX, labelY, labelWidth, labelHeight);
    resultContext.fillStyle = "#142338";
    resultContext.fillText(label, labelX + 5, labelY + font + 1);
  }
  const now = performance.now();
  const latency = Math.round(now - takenAt);
  if (state.lastFinished !== null) {
    const interval = now - state.lastFinished;
    state.averageInterval = state.averageInterval === null
      ? interval : state.averageInterval * 0.65 + interval * 0.35;
    byId("detect-fps").textContent = format.format(1000 / state.averageInterval) + " deteksi/dtk";
  }
  state.lastFinished = now;
  state.lastCapture = takenAt;
  state.stale = false;
  resultCanvas.hidden = false;
  byId("result-placeholder").hidden = true;
  byId("total").textContent = data.empty + data.occupied;
  byId("empty").textContent = data.empty;
  byId("occupied").textContent = data.occupied;
  byId("inference-latency").textContent = format.format(data.inference_ms) + " ms";
  byId("end-to-end").textContent = format.format(latency) + " ms";
  byId("captured").textContent = "Cuplikan " + clock.format(captured);
  byId("source-resolution").textContent = video.videoWidth + " × " + video.videoHeight;
  byId("capture-breakdown").textContent =
    format.format(encodeMs) + " ms siapkan gambar · " +
    format.format(Math.max(0, requestMs - data.inference_ms)) + " ms di luar inferensi";
  byId("result").removeAttribute("data-stale");
  if (latency >= 500) state.nextCapture = now + 100;
  setStatus(latency >= 1000 ? "slow" : "running", latency >= 1000 ? "Deteksi melambat" : state.fileUrl ? "Video aktif" : "Kamera aktif");
  message(latency >= 1000 && state.size > 320
    ? "Untuk mempercepat deteksi, hentikan kamera dan pilih 320 px." : "");
}

function copyFrame(target, context, source, width, height) {
  if (target.width !== width) target.width = width;
  if (target.height !== height) target.height = height;
  context.drawImage(source, 0, 0, width, height);
}

function sceneChanged(state) {
  const ctx = state.sceneContext;
  ctx.drawImage(state.frame, 0, 0, 24, 14);
  const pixels = ctx.getImageData(0, 0, 24, 14).data;
  const previous = state.scenePixels;
  state.scenePixels = pixels;
  if (!previous) return false;
  let difference = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    difference += Math.abs(pixels[i] - previous[i]) +
      Math.abs(pixels[i + 1] - previous[i + 1]) +
      Math.abs(pixels[i + 2] - previous[i + 2]);
  }
  return difference / (24 * 14 * 3 * 255) > .16;
}

async function detect(state, now) {
  const captured = new Date();
  const confidence = state.confidence;
  const longest = Math.max(video.videoWidth, video.videoHeight);
  const displayScale = Math.min(1, 1280 / longest);
  const scale = Math.min(1, state.size / longest);
  const width = Math.max(1, Math.round(video.videoWidth * scale));
  const height = Math.max(1, Math.round(video.videoHeight * scale));
  // Render the exact same frame that went to the server, at a separate display resolution.
  copyFrame(state.displayFrame, state.displayContext, video,
    Math.round(video.videoWidth * displayScale), Math.round(video.videoHeight * displayScale));
  copyFrame(state.frame, state.frameContext, state.displayFrame, width, height);

  const jpeg = await new Promise(resolve => state.frame.toBlob(resolve, "image/jpeg", .9));
  if (session !== state) return;
  if (!jpeg) throw new Error("Cuplikan gagal dibuat.");
  const minimum = state.stabilizer.thresholds(confidence).minimum;
  const query = new URLSearchParams({size: state.size, confidence: minimum.toFixed(2)});
  const sentAt = performance.now();
  const signal = AbortSignal.any([state.controller.signal, AbortSignal.timeout(requestTimeout)]);
  const response = await fetch("/api/predict?" + query, {
    method: "POST", headers: {"Content-Type": "image/jpeg"}, body: jpeg, signal,
  });
  if (response.status === 409) {
    state.nextCapture = performance.now() + 220;
    setStatus("slow", "Model masih memproses");
    return;
  }
  const data = await readResponse(response);
  if (session !== state || confidence !== state.confidence) return;

  const finishedAt = performance.now();
  const latency = finishedAt - now;
  if (latency > staleAfter) {
    if (state.lastCapture === null) {
      byId("result-message").textContent = "Menunggu hasil yang lebih baru";
    }
    byId("inference-latency").textContent = format.format(data.inference_ms) + " ms";
    byId("end-to-end").textContent = format.format(Math.round(latency)) + " ms";
    setStatus("slow", "Hasil terlambat");
    message("Cuplikan yang terlalu lama dilewati. Coba 320 px jika jeda sering tinggi.");
    state.stabilizer.reset();
    state.nextCapture = finishedAt + 150;
    return;
  }
  if (sceneChanged(state)) state.stabilizer.reset();
  data.boxes = state.stabilizer.update(data.boxes, now, confidence);
  data.empty = data.boxes.filter(box => box[4] === 0).length;
  data.occupied = data.boxes.length - data.empty;
  drawDetection(state, data, now, captured, sentAt - now, finishedAt - sentAt);
  window.parkingMQTT?.update(data, state.fileUrl ? 'video' : 'camera');
}

function processFrame(state, now, frameTime) {
  if (frameTime !== state.lastMediaTime) {
    if (frameTime < state.lastMediaTime) {
      state.stabilizer.reset();
      state.scenePixels = null;
    }
    state.lastMediaTime = frameTime;
    state.lastCameraFrame = now;
    state.previewFrames++;
    if (now - state.previewMeasure >= 1000) {
      const fps = state.previewFrames * 1000 / (now - state.previewMeasure);
      byId("preview-fps").textContent = Math.round(fps) + " FPS";
      state.previewFrames = 0;
      state.previewMeasure = now;
    }
    if (state.ready && !state.busy && now >= state.nextCapture && video.videoWidth) {
      state.busy = true;
      state.nextCapture = now + frameInterval;
      detect(state, performance.now()).catch(error => {
        if (session !== state) return;
        state.nextCapture = performance.now() + 300;
        setStatus("slow", "Deteksi tertunda");
        message(error.name === "TimeoutError" ? "Model melewati batas 2,7 detik. Mencoba cuplikan terbaru." : error.message, "error");
      }).finally(() => { state.busy = false; });
    }
  }
}

function watchVideo(state) {
  const schedule = callback => state.usesVideoCallback
    ? video.requestVideoFrameCallback(callback) : requestAnimationFrame(callback);
  const onFrame = (now, metadata) => {
    state.callback = null;
    if (session !== state) return;
    processFrame(state, now, metadata?.mediaTime ?? video.currentTime);
    state.callback = schedule(onFrame);
  };
  state.callback = schedule(onFrame);
}

function checkFreshness(state) {
  const now = performance.now();
  // Hidden tabs can stop receiving callbacks tied to screen rendering.
  if (document.hidden && !video.paused && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
    processFrame(state, now, video.currentTime);
  }
  if (now - state.lastCameraFrame > 2000) {
    byId("preview-fps").textContent = "— FPS";
    setStatus("slow", "Menunggu frame kamera");
  }
  if (state.lastCapture !== null && !state.stale && now - state.lastCapture > staleAfter) {
    state.stale = true;
    state.stabilizer.reset();
    byId("result").setAttribute("data-stale", "");
    byId("result-message").textContent = "Cuplikan lama · menunggu hasil baru";
    byId("result-placeholder").hidden = false;
    for (const id of ["total", "empty", "occupied"]) byId(id).textContent = "—";
    setStatus("slow", "Menunggu hasil terbaru");
  }
}

function cameraError(error) {
  if (error.name === "NotAllowedError") return "Izinkan akses kamera di Chrome atau Edge.";
  if (error.name === "NotReadableError") return "Tutup aplikasi lain yang memakai webcam, lalu coba lagi.";
  if (error.name === "NotFoundError" || error.name === "OverconstrainedError") {
    return "Kamera tidak ditemukan. Sambungkan webcam atau coba kamera default.";
  }
  return error.message || "Kamera gagal dijalankan.";
}

async function startCamera() {
  if (session) return;
  const local = byId("camera").value === fileSource;
  const file = local ? byId("video-file").files[0] : null;
  if (local && !file) {
    message("Pilih file video terlebih dahulu.", "error");
    byId("video-file").focus();
    return;
  }
  if (!local && !navigator.mediaDevices?.getUserMedia) {
    stopCamera("Buka alamat http://127.0.0.1:5000 di Chrome atau Edge.");
    return;
  }

  const frame = document.createElement("canvas");
  const displayFrame = document.createElement("canvas");
  const scene = document.createElement("canvas");
  scene.width = 24;
  scene.height = 14;
  const now = performance.now();
  const state = {
    size: Number(byId("size").value), confidence: Number(byId("confidence").value),
    controller: new AbortController(), stream: null, frame,
    frameContext: frame.getContext("2d", {alpha: false}),
    displayFrame, displayContext: displayFrame.getContext("2d", {alpha: false}),
    sceneContext: scene.getContext("2d", {willReadFrequently: true}),
    scenePixels: null, stabilizer: createStabilizer(), lastCapture: null, fileUrl: null,
    callback: null, healthTimer: null, usesVideoCallback: !!video.requestVideoFrameCallback,
    ready: false, busy: false, stale: false, nextCapture: 0, lastMediaTime: -1,
    lastCameraFrame: now, previewMeasure: now, previewFrames: 0, lastFinished: null,
    averageInterval: null,
  };
  session = state;
  document.body.dataset.sample = "false";
  byId("start").disabled = true;
  byId("stop").disabled = false;
  for (const id of controls) byId(id).disabled = true;
  setStatus("loading", local ? "Membuka video" : "Membuka kamera");
  message();
  try {
    if (local) {
      state.fileUrl = URL.createObjectURL(file);
      video.src = state.fileUrl;
      video.loop = true;
    } else {
      const constraints = {width: {ideal: 1280}, height: {ideal: 720},
        aspectRatio: {ideal: 16 / 9}, frameRate: {ideal: 30, max: 30}};
      if (byId("camera").value) constraints.deviceId = {exact: byId("camera").value};
      const stream = await navigator.mediaDevices.getUserMedia({video: constraints, audio: false});
      if (session !== state) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      state.stream = stream;
      stream.getVideoTracks()[0].addEventListener("ended", () => {
        if (session === state) stopCamera("Koneksi webcam terputus.");
      });
      video.srcObject = stream;
    }
    await video.play();
    if (session !== state) return;
    fitCameraFrame();
    video.hidden = false;
    byId("preview-placeholder").hidden = true;
    byId("result-message").textContent = "Menyiapkan model YOLO…";
    setStatus("loading", "Menyiapkan deteksi");
    message("Optimasi CPU saat ukuran dipakai pertama kali bisa memerlukan waktu. Video tetap berjalan.");
    state.previewMeasure = state.lastCameraFrame = performance.now();
    watchVideo(state);
    state.healthTimer = setInterval(() => checkFreshness(state), 250);
    loadCameras().catch(() => {});
    const data = await prepareModel(state);
    if (session !== state) return;
    byId("backend").textContent = data.backend;
    byId("result-message").textContent = "Menunggu hasil pertama";
    message();
    state.ready = true;
  } catch (error) {
    if (session === state) stopCamera(local && !state.ready ? (error.message || "Video lokal tidak dapat diputar.") : cameraError(error));
  }
}

byId("start").addEventListener("click", () => { if (!byId("camera").value.startsWith("usb:")) startCamera(); });
byId("stop").addEventListener("click", () => { if (session) stopCamera(); });
window.addEventListener("pagehide", () => { if (session) stopCamera(); });
navigator.mediaDevices?.addEventListener("devicechange", () => loadCameras().catch(() => {}));
function updateSourceControl() {
  const local = byId("camera").value === fileSource;
  byId("file-picker").hidden = !local;
  byId("preview-label").textContent = local ? "Video lokal" : "Webcam langsung";
  byId("start-label").textContent = local ? "Putar video" : "Mulai kamera";
  byId("stop-label").textContent = local ? "Hentikan video" : "Hentikan kamera";
}

byId("camera").addEventListener("change", updateSourceControl);
loadCameras().then(updateSourceControl).catch(() => {});
