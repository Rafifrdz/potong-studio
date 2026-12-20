# Potong Studio

Potong adalah editor klip talking head lokal. Aplikasi membuka landing page di `/` dan editor di `/studio`. Tautan proyek lama yang memakai `/?project=…` diarahkan ke editor.

## Menjalankan dari source

1. Gunakan Node.js 22 atau versi yang lebih baru dan jalankan `npm ci`. Pastikan paket `ffmpeg-static` berhasil menjalankan pemasang binarinya. Pada npm yang membatasi install scripts, ikuti opsi allowlist npm untuk `ffmpeg-static` dan `onnxruntime-node`.
2. Jalankan `npm run setup:models` untuk memasang bobot Whisper Small dan Large v3 Turbo. Unduhan sekitar 1,4 GB. Kedua model dipakai untuk Turbo dan penyelarasan kata.
3. Jalankan `npm start`, lalu buka [Potong](http://127.0.0.1:3210/).
4. Untuk pemilihan hook dan B-roll berbasis AI, jalankan 9Router di port 20128. Jika router membutuhkan token, isi variabel lingkungan `NINEROUTER_KEY` sebelum menjalankan aplikasi.

## Peta kode

| Lokasi | Tanggung jawab |
|---|---|
| `server.mjs` | HTTP, penyimpanan proyek, antrean, dan integrasi 9Router |
| `asr.mjs` | Worker Whisper lokal |
| `broll.mjs` | Pencarian dan normalisasi media sisipan |
| `public/captions.js` | Definisi preset, frasa, timing, dan pemilihan kata utama |
| `public/caption-view.js` | Presentasi caption untuk browser |
| `public/composition.js` dan `public/motion.js` | Timeline, Smart Cut, dan keyframe yang dipakai bersama |
| `public/studio.js` | Kontrol editor |
| `graphics.mjs` dan `render.mjs` | Komposisi caption ASS dan ekspor FFmpeg |
| `public/index.html` dan `public/landing.*` | Landing page dan demonstrasi gaya |

## Data dan aset

Folder `data/` menyimpan media sumber, transkrip, proyek, dan hasil render. `models/` menyimpan bobot lokal. Git mengabaikan kedua folder, token lingkungan, dan media video lokal. Source menyertakan foto ilustrasi buatan AI untuk demo dan font berlisensi SIL Open Font License. Lisensi masing-masing font ada di `public/fonts/`.

Preset Amber Script, Citrus Script, dan Aqua Italic memakai glow serta tipografi campuran yang terinspirasi dari [referensi MotionMeister di Uppbeat](https://uppbeat.io/motion-graphics/asset/subtitle-typography-design-with-glow-effect-18637). Efek dibangun di CSS dan ASS.

Server ini berjalan pada loopback untuk penggunaan lokal. [Rencana implementasi dan pekerjaan sebelum rilis publik](PLAN.md).
