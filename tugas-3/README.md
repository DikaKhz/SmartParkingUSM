# Tugas 3 – Pemrosesan citra, pelatihan dan logika okupansi

Kelompok 5 | SmartParkingUSM. Implementasi laptop dan webcam USB dengan YOLO26s.

## Hasil terukur

- Notebook pelatihan: https://colab.research.google.com/drive/1i6I9VdmttKq-uMz1MAhFyR_8Fx_7Ip9a (seed 42, validasi 15 citra).
- `test_metrics.json`: evaluasi ulang best.pt pada split test Draf Petak v2, 23 foto, 132 anotasi, imgsz 640. mAP50 0.895290; mAP50-95 0.509920. Hasil hanya satu seed.
- `latency_laptop.json`: 200 inferensi per ukuran (640, 416, 320), setelah 5 warmup, dengan 23 foto test yang diputar ulang, CPU AMD Ryzen 5 7520U, PyTorch. Median (ms): 205.80, 107.83, 80.31; p95 640: 282.37. Latensi meliputi pemanggilan predict; pengukuran tanpa webcam/MQTT dan tanpa Raspberry Pi.
- `slot_status_test.json`: 115/132 (87.12%) status anotasi pada 23 gambar test cocok pada IoU >= 0.5 dan confidence >= 0.25. Deteksi yang tidak cocok dihitung salah. Uji foto offline ini belum mengukur 100 frame maket ataupun debouncing.
- Evaluasi terpisah hujan/malam, rerata dan simpangan baku tiga seed, serta ekspor NCNN belum tersedia.

## Skrip

Jalankan dari direktori tugas-3 setelah memasang requirements.txt di direktori utama.

- `python evaluate_test.py DIREKTORI_OUTPUT ZIP_DATASET ../best.pt`: konversi label poligon menjadi kotak sesuai notebook, kemudian evaluasi test.
- `python benchmark_latency.py --weights ../best.pt --images DATASET/test/images --output latency_laptop.json`: benchmark lokal.
- `python evaluate_slot_status.py --weights ../best.pt --test DATASET/test --output slot_status_test.json`: memakai label kotak hasil konversi.
- `python define_slots.py FOTO_ACUAN --out slots.json`: klik empat sudut petak, U untuk membatalkan, S untuk menyimpan. Peta contoh slots.json berasal dari foto latihan awal beresolusi 1600 x 1200 dan khusus sudut tersebut. Foto acuan disimpan terbatas.
- `python run_local.py --weights ../best.pt --slots slots.json --source 0`: uji kamera yang sudah dikalibrasi (atau path video). Skrip ini versi eksperimen offline yang ditambahkan untuk Tugas 3; aplikasi dashboard di direktori utama tetap menggunakan stabilisasi dua frame. occupancy.py menyediakan pencocokan kotak-poligon dan debouncing tiga frame. Aturan titik tapak tersedia sebagai alternatif untuk model yang mendeteksi kendaraan; model final langsung memprediksi dua kelas status petak.

Bukti benchmark dan evaluasi test merupakan pengukuran ulang 23 Desember 2026 pada laptop. Skrip kalibrasi/okupansi baru belum diuji langsung dengan kamera lapangan.
