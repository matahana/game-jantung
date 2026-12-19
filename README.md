# Game Jantung

Aplikasi pembelajaran jantung dan pembuluh darah.

| Aplikasi | Keterangan | Buka |
|---|---|---|
| **Atlas 3D jantung** | Editor 3D realtime: Normal, ASD, VSD, PDA, ToF, TGA | https://matahana.github.io/game-jantung/atlas-3d-jantung/ |
| **CardioType 3D** v0.1 | Kuis ketik nama anatomi (ID/EN/Latin) pada model 3D transparan; skor 0–100, review berjarak, mode kelas | https://matahana.github.io/game-jantung/cardiotype3d/ |

## Struktur
- `cardiotype3d/` — versi web (PWA), langsung dilayani GitHub Pages
- `cardiotype3d/unduh/CardioType3D.html` — satu berkas offline (klik dua kali)
- `sumber/cardiotype3d/` — kode sumber, data istilah, peluncur Python (`cardiotype3d.py`)

## Kredit
Model 3D jantung dan pembuluh darah: Human Reference Atlas (HuBMAP/NIH), VH Male Heart v1.3 dan Blood Vasculature v1.3, lisensi CC BY 4.0. Lihat `cardiotype3d/LICENSE-ASSETS.txt`.

Nama Indonesia, alias, dan catatan klinis pada v0.1 belum divalidasi dosen anatomi.

## Atlas 3D jantung
Editor 3D jantung realtime (Normal, ASD, VSD, PDA, ToF, TGA): https://matahana.github.io/game-jantung/atlas-3d-jantung/

Model: BodyParts3D, © The Database Center for Life Science, lisensi CC Attribution 4.0 International. Untuk edukasi, bukan pengganti pemeriksaan dokter.
