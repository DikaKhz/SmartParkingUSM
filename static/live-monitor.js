(() => {
  const get = id => document.getElementById(id);
  const receiver = document.body.dataset.receiver === 'true';
  const params = new URLSearchParams(location.search);
  const key = params.get('k');
  const query = key ? '?k=' + encodeURIComponent(key) : '?';
  const camera = get('camera'), share = get('share-preview');
  let running = false, starting = false, viewed = true, frameId = -1;
  let lastFrame = 0, lastStatus = null;
  let revision = 0;
  let previewAvailable = false;
  function text(id,value) {
    const node = get(id);
    if (node.textContent !== value) node.textContent = value;
  }
  function showFeed(id, on) {
    get(id).hidden = !on;
    get(id === 'result' ? 'result-placeholder' : 'preview-placeholder').hidden = on;
  }
  function placeholder() {
    revision++;
    frameId = -1;
    lastFrame = 0;
    text('preview-fps','— FPS');
    showFeed('raw-frame', false);
    if (!receiver) showFeed('result', false);
  }
  function buttons(active) {
    get('start').disabled = active;
    get('stop').disabled = !active;
  }
  function phase(name,label) {
    get('status').dataset.phase = name;
    text('status-text',label);
  }
  async function control(action) {
    const response = await fetch('/api/usb/control',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({action,index:Number(camera.value.split(':')[1]),size:Number(get('size').value),
        confidence:Number(get('confidence').value),share:share.checked})});
    if (!response.ok) throw Error((await response.json()).error);
  }
  function errorMessage(message) {
    get('message').hidden = !message;
    text('message',message);
  }
  if (receiver) {
    const toggle = get('toggle-preview');
    toggle.onclick = () => {
      viewed = !viewed;
      get('webcam-feed').hidden = !viewed;
      toggle.setAttribute('aria-expanded', String(viewed));
      text('toggle-preview',viewed ? 'Sembunyikan kamera' : 'Tampilkan kamera');
      if (!viewed) placeholder();
    };
    get('theme').onclick = () => {
      const dark = document.documentElement.dataset.theme !== 'dark';
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
      get('theme').setAttribute('aria-checked',String(dark));
      try {localStorage.setItem('parking-theme',dark ? 'dark' : 'light');} catch {}
    };
  } else {
    get('start').addEventListener('click',async () => {
      if (!camera.value.startsWith('usb:') || starting || running) return;
      starting = true;
      try {
        await control('start');
        running = true;
        document.body.dataset.sample = 'false';
        buttons(true);
        phase('loading','Menyiapkan kamera');
        errorMessage('');
      } catch (error) { errorMessage(error.message); }
      finally { starting = false; }
    });
    get('stop').addEventListener('click',async () => {
      if (running) try { await control('stop'); } catch (e) {errorMessage(e.message);}
    });
    for (const input of [share,get('confidence')]) input.addEventListener('change',async () => {
      if (running) try { await control('options'); } catch (e) {errorMessage(e.message);}
    });
  }
  function paintStatus(data,active) {
    for (const name of ['total','empty','occupied']) {
      const count = name === 'total' ? data.empty + data.occupied : data[name];
      text(name,active ? String(count) : '—');
    }
    text('inference-latency',active ? data.inference_ms + ' ms' : '—');
    if (!receiver) text('end-to-end',active && data.latency_ms != null ? data.latency_ms + ' ms' : '—');
    if (data.backend) text('backend',data.backend);
  }
  async function statusLoop() {
    try {
      const r = await fetch(receiver ? '/status'+query : '/api/usb/status',{cache:'no-store',signal:AbortSignal.timeout(3000)});
      if (!r.ok) throw Error();
      const state = await r.json();
      if (receiver) {
        const data = state.latest || {};
        const active = Boolean(state.connected && state.latest && !state.stale && data.source !== 'stopped');
        previewAvailable = state.previewSeq != null;
        running = previewAvailable;
        text('preview-message','Menunggu webcam dibagikan dari admin.');
        if (!previewAvailable && (frameId !== -1 || lastFrame)) placeholder();
        phase(active ? 'running':previewAvailable ? 'slow':'idle', active ? 'Terhubung' : previewAvailable ? 'Menunggu hasil deteksi' : data.source === 'stopped' ? 'Kamera berhenti':'Menunggu deteksi');
        text('broker-status',state.connected ? 'Terhubung' : 'Menyambung ulang');
        text('connection-source',data.source === 'video' ? 'Video lokal' : data.source === 'camera' ? 'Webcam laptop' : '—');
        text('connection-sequence',data.seq == null ? '—' : '#' + data.seq);
        text('connection-time',data.timestamp ? new Date(data.timestamp)
          .toLocaleTimeString('id-ID', {timeZone:'Asia/Jakarta'}) + ' WIB' : '—');
        text('connection-topic',state.topic || '—');
        paintStatus(data,active);
      } else {
        if (starting) return;
        const active = ['loading','running'].includes(state.phase);
        if (!running && !active && (lastStatus === state.phase || state.phase !== 'error')) return;
        if (!running && !active && !camera.value.startsWith('usb:')) return;
        const resumed = !running && active;
        running = active;
        if (active) {
          document.body.dataset.sample = 'false';
          if (resumed) {
            share.checked = state.shared;
            if (state.size) get('size').value = state.size;
          }
        } else placeholder();
        camera.disabled = get('size').disabled = active;
        buttons(active);
        phase(state.phase,state.phase === 'running' ? 'Kamera aktif' : state.phase === 'loading' ? 'Menyiapkan kamera' : state.phase === 'error' ? 'Periksa kamera' : 'Kamera berhenti');
        errorMessage(state.error || '');
        lastStatus = state.phase;
        paintStatus(state,state.phase === 'running');
      }
    } catch {
      if (receiver) {
        running = false;
        placeholder();
        paintStatus({},false);
        phase('slow','Menyambung ulang');
        text('broker-status','Koneksi terputus');
      }
    } finally { setTimeout(statusLoop,receiver ? 400 : 300); }
  }
  async function frameLoop(id) {
    const result = id === 'result';
    let after = '-1';
    let currentRevision = revision;
    const delay = result ? 180 : receiver ? 120 : 90;
    try {
      while (true) {
        if (currentRevision !== revision) {
          currentRevision = revision;
          after = '-1';
        }
        if (running && viewed && !document.hidden) {
          try {
            const url = receiver ? '/next-frame'+query+'&after='+after :
              '/api/usb/frame?view='+(result ? 'result' : 'raw')+'&after='+after;
            const response = await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(2600)});
            if (response.status === 200) {
              const frame = await createImageBitmap(await response.blob());
              try {
                if (currentRevision === revision && running && viewed) {
                  const canvas = get(id);
                  if (canvas.width !== frame.width || canvas.height !== frame.height) {
                    canvas.width = frame.width;
                    canvas.height = frame.height;
                  }
                  canvas.getContext('2d').drawImage(frame,0,0);
                  after = response.headers.get('X-Frame') || '-1';
                  if (!result) {
                    document.documentElement.style.setProperty('--feed-ratio',frame.width+' / '+frame.height);
                    const now = performance.now();
                    if (lastFrame) text('preview-fps',Math.round(1000/(now-lastFrame))+' FPS');
                    lastFrame = now;
                    frameId = after;
                  }
                  showFeed(id,true);
                }
              } finally { frame.close(); }
            }
          } catch {
            if (!result && lastFrame && performance.now()-lastFrame > 2800) {
              showFeed(id,false);
              text('preview-fps','— FPS');
            }
          }
        }
        await new Promise(resolve => setTimeout(resolve,delay));
      }
    } catch (error) { console.error(error); }
  }
  statusLoop();
  void frameLoop('raw-frame');
  if (!receiver) void frameLoop('result');
})();
