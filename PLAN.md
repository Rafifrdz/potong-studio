# Potong Studio · implementasi editor klip

## Alur utama
Unggah satu rekaman, pilih transkripsi lokal dan model hook, dengarkan draf terpilih, rapikan ucapan, atur framing, tambahkan sisipan, periksa caption, lalu ekspor MP4. Proyek lama dibuka dengan keputusan edit tersimpan. Untuk mengganti mesin transkripsi, analisis sebagai proyek baru.

## Tahapan dan kriteria penerimaan
1. Transkripsi. Pilihan awal Whisper Large v3 Turbo kuantisasi lokal, alternatif Small. Gunakan timestamp kata dan jendela audio yang tumpang tindih. Uji nama, angka, jeda dan batas kalimat pada Neysa. Pisahkan proses inferensi agar memori kembali setelah selesai. Ukur waktu dan catat kegagalan.
2. Hook. Kirim teks ber-ID dan durasi saja ke 9Router. Pilih kalimat pembuka yang punya konteks, sertakan alasan, isi dan akhir. Validasi indeks, hilangkan pengulangan dan batasi durasi. Tampilkan sumber keputusan dan sediakan analisis ulang untuk proyek lama. Gunakan peringkat lokal saat router gagal.
3. Smart Cut. Cari pengulangan, filler dan jeda pada timestamp sumber. Tampilkan jumlah usulan. Terapkan secara eksplisit, sisakan ruang napas, batalkan lewat undo. Gunakan perubahan framing pada kalimat penting dan jaga agar tiap pergantian caption tidak memicu zoom.
4. Timeline. Gunakan detik sumber untuk trim klip dan detik hasil untuk posisi lapisan. Drag bagian tengah video untuk menukar urutan, ujung untuk trim, ruler untuk scrub. Zoom harus mempertahankan acuan waktu. Satu drag menghasilkan satu langkah undo. Caption dan audio sumber mengikuti klip.
5. Grafis. Sorot kata aktif, sediakan gaya minimal dan pop, kontrol ukuran dan tinggi. Sediakan stiker, sisipan judul, foto dan video B-roll tanpa mengganti audio pembicara. Lapisan punya waktu mulai, durasi serta posisi. Komposisi preview dan export membaca data yang sama.
6. Pemeriksaan. Uji lewat browser lokal dengan rekaman nyata, input keyboard, drag, simpan dan buka kembali. Periksa frame MP4, durasi audio dan video, serta tampilan terang, gelap dan layar sempit.
7. Sebelum rilis publik. Tambahkan migrasi skema dan versi proyek, autentikasi, kontrol akses media, batas pemakaian per pengguna, antrean persisten dan retry, isolasi worker FFmpeg, retensi aset dan pemantauan biaya. Uji render serentak, pemulihan setelah restart, dan beban proyek 20 menit. Konfigurasi localhost adalah untuk satu pengguna.

## Acuan visual
Video referensi berdurasi sekitar sepuluh detik memakai caption yang berubah mengikuti ucapan, penekanan singkat, close-up dan kartu sisipan. Adaptasi dengan tipografi kontras dan kontrol editor netral. Utamakan keterbacaan dan pertahankan suara asli.

# Potong — rencana implementasi
1. Lokal dahulu. Node 22+, server loopback, folder privat per UUID, upload maksimal 1 GB dan 20 menit. Antrean satu proses membatasi CPU. FFmpeg membuat proxy dan audio mono.
2. Whisper lokal menghasilkan segmen. 9Router opsional memilih ID hook dan isi dari transkrip. Validasi batas dan duplikasi. Cadangan lokal jika provider gagal.
3. Editor. Tiga kandidat jika bahan cukup, mode utuh, delapan gaya, potong dan urutkan segmen, koreksi caption, ganti transisi. Simpan keputusan terpisah dari sumber.
4. Export. Worker membaca snapshot revisi, render vertikal H.264/AAC. Uji upload, transkrip, preview, revisi dan MP4.
5. Sebelum publik. Pisahkan worker dari web, pindah file ke R2 privat dengan multipart signed upload, metadata ke Supabase Auth/Postgres dengan RLS. Gunakan Queues dengan lease, retry terbatas dan kunci project+revision. Batasi menit, atur penghapusan dan persetujuan pengiriman transkrip. Uji isolasi antar akun, timeout dan beban sebelum membuka akses.

## Iterasi kualitas klip
1. Bandingkan transkrip Neysa dengan Whisper Small lokal. Hindari memotong kata pada batas 30 detik. Pertahankan versi lama dan buat salinan untuk perbandingan.
2. Tentukan batas pada jeda yang tenang. Pertahankan urutan sumber dan jeda alami. Kelompokkan rentang kontinu saat export, beri fade audio singkat pada potongan nyata.
3. Buat timeline dengan gambar sumber, gelombang suara, scrubbing dan pintasan. Pertahankan posisi saat mengubah gaya. Sediakan tema terang dan gelap dengan kontras netral.
4. Uji hasil transkripsi, pergantian segmen, spasi saat fokus berpindah, ekspor dan sinkronisasi durasi audio/video. Uji desktop dan ponsel.
