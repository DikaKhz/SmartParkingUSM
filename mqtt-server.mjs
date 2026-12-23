import { createServer as tcpServer } from 'node:net';
import { createServer as httpServer } from 'node:http';
import { EventEmitter, once } from 'node:events';
import { randomBytes, randomUUID } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { Aedes } from 'aedes';
import mqtt from 'mqtt';

const topic = 'usm/parking/kelompok5/laptop01/status';
const root = new URL('./receiver/', import.meta.url);
const isLocal = address => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(address);
const freshForMs = 5000;

function reply(res, status, data, contentType = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': contentType, 'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
  res.end(contentType.startsWith('application/json') ? JSON.stringify(data) : data);
}

async function parseStatus(req) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (Buffer.byteLength(body) > 1024) throw new Error('Pesan terlalu besar.');
  }
  const value = JSON.parse(body);
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new Error('Pesan tidak valid.');
  if (value.source === 'stopped') return { source: 'stopped' };
  const { empty, occupied, inference_ms, source } = value;
  if (!['camera', 'video'].includes(source) ||
      ![empty, occupied].every(n => Number.isInteger(n) && n >= 0) || empty + occupied > 300 ||
      !Number.isInteger(inference_ms) || inference_ms < 0 || inference_ms > 60000) {
    throw new Error('Jumlah atau sumber deteksi tidak valid.');
  }
  return { empty, occupied, total: empty + occupied, inference_ms, source,
    size: [320,416,480,640].includes(value.size) ? value.size : null,
    confidence: Number.isFinite(value.confidence) ? value.confidence : null,
    latency_ms: Number.isFinite(value.latency_ms) ? value.latency_ms : null };
}

async function listen(server, port, host) {
  server.listen(port, host);
  await once(server, 'listening');
}

export async function startParkingMqtt({ mqttPort = 1883, httpPort = 8765, lan = false } = {}) {
  const key = randomBytes(16).toString('hex');
  const run = randomUUID();
  let nextSequence = 0;
  let pending = null;
  let sending = false;
  let latest = null;
  let snapshot = null;
  const frames = new EventEmitter();
  frames.setMaxListeners(0);
  let nextPreview = 0;
  let previewGeneration = 0;
  let subscriberReady = false;
  let sent = 0;
  const broker = await Aedes.createBroker();
  const tcp = tcpServer(broker.handle);
  const sockets = new Set();
  tcp.on('connection', socket => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  });
  let publisher;
  let subscriber;
  let http;
  let closing;
  function close() {
    closing ??= (async () => {
      clearInterval(tick);
      await Promise.all([publisher?.endAsync(true), subscriber?.endAsync(true)]);
      for (const socket of sockets) socket.destroy();
      if (http?.listening) await new Promise(resolve => http.close(resolve));
      if (tcp.listening) await new Promise(resolve => tcp.close(resolve));
      await new Promise(resolve => broker.close(resolve));
    })();
    return closing;
  }

  const flush = () => {
    if (closing || !publisher?.connected || sending || !pending) return;
    const status = pending;
    pending = null;
    sending = true;
    publisher.publish(topic, JSON.stringify(status), { qos: 1, retain: true }, error => {
      sending = false;
      if (error && !pending && Date.now() - status.observed_ms < freshForMs) pending = status;
      else if (!error) sent++;
      if (!error) flush();
    });
  };
  const tick = setInterval(() => {
    if (pending && Date.now() - pending.observed_ms >= freshForMs) pending = null;
    flush();
  }, 250);

  try {
    await listen(tcp, mqttPort, '127.0.0.1');
    const uri = `mqtt://127.0.0.1:${tcp.address().port}`;
    const options = { protocolVersion: 4, reconnectPeriod: 800, connectTimeout: 3000, clean: true };
    publisher = mqtt.connect(uri, { ...options, clientId: `parking-source-${run}` });
    subscriber = mqtt.connect(uri, { ...options, clientId: `parking-monitor-${run}`, resubscribe: false });
    for (const client of [publisher, subscriber]) client.on('error', error => console.error(`MQTT ${error.message}`));
    publisher.on('connect', flush);
    subscriber.on('connect', () => {
      subscriber.subscribe(topic, { qos: 1 }, error => { subscriberReady = !error && subscriber.connected; });
    });
    subscriber.on('close', () => { subscriberReady = false; });
    subscriber.on('message', (receivedTopic, payload) => {
      if (receivedTopic !== topic || payload.length > 1024) return;
      try {
        const message = JSON.parse(payload.toString());
        if (message.run !== run || !Number.isInteger(message.seq) || !Number.isFinite(message.observed_ms)) return;
        if (latest && message.seq <= latest.seq) return;
        latest = { ...message, received_ms: Date.now() };
      } catch { /* Ignore malformed messages. */ }
    });

    http = httpServer(async (req, res) => {
      try {
        const url = new URL(req.url, 'http://127.0.0.1');
        const local = isLocal(req.socket.remoteAddress);
        if (url.pathname === '/internal/preview') {
          if (!local || req.headers.origin) return reply(res, 403, {});
          if (req.method === 'DELETE') {
            previewGeneration++;
            snapshot = null;
            return reply(res, 202, { accepted: true });
          }
          if (req.method !== 'POST') return reply(res, 405, {});
          const length = Number(req.headers['content-length']);
          if (req.headers['content-type'] !== 'image/jpeg' || !(length >= 4 && length <= 96000)) {
            return reply(res, 400, { error: 'Cuplikan JPEG tidak valid.' });
          }
          const generation = previewGeneration;
          const chunks = [];
          for await (const chunk of req) chunks.push(chunk);
          const image = Buffer.concat(chunks);
          if (image[0] !== 0xff || image[1] !== 0xd8 || image.at(-2) !== 0xff || image.at(-1) !== 0xd9) {
            return reply(res, 400, { error: 'Cuplikan JPEG tidak valid.' });
          }
          if (generation === previewGeneration) snapshot = { image, seq: ++nextPreview, observed: Date.now() };
          frames.emit('change');
          return reply(res, 202, { accepted: true });
        }
        if (url.pathname === '/internal/detection' && req.method === 'POST') {
          if (!local) return reply(res, 403, { error: 'Khusus aplikasi di laptop.' });
          if (req.headers['content-type'] !== 'application/json') return reply(res, 415, { error: 'Gunakan JSON.' });
          if (req.headers.origin) return reply(res, 403, { error: 'Gunakan aplikasi kamera.' });
          const status = await parseStatus(req);
          const observed = Date.now();
          pending = { ...status, project: 'SmartParkingUSM', node: 'laptop01', run,
            seq: ++nextSequence, observed_ms: observed, timestamp: new Date(observed).toISOString() };
          if (status.source === 'stopped') {
            previewGeneration++;
            snapshot = null;
          }
          flush();
          return reply(res, 202, { accepted: true });
        }
        if (req.method !== 'GET') return reply(res, 405, { error: 'Metode tidak didukung.' });
        if (url.pathname === '/logo-usm.png') {
          return reply(res, 200, await readFile(new URL('../static/logo-usm.png', root)), 'image/png');
        }
        if (url.pathname === '/next-frame') {
          if (!local && url.searchParams.get('k') !== key) return reply(res,403,{});
          const previous = Number(url.searchParams.get('after'));
          if (!snapshot || snapshot.seq === previous || Date.now()-snapshot.observed > 2200) {
            await new Promise(resolve => {
              const wake = () => {
                clearTimeout(timer);
                frames.off('change',wake);
                res.off('close',wake);
                resolve();
              };
              const timer = setTimeout(wake,1200);
              frames.once('change',wake);
              res.once('close',wake);
            });
          }
          if (res.destroyed) return;
          if (!snapshot || snapshot.seq === previous || Date.now()-snapshot.observed > 2200) {
            res.writeHead(204, { 'Cache-Control':'no-store' }); return res.end();
          }
          res.setHeader('X-Frame',String(snapshot.seq));
          return reply(res,200,snapshot.image,'image/jpeg');
        }
        const previewReady = snapshot && Date.now() - snapshot.observed <= 2200;
        if (url.pathname === '/preview') {
          if (!local && url.searchParams.get('k') !== key) return reply(res, 403, {});
          if (!previewReady) return reply(res, 404, {});
          return reply(res, 200, snapshot.image, 'image/jpeg');
        }
        if (url.pathname === '/status') {
          if (!local && url.searchParams.get('k') !== key) return reply(res, 403, { error: 'Gunakan link HP dari terminal.' });
          return reply(res, 200, { topic, connected: publisher.connected && subscriberReady, qos: 1,
            latest, stale: !latest || Date.now() - latest.observed_ms > freshForMs,
            previewSeq: previewReady ? snapshot.seq : null, acknowledged: sent });
        }
        if (url.pathname === '/' && !local && url.searchParams.get('k') !== key) {
          return reply(res, 403, { error: 'Gunakan link HP dari terminal.' });
        }
        const files = { '/': ['index.html', 'text/html'], '/dashboard.css': ['dashboard.css', 'text/css'],
          '/dashboard.js': ['dashboard.js', 'text/javascript'] };
        for (const [name,type] of [['style.css','text/css'],['glass.css','text/css'],['live-monitor.js','text/javascript'],['glass-motion.js','text/javascript'],['logo-usm.png','image/png'],['contoh-parkir.jpg','image/jpeg']]) {
          files['/static/'+name] = ['../static/'+name,type];
        }
        const file = files[url.pathname];
        if (!file) return reply(res, 404, { error: 'Halaman tidak ditemukan.' });
        return reply(res, 200, await readFile(new URL(file[0], root)), file[1] + '; charset=utf-8');
      } catch (error) {
        if (!res.headersSent && !res.destroyed) reply(res, 400, { error: error.message });
      }
    });
    http.requestTimeout = 5000;
    await listen(http, httpPort, lan ? '0.0.0.0' : '127.0.0.1');
    return { close, mqttPort: tcp.address().port, httpPort: http.address().port, key, topic,
      disconnectMqtt() { for (const socket of sockets) socket.destroy(); } };
  } catch (error) {
    await close();
    throw error;
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const lan = process.argv.includes('--lan');
  try {
    const service = await startParkingMqtt({ lan });
    console.log(`Broker MQTT siap di 127.0.0.1:${service.mqttPort}`);
    console.log(`Dashboard laptop: http://127.0.0.1:${service.httpPort}`);
    if (lan) {
      for (const address of Object.values(networkInterfaces()).flat().filter(a => a.family === 'IPv4' && !a.internal)) {
        console.log(`Dashboard HP: http://${address.address}:${service.httpPort}/?k=${service.key}`);
      }
    }
    for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => void service.close());
  } catch (error) {
    console.error(`MQTT gagal dijalankan: ${error.message}`);
    process.exitCode = 1;
  }
}
