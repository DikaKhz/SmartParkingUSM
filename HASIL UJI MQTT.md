# Hasil Uji MQTT SmartParkingUSM

Uji dijalankan pada laptop Windows pada 16 Desember 2026. Broker Aedes 2.1.0 dan klien MQTT.js 5.18.0 menggunakan MQTT 3.1.1 pada alamat loopback. Publisher mengirim hitungan dan cap waktu ke topik `usm/parking/kelompok5/laptop01/status` menggunakan QoS 1. Penerima membaca hasil dari subscriber MQTT melalui HTTP lokal.

| Pengujian | Hasil yang diamati |
|---|---|
| Pengiriman simulasi | Pesan berisi 3 kosong dan 0 terisi diterima klien pengamat dan endpoint dashboard. Paket diterima dengan QoS 1. |
| Pemulihan sambungan MQTT | Setelah soket broker diputus, subscriber kembali menerima status simulasi 2 kosong dan 1 terisi dalam 907 ms pada satu percobaan lokal. |
| Penghentian monitor | Pesan `stopped` diterima dan penerima menandai sumber berhenti. |
| Inferensi foto parkir | Foto contoh paket diproses pada 416 piksel dengan model YOLO26s dari paket. Hasil 2 kosong dan 4 terisi, dengan waktu inferensi 311 ms, diterima utuh melalui Flask, broker dan endpoint penerima. |

Pengujian inferensi menggunakan satu foto contoh dan mengirim hitungan melalui endpoint yang dipakai monitor. Uji kamera USB, akses dari HP, dan perubahan petak di lapangan masih perlu dicatat terpisah. Waktu pemulihan mengukur sambungan klien MQTT lokal, tanpa gangguan jaringan Wi-Fi atau broker eksternal.
