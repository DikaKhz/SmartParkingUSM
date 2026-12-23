const el = id => document.getElementById(id);
const show = (id, text) => { if (el(id).textContent !== text) el(id).textContent = text; };
const key = new URLSearchParams(location.search).get('k');
const query = key ? '?k=' + encodeURIComponent(key) : '';
const timeFormat = new Intl.DateTimeFormat('id-ID', { timeZone:'Asia/Jakarta', timeStyle:'medium' });
let expanded = !matchMedia('(max-width:720px)').matches;
let availableSequence = null;
let displayedSequence = null;
let loading = null;
let lastLiveAt = -Infinity;
let receiverRun = null;

function renderViewer() {
  el('viewer').hidden = !expanded;
  el('toggle').setAttribute('aria-expanded', String(expanded));
  show('toggle-label', expanded ? 'Sembunyikan kamera' : 'Lihat kamera');
  const next = expanded ? availableSequence : null;
  if (next === null) {
    loading = null;
    displayedSequence = null;
    el('frame').hidden = true;
    el('frame').removeAttribute('src');
    el('notice').hidden = false;
    return;
  }
  if (loading || displayedSequence === next) return;
  const image = new Image();
  const params = new URLSearchParams(query);
  params.set('seq', next);
  loading = image;
  const timeout = setTimeout(() => finish(false), 3500);
  function finish(loaded) {
    clearTimeout(timeout);
    if (loading !== image) return;
    loading = null;
    if (!loaded) return;
    image.id = 'frame';
    image.alt = el('frame').alt;
    el('frame').replaceWith(image);
    el('notice').hidden = true;
    displayedSequence = next;
  }
  image.onload = () => finish(true);
  image.onerror = () => finish(false);
  image.src = '/preview?' + params;
}
el('toggle').onclick = () => { expanded = !expanded; renderViewer(); };
el('theme').onclick = () => {
  const dark = document.documentElement.classList.toggle('dark');
  el('theme').setAttribute('aria-pressed', String(dark));
  el('theme-icon').setAttribute('href', dark ? '#i-sun' : '#i-moon');
};
renderViewer();

function clearCounts() {
  for (const id of ['empty','occupied','total','inference']) show(id,'—');
}

async function refresh() {
  try {
    const response = await fetch('/status' + query, {cache:'no-store', signal:AbortSignal.timeout(3000)});
    if (!response.ok) throw new Error(String(response.status));
    const {connected, latest, stale, topic, previewSeq} = await response.json();
    const stopped = latest?.source === 'stopped';
    const live = connected && latest && !stale && !stopped;
    show('connection', live ? 'Terhubung' : stopped ? 'Kamera berhenti' : !connected ? 'Menyambung ulang' : 'Menunggu deteksi');
    el('connection').classList.toggle('online', Boolean(live));
    show('topic',topic);
    show('sequence',latest ? '#' + latest.seq : '—');
    show('source', {camera:'Webcam',video:'Video lokal',stopped:'Dihentikan'}[latest?.source] ?? '—');
    show('time',latest ? timeFormat.format(new Date(latest.timestamp)) + ' WIB' : '—');
    if (live) {
      lastLiveAt = performance.now();
      for (const id of ['empty','occupied','total']) show(id,String(latest[id]));
      show('inference',latest.inference_ms + ' ms');
    } else {
      lastLiveAt = -Infinity;
      clearCounts();
    }
    if (receiverRun !== latest?.run) {
      receiverRun = latest?.run;
      loading = null;
      displayedSequence = null;
    }
    availableSequence = stopped ? null : previewSeq ?? null;
    show('notice','Cuplikan belum tersedia. Periksa pengaturan berbagi di laptop.');
    show('observation', live ? (latest.total === 0 ? 'Belum ada petak yang terdeteksi.' : '') :
      stopped ? 'Nyalakan kamera di laptop untuk melanjutkan.' :
        connected ? 'Periksa apakah monitor kamera di laptop masih memproses gambar.' : 'Sedang menyambung ulang ke layanan parkir.');
  } catch (error) {
    const recovering = error.message !== '403' && performance.now() - lastLiveAt < 5000;
    if (!recovering) {
      clearCounts();
      availableSequence = null;
    }
    el('connection').classList.remove('online');
    show('connection', recovering ? 'Menyambung ulang' : 'Koneksi terputus');
    show('observation', error.message === '403' ? 'Buka link Dashboard HP terbaru dari laptop.' :
      recovering ? 'Menampilkan hitungan terakhir.' : 'Periksa sambungan Wi-Fi dan pastikan aplikasi laptop masih berjalan.');
    show('notice','Menunggu koneksi kembali.');
  } finally {
    renderViewer();
    setTimeout(refresh,750);
  }
}
refresh();
