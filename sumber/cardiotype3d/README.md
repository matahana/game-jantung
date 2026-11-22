# CardioType 3D v0.1

Kuis ketik anatomi 3D jantung dan pembuluh darah. Struktur menyala merah pada model transparan; ketik namanya dalam bahasa Indonesia, Inggris, atau Latin. Tiga ronde (salin → huruf awal → dari ingatan), skor 0–100, kartu hasil, dan review berjarak.

## Cara membuka

| Perangkat | Cara |
| --- | --- |
| Laptop/PC, paling cepat | Klik dua kali `CardioType3D.html` (satu berkas, jalan tanpa internet) |
| Desktop sebagai aplikasi | `pip install pywebview` lalu `python cardiotype3d.py --desktop` |
| Desktop lewat peramban | `python cardiotype3d.py` |
| HP di kelas (WiFi sama) | Di laptop dosen: `python cardiotype3d.py --lan`, lalu mahasiswa membuka alamat yang tampil (atau pindai QR bila `pip install qrcode`) |
| HP sebagai aplikasi | Unggah isi folder `web/` ke hosting HTTPS (mis. GitHub Pages), buka di Chrome/Safari, lalu "Tambahkan ke layar utama". Setelah dibuka sekali, aplikasi jalan luring. |

Python 3.8+ tanpa paket wajib. `pywebview` dan `qrcode` opsional.

## Isi v0.1

- 54 struktur dalam 7 level + ujian campuran (L8):
  L1 ruang jantung · L2 pembuluh besar · L3 katup & interior · L4 arteri koroner · L5 vena jantung · L6 cabang aorta (termasuk arteri subklavia kiri) · L7 vena abdomen & panggul.
- Mode bahasa: Indonesia, Inggris, Latin, Campur (acak per soal), Bebas (ronde 3 menerima bahasa apa pun).
- Jelajah: model berwarna (arteri merah, vena biru), klik struktur untuk melihat tiga nama, asal kata, dan sudut klinis.
- Review harian (Leitner 5 kotak: 1, 3, 7, 14, 30 hari), streak, tiga bintang per level.
- Mode kelas: dosen membuat kode (`CT-L4-ID-XXXXX`), semua mahasiswa mendapat soal dan urutan sama; hasil diekspor CSV atau disalin sebagai ringkasan.
- Pengaturan: tema gelap/terang, ukuran huruf, warna target untuk buta warna, keyboard layar/sistem, toleransi salah eja.

## Skor

Skor = 100 × Σ(poin ronde 1 + 2 + 3 − 0,5 × petunjuk) / (6 × jumlah struktur).
Ronde 1 = 1 poin, ronde 2 = 2, ronde 3 = 3. Benar setelah diulang atau hampir benar (salah 1 huruf pada kata ≥ 8 huruf) = setengah poin.
Predikat: A ≥ 85, B 70–84, C 55–69, D < 55.

## Untuk dosen dan pengembang

- `python cardiotype3d.py --cek` memeriksa kamus: tiga nama terisi, mesh ada di model, tidak ada jawaban ganda antarstruktur.
- `python cardiotype3d.py --ekspor-kamus kamus.csv` mengekspor kamus dengan kolom validasi dosen.
- Kamus ada di `data/terms.json` (nama, alias, singkatan, asal kata, petunjuk lokasi, sudut klinis). Setelah mengubahnya, bangun ulang HTML dari kode sumber agar perubahan masuk ke aplikasi.

## Batasan yang diketahui

- Model HRA belum memuat aurikula, apeks/sulkus sebagai objek terpisah, sistem konduksi, cabang sirkumfleks, arteri vertebralis, arteri torasika interna, dan arteri tungkai. Level L6 kurikulum PRD (sistem konduksi) dan sebagian L7–L9 menyusul.
- Nama arteri renalis kanan/kiri di model HRA tertukar, sehingga di aplikasi digabung menjadi "arteri renalis".
- Istilah Indonesia, alias, dan sudut klinis menunggu validasi dua dosen anatomi.

Model 3D: Human Reference Atlas (HuBMAP/NIH), CC BY 4.0 — lihat `LICENSE-ASSETS.txt`.

## Membangun ulang dari kode sumber

Folder `src/` berisi kode aplikasi (three.js r169), kamus `data/terms.json`, dan model `assets/cardio.glb`.

```
cd src
npm install
npm test          # uji logika skor, pencocokan, Leitner, kode kelas
npm run build     # menghasilkan dist/CardioType3D.html dan dist/CardioType3D/web/
```
