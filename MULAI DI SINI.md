# Demo MQTT SmartParkingUSM

Kamera USB dan YOLO26s berjalan pada laptop. Monitor mengirim jumlah petak terdeteksi ke broker MQTT lokal. Penerima berlangganan pesan dari broker dan menampilkan status di browser. Kiriman berisi hitungan, sumber, waktu, dan lama inferensi. Gambar tetap diproses oleh monitor di laptop.

## Coba di laptop dulu

1. Buka folder SmartParkingUSM-MQTT dan klik dua kali **MULAI_SMARTPARKING.bat**. Pilih **1**. Untuk salinan baru di komputer lain, siapkan Python 3.12 (64 bit), Node.js 22.19 atau lebih baru, dan internet untuk pemasangan awal. `best.pt` sudah ada di folder.
2. Colokkan kamera USB. Buka **http://127.0.0.1:5000** di Chrome atau Edge. Pilih **Kamera 1** atau **Kamera 2** sesuai webcam USB. Kamera bernomor dijalankan langsung oleh Python. Pilih **416 px**, klik **Mulai kamera**, dan izinkan kamera bila diminta. Tunggu persiapan model pertama kali selesai.
3. Buka **http://127.0.0.1:8765** di tab kedua. Tunggu tulisan **Terhubung** dan hitungan petak muncul. Nomor pesan dan waktu pembaruan terlihat di panel **Detail koneksi**. Dashboard menyembunyikan angka jika tidak ada status segar lebih dari lima detik.
4. Kamera bisa diganti dengan **Video lokal** untuk latihan. Dashboard menandai sumber tersebut sebagai video lokal. Gunakan kamera USB saat merekam bukti uji lapangan.

Untuk menampilkan gambar deteksi, centang **Bagikan cuplikan ke Monitor Parkir** pada pengaturan kamera di laptop. Pengguna melihat satu panel Webcam langsung. Admin juga dapat memeriksa panel Hasil deteksi. Tombol Sembunyikan kamera hanya mengatur tampilan perangkat tersebut.

## Tampilkan di HP

Hentikan aplikasi dengan Ctrl+C, lalu buka kembali file yang sama dan pilih **2**. Sambungkan HP dan laptop ke Wi-Fi privat yang sama. Di HP, buka link **Dashboard HP** dari jendela laptop, termasuk bagian akhir link. Gunakan alamat yang sesuai dengan jaringan Wi-Fi laptop jika muncul beberapa pilihan. Alamat tersebut berfungsi selama aplikasi masih berjalan. Untuk kamera bernomor, tab admin boleh diminimalkan. CMD boleh diminimalkan. Biarkan laptop tetap menyala dan aplikasi tetap berjalan. Jika aplikasi gagal, buka smartparking.log di folder proyek. Video lokal dan pilihan bertanda (browser) memakai pemutaran browser. Hentikan kamera dari dashboard admin seusai demo. Gunakan 127.0.0.1:8765 untuk mengecek penerima dari laptop yang sama. Di HP, pilih alamat IPv4 adaptor Wi-Fi laptop. Jika muncul izin jaringan Windows, lanjutkan di jaringan **Private** bila jaringan tersebut memang milik kelompok. Jika jaringan kampus memblokir komunikasi antarpengguna, pakai hotspot privat kelompok atau lanjutkan demo dua tab pada laptop.

## Bukti yang direkam

1. Arahkan kamera tetap ke tiga petak yang mudah terlihat. Rekam monitor laptop dan dashboard penerima. Tunjukkan tulisan **Terhubung**, nomor pesan, dan kondisi petak sesungguhnya.
2. Tunjukkan satu perubahan nyata ketika motor masuk atau keluar. Catat kondisi sebelum dan sesudah. Contoh urutan uji adalah **3 kosong dan 0 terisi**, lalu **2 kosong dan 1 terisi**. Gunakan angka yang benar-benar terlihat saat uji.
3. Kirim rekamannya beserta catatan jika ada prediksi yang meleset. Gunakan sudut yang menjaga wajah dan pelat nomor tidak terlihat jelas pada dokumentasi yang dibagikan.

Untuk mengulang uji pengiriman dan pemulihan koneksi dengan angka simulasi, buka terminal di folder ini dan jalankan `npm test`. Uji tersebut memutus sambungan kedua klien dari broker, lalu memeriksa apakah sambungan dan hitungan terakhir kembali. Saat broker terputus, aplikasi menjaga status terbaru yang masih segar. Paket ini belum menyediakan penyimpanan semua riwayat pesan, server cloud publik, atau pengukuran lapangan jangka panjang.
