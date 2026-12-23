# Bukti project final

Kelompok 5. Laptop, webcam USB, YOLO26s, dashboard lokal dan MQTT QoS 1.

Uji tambahan tanggal 23 Desember 2026 menggunakan kondisi okupansi simulasi dan broker lokal aktual. `uji-dashboard.json` berisi waktu pembaruan kedua browser (233 ms) dan pemulihan setelah soket MQTT diputus (871 ms sampai subscriber, 1097 ms sampai dua browser). `log-subscriber-simulasi.csv` berisi 4 pesan termasuk 1 duplikasi, 3 seq unik. Tidak ada citra pada payload MQTT. Uji tidak mewakili 7 hari lapangan atau putus Wi-Fi 5 menit.

Jalankan uji dari Node.js dengan dependensi aplikasi dan Playwright tersedia:

```
node project/uji-dashboard.mjs . output-demo PATH_KE_PLAYWRIGHT
```

`output-demo` berisi tangkapan layar browser dan catatan pengujian. Playwright perlu Chrome yang terpasang pada path di skrip atau path executable yang sesuai perangkat.

Catatan: prototipe v6 menggunakan jaringan lokal dan pending status di RAM. TLS, ACL, buffer SQLite, broker cloud, Last Will, audit snapshot otomatis dan log lapangan 7 hari belum diterapkan atau diuji. Hasil proyek dan keterbatasannya ditulis dalam laporan IMRaD yang dikumpulkan melalui Drive.
