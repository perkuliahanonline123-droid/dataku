# Dataku

Situs statis pribadi Abdul Hakim, S.H., M.A. — profil (CV), pengumuman, sertifikat, hasil lomba, dan portal akademik (SPMB, ujian, input nilai).

Tidak ada proses build. Semua halaman adalah HTML mandiri dengan CSS/JS inline, dilayani langsung oleh Vercel.

## Struktur

Semua halaman memakai **URL bersih tanpa `.html`** dalam bentuk folder (`/esai/`, `/uts-uas/`, dst.) di Vercel. `vercel.json` mengaktifkan `trailingSlash: true`; setiap halaman diberi `<base href="/">` agar aset & tautan relatif tetap mengarah ke root. Alamat `.html` lama tetap tersedia sebagai pengalih (meta refresh + `location.replace`) ke URL folder barunya, termasuk `ujian.html`, `imtihan.html`, dan `exam.html` ke `/uts-uas/`.

| URL | File | Isi |
|---|---|---|
| `/` | `index.html` | Profil / CV |
| `/pengumuman/` | `pengumuman/index.html` | Pengumuman & jurnal |
| `/spmb/` | `spmb/index.html` | Cek kelulusan SPMB berdasarkan ID pendaftar |
| `/sertifikat/` | `sertifikat/index.html` | Daftar sertifikat |
| `/hasillomba/` | `hasillomba/index.html` | Pengumuman hasil lomba |
| `/ikhtibar/` | `ikhtibar/index.html` | Ujian pilihan ganda bahasa Arab (Nama + Semester; tanpa insya'; semua jawaban direkam) |
| `/uts-uas/` | `uts-uas/index.html` | Portal UTS/UAS (tautan soal UTS/UAS + timer jadwal — endpoint `AKfycbzX…`); `ujian.html`, `imtihan.html`, & `exam.html` hanya pengalih ke halaman ini |
| `/inputnilai/` | `inputnilai/index.html` | Input nilai per mata kuliah |
| `/scanktp/` | `scanktp/index.html` | Scan & arsip KTP (OCR) |
| `/insya/` | `insya/index.html` | Tugas menulis insya' bahasa Arab (min. 700 kata, tanpa copy-paste, deteksi heuristik) |
| `/esai/` | `esai/index.html` | Tugas esai bahasa Arab (soal dikelola admin, tanpa minimal kata, word count, anti copy-paste & proteksi layar) |
| `404` | `404.html` | Halaman error kustom |
| — | `manifest.json` | Metadata PWA (nama, ikon, warna) |
| — | `robots.txt` | Aturan crawler (memakai path folder) |
| — | `sitemap.xml` | Daftar URL untuk mesin pencari (memakai path folder) |

Aset gambar: `logo.webp`, `fotoprofil.webp`, `favicon.png`, `icon-192.png`, `icon-512.png`, `apple-touch-icon.png`.

## Sumber data

Data tidak disimpan di repo. Semua konten diambil saat halaman dibuka dari Google Apps Script, yang membaca/menulis Google Sheets.

| Halaman | Endpoint (Apps Script) | Action |
|---|---|---|
| `/spmb/` | `AKfycbzX…` | `ambilDataSPMB` |
| `/ikhtibar/` | `AKfycbwPmv…` (kode di `gas/soal/Code.gs`) | `getInfo`, `ambilSoal`, `cariPeserta`, `bukaSoal`, `kirimPg`, `adminUpdate`, `adminInfo`, `adminDaftar`, `adminDetail`, `cek_versi` |
| `/pengumuman/` | `AKfycbzX…` | `ambilSemuaDataPengumuman` |
| `/sertifikat/` | `AKfycbzX…` | `ambilDataSertifikat` |
| `/inputnilai/` | `AKfycbzT…` | `refresh`, `version`, `history`, POST simpan nilai |
| `/hasillomba/` | `AKfycbwx…` (kode di `gas/lomba/Code.gs`) | `ambilHasilLomba`, `cek_versi` |
| `/scanktp/` | `AKfycbwj…` | `scan_and_save` |
| `/insya/`, `/esai/` | `AKfycbw5…` (kode di `gas/insya/Code.gs`) | `getInfo`/`getInfoEsai`, `submit`/`submitEsai`, `adminInfo`/`adminInfoEsai`, `adminUpdate`/`adminUpdateEsai`, `adminDaftar`/`adminDaftarEsai`, `adminDetail`/`adminDetailEsai`, `cek_versi` |

URL lengkap endpoint ada di blok `<script>` masing-masing halaman (konstanta `API_URL` / `SCRIPT_URL` / `GAS_URL`).

## Menambah pengumuman

1. Buka spreadsheet sumber yang dibaca endpoint `ambilSemuaDataPengumuman`.
2. Tambahkan satu baris baru dengan urutan kolom yang sama seperti baris sebelumnya.
3. Simpan. Halaman akan menampilkan data baru saat dibuka ulang (tidak perlu deploy).

## Deploy

- Hosting: **Vercel**, terhubung ke repo ini. Setiap push ke `main` otomatis ter-deploy ke produksi; branch lain menghasilkan preview URL.
- Domain produksi: <https://dataku.vercel.app>
- URL bersih tanpa `.html`: semua halaman memakai path folder (`/esai/`, `/uts-uas/`, dst.); alamat `.html` lama otomatis dialihkan ke URL barunya.
- Rollback: buka dashboard Vercel → Deployments → pilih deploy sebelumnya → *Promote to Production*, atau `git revert` lalu push.

## Preview lokal

```bash
python3 -m http.server 4321
# lalu buka http://127.0.0.1:4321/
```

Halaman akan memanggil Apps Script sungguhan, jadi butuh koneksi internet.

## Aplikasi Insya'

- Halaman: `/insya/` — form NIM (opsional), Nama, Semester + kotak tulis Arab (RTL).
- Draf tersimpan otomatis di `localStorage` perangkat (teks, identitas, dan metrik ketikan) sehingga pengerjaan bisa dicicil meski HP mati atau internet putus; draf dihapus setelah berhasil dikirim.
- Minimal kata dihitung di browser (penunjuk kekurangan kata) **dan** dihitung ulang di server saat submit.
- Copy-paste, drag-lepas, klik kanan diblokir di kotak tulis; setiap percobaan dicatat dan dikirim sebagai `meta.jumlahPaste`.
- Deteksi AI/Google Translate bersifat heuristik (skor kecurigaan + catatan) untuk ditinjau admin, bukan penolakan otomatis.
- Sumber Apps Script ada di `gas/insya/Code.gs`. Sheet `Pengaturan` dan `Jawaban` dibuat otomatis.
- Admin mengubah `Judul`, `Status` (BUKA/TUTUP), `Mulai`, `Selesai`, `MinimalKata` langsung di sheet `Pengaturan`, atau lewat endpoint `adminUpdate` dengan token/sandi admin (`hakim.92`). `Mulai`/`Selesai` format `YYYY-MM-DD HH:mm` WIB — di luar rentang itu peserta melihat layar tertutup (`Tugas belum dimulai` / `Waktu pengerjaan berakhir`); baris `Deadline` lama otomatis diubah menjadi `Selesai`.
- **Panel admin 2 tab**: tautan kecil "Admin" di footer `/insya/` → sandi admin `hakim.92` → dua tab:
  - **Pengaturan Tugas**: form `Status` (BUKA/TUTUP), `Mulai`, `Selesai` (WIB), `Judul`, dan `MinimalKata`, plus info status efektif (memakai `adminInfo` & `adminUpdate`; `adminUpdate` mereset versi cache global).
  - **Riwayat Kiriman**: daftar kiriman (nama, NIM, semester, jumlah kata, skor kecurigaan, status tinjau), filter status & pencarian, serta tombol "Lihat Teks" untuk membaca insya lengkap + metrik deteksi dan Cetak PDF. Aksi baca (`adminInfo`, `adminDaftar`, `adminDetail`) tidak mengubah cache/versi.
  - Sandi dicek di server (konstanta `SANDI_ADMIN` di `Code.gs`); sandi tidak ditulis di HTML.

## Penyimpanan draf & mode offline (`localStorage`)

Semua halaman yang memiliki isian atau pekerjaan pengguna menyimpan draf otomatis di perangkat agar tidak hilang saat internet putus, refresh, atau tab tertutup. Draf dihapus setelah data berhasil dikirim/disimpan.

- `/ikhtibar/` — menyimpan `الاسم الكامل`, `الفصل الدراسي`, daftar soal yang sudah terbuka, semua jawaban, `tiket` sesi, dan waktu mulai (`dataku_ujian_draft_v1`). Saat refresh, soal dan pilihan jawaban dipulihkan tanpa mengulang dari awal. Bila server tidak terjangkau, ujian tetap terbuka dari draf (mode offline) dan otomatis disegarkan saat koneksi kembali. Bila tiket kedaluwarsa saat mengirim, tiket baru diminta otomatis tanpa menghapus jawaban.
- `/inputnilai/` — menyimpan isian nilai per mata kuliah beserta pilihan dosen & MK (`dataku_inputnilai_draft_v1`); dapat kembali ke MK lain tanpa kehilangan isian. Refresh data portal di latar belakang tidak lagi menimpa layar input yang sedang aktif.
- `/insya/` — draf teks, identitas, dan metrik ketikan + info tugas terakhir untuk lanjut-offline (`dataku_insya_info_v1`).
- `/spmb/`, `/sertifikat/`, `/pengumuman/`, `/hasillomba/`, `/uts-uas/` — menyimpan cache data yang sudah dimuat serta isian pencarian/filter/pilihan sehingga refresh atau internet putus tetap menampilkan data terakhir.

## Cache global (1 tahun) & tombol refresh semua perangkat

- Semua halaman data (`/ikhtibar/`, `/uts-uas/`, `/pengumuman/`, `/sertifikat/`, `/spmb/`, `/inputnilai/`, `/hasillomba/`, `/insya/`) menyimpan cache data di `localStorage` selama **1 tahun** dan menampilkannya instan saat halaman dibuka — tidak ada loading spinner berulang setiap buka.
- Sinkronisasi memakai **versi cache global** dari Apps Script (`cek_versi`): versi disimpan bersama cache di perangkat; halaman hanya mengecek versi ringan di latar belakang (saat buka, tab aktif kembali, dan berkala tiap 60 detik). Data lengkap hanya diambil ulang bila versi berubah.
- **Perubahan Spreadsheet terdeteksi otomatis** (timestamp file Spreadsheet di `gas/portal/Code.gs` & `gas/soal/Code.gs`): saat ada data baru/diedit di Spreadsheet, versi global berubah dan semua perangkat yang membuka halaman otomatis memuat data terbaru. `adminUpdate` juga mereset versi & cache.
- **Tombol refresh** ada di kiri tombol ☰ (hamburger) di navbar — bentuk & warnanya sama dengan tombol menu (42×42, sudut 12px). Tombol ini memanggil `forceRefresh=true` di server: memperbarui versi global + membersihkan cache server, sehingga perangkat lain ikut memuat data baru saat cek versi berikutnya. Toast singkat muncul di bawah layar.
- `/hasillomba/` memakai `cek_versi` + `forceRefresh=true` dari backendnya sendiri (`gas/lomba/Code.gs`): cache 1 tahun, versi global berubah otomatis saat Spreadsheet lomba diedit, dan tombol refresh berlaku untuk semua perangkat. Halaman tetap mengecek data terbaru diam-diam saat dibuka/tab aktif (maks. tiap 5 menit).
- `/insya/` memakai cache info berversi + `cek_versi` dari `gas/insya/Code.gs`; tombol refresh mengirim `forceRefresh=true` (versi global diperbarui + cache server dibersihkan). Draf tulisan tetap aman dan tidak ikut terhapus.

## Aplikasi Esai (`/esai/`)

- Halaman: `/esai/` — mirip `/insya/` tetapi untuk soal esai: identitas NIM (opsional), Nama, Semester, kotak **Soal Esai** yang dilindungi, dan kotak jawaban Arab (RTL).
- **Tanpa minimal jumlah kata**, tetapi jumlah kata yang sudah ditulis selalu ditampilkan (`Jumlah kata: N`).
- **Anti copy-paste & proteksi**: teks soal tidak bisa diseleksi/disalin, jawaban tidak bisa di-paste/copy/cut/drag/klik kanan, shortcut salin/tempel & cetak diblokir di area pengerjaan, cetak halaman peserta dikosongkan, dan layar menampilkan penutup saat jendela/tab tidak aktif. Catatan: browser tidak dapat 100% mencegah screenshot dari sistem operasi/HP; ini perlindungan maksimal yang bisa dilakukan di sisi web.
- Draf jawaban tersimpan otomatis di `localStorage` (`dataku_esai_draft_v1`) dan info soal di-cache 1 tahun (`dataku_esai_info_v1`) dengan cek versi global.
- Panel admin 2 tab (sandi `hakim.92`): **Pengaturan Esai** (Status, Mulai, Selesai, Judul, **Teks Soal Esai** yang bisa dimasukkan/diedit, tombol Simpan Perubahan di tengah) dan **Riwayat Jawaban** (daftar, filter, detail + metrik deteksi, Cetak PDF).
- Backend: endpoint & **spreadsheet yang sama dengan Insya** (`AKfycbw5…`, `gas/insya/Code.gs`): tab `Pengaturan` dipakai bersama (pengaturan Esai memakai kunci `EsaiJudul`, `EsaiSoal`, `EsaiStatus`, `EsaiMulai`, `EsaiSelesai`), jawaban Insya di tab `Insya` (fallback nama lama `Jawaban`), jawaban Esai di tab `Esai` (fallback nama lama `Jawaban Esai`). Header & kolom dibuat/dirapikan otomatis. Aksi: `getInfoEsai`, `submitEsai`, `adminInfoEsai`, `adminUpdateEsai`, `adminDaftarEsai`, `adminDetailEsai`.

## Menu pintasan (`menu.js`)

- `menu.js` dipasang di semua halaman (`<script src="/menu.js" defer></script>`). Menu berupa tombol **garis tiga (hamburger)** di kanan dalam navbar (sejajar dengan logo; halaman tanpa navbar → pojok kanan atas layar) — berlaku di **PC maupun HP**. Daftar halaman: Hasil Lomba, Sertifikat, Pengumuman, Info SPMB, Ikhtibar, Insya', Esai, UTS/UAS, Input Nilai, Scan KTP — tanpa pintasan Beranda (logo tetap menuju `/`).
- Tombol aksi halaman di navbar (CETAK PDF, CARI SERTIFIKAT, REFRESH DATA, dll.) dikelompokkan bersama tombol ☰ di sisi kanan navbar (`.dataku-nav-right`), tidak lagi berada di sebelah logo.
- Menu drawar dari kanan tersembunyi secara default dan hanya muncul saat tombol diklik; menutup lewat tombol × di panel, klik backdrop, Esc, atau memilih tautan. Kelas `active` ditandai otomatis sesuai halaman aktif. `menu.js` membuat tombol, panel, backdrop, gaya, dan ikon Font Awesome otomatis; `.nav-links` inline lama & `.bottom-nav` disembunyikan.

## Penghitung pengunjung

- `pengunjung.js` dipasang di semua halaman (`<script src="/pengunjung.js" defer></script>`) dan menampilkan "👁 N pengunjung" di footer (halaman tanpa footer: blok kecil di akhir konten). Disembunyikan otomatis saat dicetak / disimpan PDF lewat `@media print`.
- Penghitung **mengikuti STAIIS**: sumber [Abacus](https://abacus.jasoncameron.dev) `hit/staiis/pengunjung` (dihitung setiap halaman dibuka), cache lokal `staiis_visitor_count_v1` di `localStorage` untuk tampilan instan, dan format ringkas Indonesia lewat `Intl.NumberFormat('id-ID', { notation: 'compact' })`: `1 rb`, `1,1 rb`, `1 jt`, `1 M`, `1 T`. Bila gagal memuat dan belum ada cache, tampil `— pengunjung`.
- Tidak ada server sendiri yang dibutuhkan; tidak ada kode Apps Script untuk penghitung.

## Aplikasi Ikhtibar (`/ikhtibar/`)

- Ujian pilihan ganda bahasa Arab; Spreadsheet ID `1wb5oQ81Q_353n2vXGVEpvMlJPGUCAwuRb4rBXzDipLc`.
- Identitas peserta di halaman hanya **الاسم الكامل** (dengan saran nama dari `Peserta Tes`) dan **الفصل الدراسي / المستوى** (Semester, diisi peserta). No. Pendaftaran & NIM sudah dihapus dari form dan sheet.
- Soal PG dari sheet **`Soal`** (`No.`, `Teks`, `Pertanyaan`, `Opsi A`–`D`, `Kunci Jawaban`, `Poin`); kunci tidak dikirim ke browser, penilaian di server.
- Sheet **`Admin`**: `Status` (`BUKA`/`TUTUP`), jadwal otomatis **`Mulai`** & **`Selesai`** (format `YYYY-MM-DD HH:mm`, WIB; kosongkan bila tidak dipakai — di luar rentang = ujian otomatis tertutup dengan pesan `لم يبدأ الاختبار بعد.` / `انتهى وقت الاختبار.`), dan teks hero yang mudah diubah langsung di sel `Nilai`:
  - `NamaUjian` — judul utama
  - `KeteranganAtas` — teks kecil di atas judul (bawaan `القسم الأول: اختيار من متعدد`)
  - `LabelJumlahSoal` — label badge jumlah soal (bawaan `عدد الأسئلة`)
  - `LabelNilaiMaksimal` — label badge nilai maksimal (bawaan `الدرجة الكاملة`)
  Baris yang belum ada ditambahkan otomatis ke sheet Admin; bisa juga lewat `adminUpdate` (`sandi:"hakim.92"`, field `namaUjian`, `keteranganAtas`, `labelJumlahSoal`, `labelNilaiMaksimal`, `status`, `mulai`, `selesai`). Baris `Sandi` lama tidak dipakai lagi.
- Soal baru dikirim ke browser setelah peserta memilih nama (رقم التسجيل terisi) **dan** memasukkan sandi yang benar (`action: bukaSoal` → `tiket` sesi 6 jam + daftar soal; `kirimPg` mewajibkan tiket).
- **Tanpa tahap insya'**: setelah `kirimPg` sukses langsung tampil layar sukses.
- Soal dimuat **otomatis** setelah Nama + Semester terisi — tanpa sandi (`action: bukaSoal` → `tiket` sesi 6 jam + daftar soal; `kirimPg` wajib `tiket`; GET `ambilSoal` terbuka untuk uji manual).
- Sheet **`Jawaban`** (12 kolom): `Waktu`, `Semester`, `الاسم الكامل`, `Nama Lengkap`, `Token`, `Jumlah Benar`, `Jumlah Soal`, `Nilai`, `Nilai Maksimal`, `Jawaban PG` (`1=A; 2=C; …`), `Rincian PG` (JSON per soal: `no`, `pilih`, `teksPilih`, `kunci`, `benar`, `poin`), `Durasi PG (detik)`. Semua jawaban peserta direkam, bukan hanya nilai. Nama yang sudah pernah mengirim tidak bisa mengirim lagi; header sheet lama dimigrasi otomatis berdasarkan nama kolom.
- Layar tertutup menampilkan satu baris keterangan jadwal berbahasa Arab di bawah judul (tanpa bingkai kartu), mis. `يبدأ الاختبار: الثلاثاء، 22 ديسمبر 2026، الساعة 20:00 — وينتهي: الساعة 22:00`; tanggal tidak diulang bila mulai & selesai di hari yang sama.
- Hero menampilkan badge **Batas: …… WIB** (dari `Selesai`) dan **Sisa …** yang diperbarui tiap detik (dari `selesaiISO`/`selesaiTeks` di `getInfo`, versi singkat `selesaiSingkat` dipakai di HP); di HP keempat badge ditumpuk penuh satu kolom; saat habis langsung tertutup.
- Semua instruksi dan pesan peserta berbahasa Arab; logo di kiri & footer mengikuti halaman lain.
- **Panel admin di halaman**: tautan kecil "Admin" di footer `/ikhtibar/` → masukkan sandi admin `hakim.92` → dua tab:
  - **Pengaturan Ujian**: form `Status` (BUKA/TUTUP), `Mulai`, `Selesai` (WIB), `NamaUjian`, `KeteranganAtas`, `LabelJumlahSoal`, `LabelNilaiMaksimal`, plus info status efektif. Menyimpan memakai `adminUpdate`; membaca pengaturan memakai `adminInfo`.
  - **Riwayat & Nilai**: daftar peserta yang sudah mengirim (nama, semester, waktu, durasi, nilai, jumlah benar), ringkasan total/rata-rata/tertinggi/terendah, pencarian & filter nilai, serta tombol **Lihat Jawaban** untuk detail per soal (pertanyaan, jawaban peserta, kunci, benar/salah, poin). Memakai `adminDaftar` & `adminDetail` yang hanya membaca sheet `Jawaban` (read-only, tanpa mengubah cache/versi sehingga tidak mengganggu peserta yang sedang mengerjakan).
- Sumber Apps Script: `gas/soal/Code.gs` (deployment `AKfycbwPmv…`).

## Portal UTS/UAS (`/uts-uas/`)

- **Gerbang KRS untuk Soal UAS**: tombol **Soal UAS** hanya bisa dibuka setelah mahasiswa mengisi KRS di `https://staiis.web.id/krs/`; tombol **Soal UTS tidak digating**. Gate aktif hanya pada periode UAS Ganjil (sekitar Des–Jan, toleransi ±14 hari: 17 Nov–14 Feb) dan UAS Genap (sekitar Jun–Jul, toleransi ±14 hari: 18 Mei–14 Agu). Jika belum KRS, klik Soal UAS diarahkan ke `https://staiis.web.id/krs/?dari=uts-uas&uas=ganjil|genap`; setelah KRS disimpan lewat tombol **Lanjut ke UTS/UAS**, mahasiswa dikembalikan ke `https://dataku.vercel.app/uts-uas/?krs=selesai&uas=...`, penanda KRS per periode disimpan di `localStorage` (`dataku_krs_selesai_v1`), lalu Soal UAS bisa dibuka.
- Sumber Apps Script (endpoint bersama `AKfycbzX…`, juga dipakai pengumuman/sertifikat/spmb): `gas/portal/Code.gs` — kode asli + tambahan `doPost` untuk admin.
- Panel admin di halaman: klik nama **Abdul Hakim, S.H., M.A.** di footer → sandi `hakim.92` → atur **Tanggal Buka** & **Tanggal Tutup** portal ujian (sheet `Admin Aplikasi` di spreadsheet `1850L0U9iiZoXXnVPM_-07uLc-q1rZfBnMBnXTl5E8T0`, sel A2:B2, disimpan sebagai teks tanggal Indonesia mis. `14 Januari 2027`).
- Aksi POST: `adminInfo` (baca jadwal) & `adminUpdate` (simpan; memvalidasi tanggal, tutup ≥ buka, lalu mereset `GLOBAL_CACHE_VERSION` + menghapus cache agar semua perangkat langsung memakai jadwal baru). Respons sukses berisi `data.buka/tutup` (yyyy-mm-dd) & `bukaTeks/tutupTeks`.
- `cek_versi` sekarang juga memeriksa timestamp file Spreadsheet (bound + database akademik) sehingga edit manual di Spreadsheet otomatis menaikkan versi global untuk semua perangkat; memerlukan izin Drive saat deploy ulang.
- `gas/soal/Code.gs` (ikhtibar), `gas/insya/Code.gs` (insya), dan `gas/lomba/Code.gs` (Hasil Lomba) memiliki mekanisme serupa: cache data di server 6 jam + `cek_versi`, `forceRefresh=true` untuk tombol refresh, serta deteksi timestamp Spreadsheet.
- Setelah memperbarui file `.gs` di repo, **paste ulang ke editor Apps Script masing-masing endpoint lalu Deploy → Manage deployments → Edit → Version: New version → Deploy** (URL tetap sama; izinkan akses Drive bila diminta): `gas/portal/Code.gs`, `gas/soal/Code.gs`, `gas/insya/Code.gs`, dan `gas/lomba/Code.gs`.

## Scan KTP (`/scanktp/`)

- Halaman sementara **`/cekumur/`** (`cekumur.html` dialihkan ke sana): **screenshot KTP lalu tempel (Ctrl+V / paste clipboard) di halaman** untuk menampilkan **usia saat ini** dan **usia saat 1 Juli** tanpa upload/scan dan **tanpa ajakan grup WhatsApp**. Data disimpan ke spreadsheet Scan KTP yang sama (sheet `Data KTP Memenuhi` / `Data KTP Tidak Memenuhi`) lewat aksi `scan_and_save`; halaman tidak dimasukkan ke menu dan tidak diindeks mesin pencari.
- Sumber Apps Script: `gas/scanktp/Code.gs` (deployment `AKfycbwjw…`). Spreadsheet data `1-PbY2CYRBgNWxWppqKXv4R2kBjotc_1c6MfDymn97mI`, folder Drive `1kkwUNiFIUu9tj1QeD-iYFwOToeuzp_S0`.
- Panel admin di halaman (tautan **Admin** di footer, sandi `hakim.92`):
  - `BatasUsiaAktif` — `AKTIF` / `NONAKTIF`: bila AKTIF, pemohon wajib **maksimal 22 tahun pada 1 Juli acuan** (scan 1 Agustus 2026 – 30 Juni 2027 → acuan 1 Juli 2027; scan 1 Juli – 31 Desember → acuan 1 Juli tahun berikutnya). Yang melebihi batas ditolak sebelum disimpan ke Drive/Spreadsheet.
  - `LanjutanWA` — `YA` / `TIDAK`: bila YA, setelah scan berhasil muncul tombol **Gabung Grup WhatsApp** sesuai jenis kelamin pada data KTP.
  - `LinkWALakiLaki` — URL grup WhatsApp untuk peserta **LAKI-LAKI** (`https://chat.whatsapp.com/...`).
  - `LinkWAPerempuan` — URL grup WhatsApp untuk peserta **PEREMPUAN** (`https://chat.whatsapp.com/...`).
  - Form detail hasil OCR tidak lagi ditampilkan di halaman — data langsung diproses server.
  - Server memilih link berdasarkan `jenis_kelamin` hasil OCR KTP: `LAKI-LAKI` → `LinkWALakiLaki`, `PEREMPUAN` → `LinkWAPerempuan`; bila jenis kelamin tidak terbaca, ajakan WA tidak ditampilkan.
  - Kotak hasil di halaman bertema hijau: selalu menampilkan `Usia saat ini X tahun Y bulan Z hari`; tombol **Gabung Grup WA** (logo WhatsApp) hanya muncul bila `LanjutanWA=YA` dan link untuk jenis kelamin tsb terisi (jadi saat `BatasUsiaAktif=NONAKTIF` usianya tetap tampil hijau tanpa tombol WA bila lanjutan nonaktif). Pesan penolakan usia diringkas menjadi `❌ Usia saat ini X tahun Y bulan Z hari` (tanpa titik).
- Pengaturan tersimpan di sheet **`Pengaturan`** pada spreadsheet (dibuat otomatis; bawaan: `BatasUsiaAktif=AKTIF`, `LanjutanWA=TIDAK`, `LinkWALakiLaki`/`LinkWAPerempuan` kosong). Endpoint: `GET ?action=getInfo`, `POST adminInfo` / `adminUpdate` (wajib sandi admin), `POST scan_and_save`.
- Data **selalu disimpan** (foto ke Drive + baris ke Spreadsheet), baik yang memenuhi syarat usia maupun tidak:
  - usia ≤ 22 tahun pada 1 Juli acuan → sheet **`Data KTP Memenuhi`**
  - usia > 22 tahun pada 1 Juli acuan → sheet **`Data KTP Tidak Memenuhi`** — berlaku baik saat `BatasUsiaAktif=AKTIF` maupun `NONAKTIF` (saat NONAKTIF tetap diterima di halaman, tidak ditolak; saat AKTIF respons `status: error, code: USIA` dengan `tersimpan: true`)
  - kedua sheet dibuat otomatis dengan header 19 kolom, termasuk `Usia Saat Ini`, `Status Usia` (`MEMENUHI` / `TIDAK MEMENUHI` / `TANPA SYARAT`), dan `Usia Saat 1 Juli` (usia lengkap pada 1 Juli acuan; kolom baru ditambahkan otomatis ke sheet lama dan baris lama diisi ulang dari Tanggal Lahir + Timestamp scan).

## Catatan keamanan

- Endpoint Apps Script dapat dipanggil siapa pun yang tahu URL-nya. Endpoint yang menulis data (simpan nilai, `scan_and_save`) **belum memiliki autentikasi** dan perlu ditambahkan token sebelum dipakai lebih luas.
- `/inputnilai/` dan `/scanktp/` sengaja diblokir dari mesin pencari lewat `robots.txt`, tetapi itu bukan pengamanan akses.
- Data pribadi di halaman profil (nomor telepon, alamat, NUPTK) memang ditampilkan atas permintaan pemilik situs; repo ini bersifat publik.
