# Dataku

Situs statis pribadi Abdul Hakim, S.H., M.A. — profil (CV), pengumuman, sertifikat, hasil lomba, dan portal akademik (SPMB, ujian, input nilai).

Tidak ada proses build. Semua halaman adalah HTML mandiri dengan CSS/JS inline, dilayani langsung oleh Vercel.

## Struktur

| File | Isi |
|---|---|
| `index.html` | Profil / CV |
| `pengumuman.html` | Pengumuman & jurnal |
| `spmb.html` | Cek kelulusan SPMB berdasarkan ID pendaftar |
| `sertifikat.html` | Daftar sertifikat |
| `hasillomba.html` | Pengumuman hasil lomba |
| `ujian.html` | Portal ujian |
| `inputnilai.html` | Input nilai per mata kuliah |
| `scanktp.html` | Scan & arsip KTP (OCR) |
| `insya.html` | Tugas menulis insya' bahasa Arab (min. 700 kata, tanpa copy-paste, deteksi heuristik) |
| `soal.html` | Ujian: pilihan ganda dari sheet `Soal` → otomatis lanjut insya' (tanpa batas kata), semua instruksi bahasa Arab |
| `404.html` | Halaman error kustom |
| `manifest.json` | Metadata PWA (nama, ikon, warna) |
| `robots.txt` | Aturan crawler |
| `sitemap.xml` | Daftar URL untuk mesin pencari |

Aset gambar: `logo.webp`, `fotoprofil.webp`, `favicon.png`, `icon-192.png`, `icon-512.png`, `apple-touch-icon.png`.

## Sumber data

Data tidak disimpan di repo. Semua konten diambil saat halaman dibuka dari Google Apps Script, yang membaca/menulis Google Sheets.

| Halaman | Endpoint (Apps Script) | Action |
|---|---|---|
| `spmb.html` | `AKfycbzX…` | `ambilDataSPMB` |
| `ujian.html` | `AKfycbzX…` | `ambilDataTimer`, `ambilSemuaDataUjian`, `cek_versi` |
| `pengumuman.html` | `AKfycbzX…` | `ambilSemuaDataPengumuman` |
| `sertifikat.html` | `AKfycbzX…` | `ambilDataSertifikat` |
| `inputnilai.html` | `AKfycbzT…` | `refresh`, `version`, `history`, POST simpan nilai |
| `hasillomba.html` | `AKfycbwx…` | data hasil lomba |
| `scanktp.html` | `AKfycbwj…` | `scan_and_save` |
| `insya.html` | `AKfycbw5…` (kode di `gas/insya/Code.gs`) | `getInfo`, `submit`, `adminUpdate`, `adminDaftar`, `adminDetail` |
| `soal.html` | `AKfycbzj…` (kode di `gas/soal/Code.gs`) | `getInfo`, `cariPeserta`, `bukaSoal`, `kirimPg`, `kirimInsya`, `adminUpdate` (GET `ambilSoal` perlu `sandi`) |

URL lengkap endpoint ada di blok `<script>` masing-masing halaman (konstanta `API_URL` / `SCRIPT_URL` / `GAS_URL`).

## Menambah pengumuman

1. Buka spreadsheet sumber yang dibaca endpoint `ambilSemuaDataPengumuman`.
2. Tambahkan satu baris baru dengan urutan kolom yang sama seperti baris sebelumnya.
3. Simpan. Halaman akan menampilkan data baru saat dibuka ulang (tidak perlu deploy).

## Deploy

- Hosting: **Vercel**, terhubung ke repo ini. Setiap push ke `main` otomatis ter-deploy ke produksi; branch lain menghasilkan preview URL.
- Domain produksi: <https://dataku.vercel.app>
- Rollback: buka dashboard Vercel → Deployments → pilih deploy sebelumnya → *Promote to Production*, atau `git revert` lalu push.

## Preview lokal

```bash
python3 -m http.server 4321
# lalu buka http://127.0.0.1:4321/
```

Halaman akan memanggil Apps Script sungguhan, jadi butuh koneksi internet.

## Aplikasi Insya'

- Halaman: `insya.html` — form NIM (opsional), Nama, Semester + kotak tulis Arab (RTL).
- Draf tersimpan otomatis di `localStorage` perangkat (teks, identitas, dan metrik ketikan) sehingga pengerjaan bisa dicicil meski HP mati atau internet putus; draf dihapus setelah berhasil dikirim.
- Minimal kata dihitung di browser (penunjuk kekurangan kata) **dan** dihitung ulang di server saat submit.
- Copy-paste, drag-lepas, klik kanan diblokir di kotak tulis; setiap percobaan dicatat dan dikirim sebagai `meta.jumlahPaste`.
- Deteksi AI/Google Translate bersifat heuristik (skor kecurigaan + catatan) untuk ditinjau admin, bukan penolakan otomatis.
- Sumber Apps Script ada di `gas/insya/Code.gs`. Sheet `Pengaturan` dan `Jawaban` dibuat otomatis.
- Admin mengubah `Judul`, `Status` (BUKA/TUTUP), `Deadline`, `MinimalKata` langsung di sheet `Pengaturan`, atau lewat endpoint `adminUpdate` dengan token dari fungsi `siapkanAdmin()`.
- **Panel admin riwayat**: tautan kecil "Admin" di footer `insya.html` membuka panel berisi daftar kiriman (nama, NIM, semester, jumlah kata, skor kecurigaan, status tinjau), filter status & pencarian, serta tombol "Lihat Teks" untuk membaca insya lengkap + metrik deteksi. Panel meminta sandi admin yang dicek di server (konstanta `SANDI_ADMIN` di `Code.gs`); sandi tidak ditulis di HTML.

## Penghitung pengunjung

- `pengunjung.js` dipasang di semua halaman (`<script src="/pengunjung.js" defer></script>`) dan menampilkan "👁 N pengunjung" di tengah, pada baris tersendiri di bagian paling bawah footer (halaman tanpa footer: blok kecil di tengah, di akhir konten). Disembunyikan otomatis saat dicetak / disimpan PDF lewat `@media print`.
- Sumber angka: [Abacus](https://abacus.jasoncameron.dev) — namespace `dataku.vercel.app`, key `pengunjung` (pengunjung unik: `hit` hanya saat browser baru, selain itu `get`) dan `kunjungan` (total halaman dibuka, `hit` setiap muat halaman).
- Pengunjung unik dikenali dari penanda di `localStorage` browser (`dataku_pengunjung_v1`).
- Tidak ada server sendiri yang dibutuhkan; tidak ada kode Apps Script untuk penghitung.

## Aplikasi Ujian (`soal.html`)

- Untuk SPMB. Identitas peserta hanya **Nama Lengkap** (الاسم الكامل) dan **No. Pendaftaran** (رقم التسجيل) — tanpa NIM/semester.
- Daftar peserta ada di sheet **`Peserta Tes`** (dibuat otomatis): kolom `No.` | `No. Pendaftaran` | `الاسم الكامل` (nama Arab) | `Nama Lengkap` (nama Latin).
- Saran nama muncul sejak peserta mengetik **1 huruf** di kolom nama (cocok ke `Nama Lengkap` maupun `الاسم الكامل`, maks. 12 hasil, aksi `cariPeserta`; daftar peserta di-cache 5 menit di server, hasil kueri di-cache di browser) → memilih salah satu otomatis mengisi **Nama Arab** di field الاسم الكامل dan **No. Pendaftaran** di field رقم التسجيل (readonly). Saat kirim, server memvalidasi pasangan Nama + No. Pendaftaran ada di `Peserta Tes`.
- Soal pilihan ganda dibaca dari sheet `Soal` (`No.`, `Teks`, `Pertanyaan`, `Opsi A`–`D`, `Kunci Jawaban`, `Poin`). Kunci tidak dikirim ke browser; penilaian di server.
- Sheet `Admin`: `Status` (`BUKA`/`TUTUP`), `NamaUjian`, `JudulInsya`, `Sandi` (sandi untuk membuka soal; bawaan `spmb2026`, bisa diubah kapan saja di sel Nilai).
- Soal baru dikirim ke browser setelah peserta memilih nama (رقم التسجيل terisi) **dan** memasukkan sandi yang benar (`action: bukaSoal` → membalas `tiket` sesi 6 jam + daftar soal; `kirimPg` mewajibkan tiket tersebut).
- Sheet `Jawaban`: satu baris per peserta — Waktu, No. Pendaftaran, الاسم الكامل, Nama Lengkap, Token, skor PG, rincian, lalu teks insya + metrik deteksi. Satu No. Pendaftaran hanya bisa sekali.
- Alur: identitas + soal PG → `kirimPg` (server menilai, membalas token) → otomatis pindah ke tahap insya' (kotak tulis Arab RTL, tanpa batas kata, copy-paste diblokir) → `kirimInsya` dengan token → sukses. Semua instruksi dan pesan peserta berbahasa Arab; logo di kiri & footer mengikuti arah halaman lain.
- Sumber Apps Script: `gas/soal/Code.gs`.

## Catatan keamanan

- Endpoint Apps Script dapat dipanggil siapa pun yang tahu URL-nya. Endpoint yang menulis data (simpan nilai, `scan_and_save`) **belum memiliki autentikasi** dan perlu ditambahkan token sebelum dipakai lebih luas.
- `inputnilai.html` dan `scanktp.html` sengaja diblokir dari mesin pencari lewat `robots.txt`, tetapi itu bukan pengamanan akses.
- Data pribadi di halaman profil (nomor telepon, alamat, NUPTK) memang ditampilkan atas permintaan pemilik situs; repo ini bersifat publik.
