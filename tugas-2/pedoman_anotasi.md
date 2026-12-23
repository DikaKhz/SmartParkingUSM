# Pedoman anotasi dataset SmartParkingUSM
## Arsip akuisisi v2 sebelum revisi (Tugas 2)
Format YOLO Detection: ID kelas, x tengah, y tengah, lebar, tinggi (semua koordinat numerik ternormalisasi).
- 0 helm: kotak mencakup helm yang terlihat.
- 1 motor: kotak mengikuti badan sepeda motor.
- 2 plat_nomor: kotak mengikuti plat yang terlihat. Tidak perlu menuliskan karakter identitas.
- 3 slot_kosong: batas petak parkir kosong yang terlihat.
- 4 slot_motor: area petak yang berisi motor.
Pada arsip historis, anotasi motor serta slot_motor dapat tumpang tindih karena mewakili dua jenis objek berbeda. Hindari duplikasi dalam satu kelas. Jangan mengarang batas petak yang tidak tampak.

## Tahap revisi sampai model final
Dataset Draf Petak v2 memakai hanya slot_kosong dan slot_terisi, dengan ID 0 dan 1. Label mengikuti wilayah petak yang dapat dikenali. Konversi poligon ke kotak dilakukan pada notebook final. Arsip Tugas 2 dan dataset final memiliki skema yang berbeda dan jangan dicampur sebagai satu dataset training.
## Pemeriksaan mutu
Periksa objek, kelas, batas kotak, koordinat, dan label yang tertinggal atau ganda. Foto yang mengandung identitas hanya untuk penyimpanan privat. Gunakan salinan disamarkan untuk dokumentasi.
## Uji dua anotator (prosedur yang disiapkan)
Ambil 10% foto (untuk 692 foto, 70 foto) secara representatif. Dua anotator manusia memberi label secara independen pada foto yang sama tanpa melihat pekerjaan masing-masing. Pasangkan satu-ke-satu dengan kelas sama dan IoU >= 0,5. Jalankan kesepakatan_anotator.py untuk menghitung F1 = 2 × pasangan cocok / (jumlah kotak A + jumlah kotak B). Hasil F1 saat ini belum tersedia.

