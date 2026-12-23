import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import mqtt from 'mqtt';
import { startParkingMqtt } from './mqtt-server.mjs';

async function until(read, accept, timeout = 4000) {
  const stop = Date.now() + timeout;
  while (Date.now() < stop) {
    const value = await read();
    if (accept(value)) return value;
    await delay(40);
  }
  assert.fail('Kondisi yang ditunggu tidak tercapai.');
}

test('Status berjalan melalui broker dan pulih setelah koneksi MQTT diputus', async () => {
  const service = await startParkingMqtt({ mqttPort: 0, httpPort: 0 });
  const http = `http://127.0.0.1:${service.httpPort}`;
  const readStatus = async () => (await fetch(http + '/status')).json();
  const post = data => fetch(http + '/internal/detection', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  });
  let observe;
  try {
    await until(readStatus, status => status.connected);
    const messages = [];
    observe = await mqtt.connectAsync(`mqtt://127.0.0.1:${service.mqttPort}`, { protocolVersion: 4, reconnectPeriod: 0 });
    observe.on('message', (_, buffer, packet) => messages.push({ data: JSON.parse(buffer), qos: packet.qos, retain: packet.retain }));
    await observe.subscribeAsync(service.topic, { qos: 1 });
    assert.equal((await post({ empty: -1, occupied: 1, source: 'video', inference_ms: 42 })).status, 400);
    assert.equal((await post({ empty: 3, occupied: 0, source: 'video', inference_ms: 42, image: 'unused' })).status, 202);
    const initial = await until(readStatus, status => status.latest?.empty === 3);
    const firstPacket = await until(() => messages.find(entry => entry.data.seq === initial.latest.seq), Boolean);
    assert.equal(firstPacket.qos, 1);
    assert.equal(firstPacket.data.total, 3);
    assert.equal(firstPacket.data.image, undefined);
    console.log('SIMULASI 1: broker dan dashboard menerima 3 kosong, 0 terisi melalui QoS 1.');

    const start = Date.now();
    service.disconnectMqtt();
    await until(readStatus, status => !status.connected);
    assert.equal((await post({ empty: 2, occupied: 1, source: 'video', inference_ms: 44 })).status, 202);
    const resumed = await until(readStatus, status => status.connected && status.latest?.occupied === 1);
    assert.equal(resumed.latest.empty, 2);
    assert.equal(resumed.latest.total, 3);
    assert.ok(resumed.latest.seq > initial.latest.seq);
    console.log(`SIMULASI 2: setelah koneksi diputus, dashboard kembali menerima 2 kosong, 1 terisi dalam ${Date.now() - start} ms.`);

    const page = await fetch(http);
    assert.match(await page.text(), /Monitor Parkir/);
    assert.equal((await fetch(http + '/dashboard.js')).status, 200);
    const jpeg = await readFile(new URL('./static/contoh-parkir.jpg', import.meta.url));
    const upload = () => fetch(http + '/internal/preview', {
      method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: jpeg,
    });
    assert.equal((await upload()).status, 202);
    const shared = await until(readStatus, status => status.previewSeq != null);
    const previewPath = http + '/preview?seq=' + shared.previewSeq;

    // The next image or MQTT message can arrive while the phone is opening the first.
    const waiting = Promise.all([1,2].map(() => fetch(http+'/next-frame?after='+shared.previewSeq)));
    await delay(30);
    assert.equal((await upload()).status, 202);
    for (const response of await waiting) {
      assert.equal(response.status,200);
      assert.ok(Number(response.headers.get('x-frame')) > shared.previewSeq);
      assert.deepEqual(Buffer.from(await response.arrayBuffer()),jpeg);
    }
    assert.equal((await post({ empty: 1, occupied: 1, source: 'camera', inference_ms: 15 })).status, 202);
    const updated = await until(readStatus, status => status.latest?.seq > shared.latest.seq);
    assert.ok(updated.previewSeq > shared.previewSeq);
    const image = await fetch(previewPath);
    assert.equal(image.status, 200);
    assert.deepEqual(Buffer.from(await image.arrayBuffer()), jpeg);
    assert.equal(updated.latest.preview, undefined);
    assert.equal((await fetch(http + '/internal/preview', { method: 'DELETE' })).status, 202);
    assert.equal((await fetch(previewPath)).status, 404);
    assert.equal((await readStatus()).latest.empty, 1);
    assert.equal((await upload()).status, 202);
    assert.equal((await post({ source: 'stopped' })).status, 202);
    assert.equal((await fetch(previewPath)).status, 404);
    await until(readStatus, status => status.latest?.source === 'stopped');
    console.log('Status kamera berhenti diterima.');
  } finally {
    if (observe) await observe.endAsync(true);
    await service.close();
  }
});
