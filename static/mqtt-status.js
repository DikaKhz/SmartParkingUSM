(() => {
  let pending = null;
  let timer = null;
  let busy = false;
  let lastSent = 0;
  let previewBusy = false;
  let lastPreview = -Infinity;
  let generation = 0;
  const share = document.getElementById('share-preview');
  const thumbnail = document.createElement('canvas');

  function schedule() {
    if (busy || timer !== null || !pending) return;
    timer = setTimeout(flush, Math.max(0, 1000 - (Date.now() - lastSent)));
  }

  async function flush() {
    timer = null;
    if (!pending) return;
    const message = pending;
    pending = null;
    busy = true;
    lastSent = Date.now();
    try {
      await fetch('/api/mqtt-status', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(message), signal: AbortSignal.timeout(1500),
      });
    } catch { /* Send the latest detection when available. */ }
    finally { busy = false; schedule(); }
  }

  async function shareFrame() {
    const now = performance.now();
    if (!share.checked || previewBusy || now - lastPreview < 160) return;
    previewBusy = true;
    lastPreview = now;
    const currentGeneration = generation;
    try {
      const video = document.getElementById('preview');
      if (!video.videoWidth) return;
      const scale = Math.min(1, 480 / Math.max(video.videoWidth, video.videoHeight));
      thumbnail.width = Math.max(1, Math.round(video.videoWidth * scale));
      thumbnail.height = Math.max(1, Math.round(video.videoHeight * scale));
      thumbnail.getContext('2d').drawImage(video, 0, 0, thumbnail.width, thumbnail.height);
      const frame = await new Promise(resolve => thumbnail.toBlob(resolve, 'image/jpeg', 0.58));
      if (!frame || !share.checked || currentGeneration !== generation) return;
      await fetch('/api/mqtt-preview', {
        method: 'POST', headers: { 'Content-Type': 'image/jpeg' },
        body: frame, signal: AbortSignal.timeout(1500),
      });
    } catch { /* A missed image does not affect MQTT updates. */ }
    finally { previewBusy = false; }
  }

  async function clearPreview() {
    generation++;
    try {
      await fetch('/api/mqtt-preview', { method: 'DELETE', signal: AbortSignal.timeout(1500) });
    } catch { /* The receiver expires the stored image on its own. */ }
  }
  share.addEventListener('change', () => { if (!share.checked) void clearPreview(); });

  window.parkingMQTT = {
    update(data, source) {
      pending = { empty: data.empty, occupied: data.occupied, inference_ms: data.inference_ms, source };
      schedule();
      void shareFrame();
    },
    stop() {
      pending = { source: 'stopped' };
      schedule();
      void clearPreview();
    },
  };
})();
