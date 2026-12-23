# SmartParkingUSM – Tugas 2

Adaptasi praktikum 1–3 menggunakan laptop Windows, webcam USB, dan Roboflow. Arsip audit adalah SmartParkingUSM v2 cadangan 27 Oktober 2026, 692 gambar. Kode capture_test.py dan collect.py merupakan adaptasi untuk webcam laptop yang disiapkan untuk reproduksi, bukan bukti bahwa akuisisi awal menggunakan skrip tersebut. Dokumentasi uji lapangan menggunakan laptop dan kamera USB. 

Pasang dependensi dengan Python 3.12 dan pip install -r requirements.txt.
- python capture_test.py --camera 0
- python collect.py --camera 0 --condition cerah --density sedang --location parkir_depan
- python deduplikasi.py "arsip_asli.zip" dataset_baru
- python audit.py dataset_baru
- python kesepakatan_anotator.py label_A label_B

Deduplikasi memakai SHA-256 serta dHash 64-bit dengan jarak Hamming maksimum 8 dan selisih absolut rata-rata grayscale 32×32 maksimum 8/255 secara bersamaan. Metadata menyimpan petunjuk tanggal/waktu dari nama file jika tersedia, proksi kecerahan, proksi kepadatan dari jumlah label motor, serta status cuaca belum diverifikasi. Pembagian yang diaudit adalah pembagian asli ekspor. Tanggal akuisisi asli tidak lengkap sehingga split berbasis hari belum terverifikasi.

Simpan foto dan label di Drive USM terbatas kepada dosen/asisten, di luar repo. Repositori disarankan privat. Folder data yang dipakai training final tersedia pada Roboflow Draf Petak v2 dan berbeda dengan arsip awal ini.

