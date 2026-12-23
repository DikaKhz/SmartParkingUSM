import { spawn } from 'node:child_process';
import { networkInterfaces } from 'node:os';
import { closeSync, openSync } from 'node:fs';
import { startParkingMqtt } from './mqtt-server.mjs';

const [python, mode] = process.argv.slice(2);
if (!python || !['local', 'lan'].includes(mode)) throw new Error('Jalankan lewat MULAI_SMARTPARKING.bat.');

const service = await startParkingMqtt({ lan: mode === 'lan' });
const logs = openSync(new URL('./smartparking.log', import.meta.url), 'w');
let app;
try {
  app = spawn(python, ['-u', 'app.py'], { stdio: ['ignore', logs, logs], windowsHide: true });
} finally {
  closeSync(logs);
}
let stopping = false;

async function stop(code) {
  if (stopping) return;
  stopping = true;
  if (app.exitCode === null) app.kill();
  await service.close();
  process.exitCode = code;
}

app.once('error', error => { console.error(error.message); void stop(1); });
app.once('exit', code => void stop(code ?? 0));
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => void stop(0));

console.log('\n1. Monitor kamera di laptop: http://127.0.0.1:5000');
console.log('2. Monitor Parkir di laptop:  http://127.0.0.1:8765');
if (mode === 'lan') {
  for (const [name, addresses] of Object.entries(networkInterfaces())) {
    for (const address of addresses.filter(x => x.family === 'IPv4' && !x.internal)) {
      console.log(`3. Dashboard HP (${name}): http://${address.address}:8765/?k=${service.key}`);
    }
  }
}
console.log('Biarkan jendela ini terbuka selama demo. Tekan Ctrl+C untuk menghentikan. Log: smartparking.log\n');
