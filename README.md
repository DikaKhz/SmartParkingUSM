# SmartParkingUSM

Sistem pemantauan okupansi parkir sepeda motor Universitas Semarang menggunakan YOLO26s, webcam USB, Python, Flask dan MQTT. Dikembangkan oleh Kelompok 5 untuk mata kuliah Computer Vision (TIS25038P).

## Fitur

- Deteksi slot_kosong dan slot_terisi.
- Dashboard admin dengan webcam serta hasil deteksi.
- Dashboard pengguna responsif dengan satu tampilan webcam dan detail koneksi.
- Pengiriman status MQTT melalui broker lokal dan akses lintas perangkat dalam Wi-Fi yang sama.
- Pemrosesan kamera bernomor melalui Python sehingga pengambilan frame tetap berjalan ketika tab admin diminimalkan.

## Menjalankan aplikasi

1. Siapkan Python 3.12 64-bit dan Node.js 22.19 atau lebih baru.
2. Jalankan MULAI_SMARTPARKING.bat. Pilih opsi 1 (laptop) atau 2 (laptop dan HP). Instalasi awal memerlukan internet.
3. Buka http://127.0.0.1:5000 dan pilih kamera bernomor. Klik Mulai kamera. Aktifkan Bagikan cuplikan ke Monitor Parkir jika diperlukan.
4. Dashboard pengguna laptop: http://127.0.0.1:8765. Untuk HP pada Wi-Fi yang sama, buka URL Dashboard HP yang muncul di terminal. Panduan lengkap tersedia pada MULAI DI SINI.md.

Bobot best.pt adalah model YOLO26s hasil pelatihan kelompok. Cache ONNX dibuat otomatis bila diperlukan. Untuk uji integrasi MQTT, jalankan npm test setelah dependensi Node.js terpasang.

## Berkas Tugas 2

Folder tugas-2 berisi capture_test.py, collect.py, deduplikasi.py, audit.py, kesepakatan_anotator.py, pedoman_anotasi.md dan panduan penggunaan. Audit arsip akuisisi memperoleh 692 citra dan 14.109 objek berlabel. Foto mentah dan metadata disimpan melalui Drive terbatas. Skema arsip historis berbeda dari skema dua kelas model final.

## Pelatihan

Dataset final Draf Petak v2 berisi 154 gambar (116 train, 15 validasi, 23 test) dengan kelas slot_kosong dan slot_terisi. Notebook pelatihan: https://colab.research.google.com/drive/1i6I9VdmttKq-uMz1MAhFyR_8Fx_7Ip9a

## Anggota Kelompok 5

- Leo Alviando
- Daniswara Dwi Saputra
- Arya Dwi Rasyid
- Dika Putra Kizballah
- Ilham Hudallah
- Nur Khasan

Dosen pengampu: Dr. Aria Hendrawan, S.T., M.Kom.  
Program Studi S1 Teknik Informatika, FTIK, Universitas Semarang.

## Privasi dan atribusi

Dataset mentah, rekaman lapangan, dan kredensial koneksi disimpan pada penyimpanan terbatas. Paket ini memuat kode proyek dan bobot final. Pustaka pihak ketiga tercantum pada requirements.txt, package.json, dan package-lock.json. ChatGPT dan Codex membantu pengembangan, audit, serta penyusunan dokumentasi. Hasil diverifikasi melalui notebook, uji integrasi lokal, serta demo kelompok tanggal 17 Desember 2026.

