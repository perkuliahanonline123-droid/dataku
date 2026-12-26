/**
 * ============================================================
 *  INSYA' — Aplikasi Menulis Insya' Bahasa Arab
 *  Google Apps Script (standalone, di-deploy sebagai Web App)
 *
 *  Spreadsheet : https://docs.google.com/spreadsheets/d/1SV_Ym53q-2gAGZyKYTDxjSOX5PKUle9QkJS-3M8yUVw/edit
 *  Sheet (spreadsheet yang sama untuk Insya & Esai):
 *    - "Pengaturan" : Judul, Status (BUKA/TUTUP), Mulai, Selesai, MinimalKata
 *                     + EsaiJudul, EsaiSoal, EsaiStatus, EsaiMulai, EsaiSelesai
 *    - "Insya"      : hasil kiriman Insya (fallback nama lama: "Jawaban")
 *    - "Esai"       : hasil kiriman Esai (fallback nama lama: "Jawaban Esai")
 *
 *  Endpoint (JSON):
 *    GET  ?action=getInfo
 *    POST {action:"submit", nama, nim, kelas, teks, meta}
 *    POST {action:"adminUpdate", token, judul?, status?, mulai?, selesai?, deadline?, minimalKata?}
 *    POST {action:"adminInfo", sandi/token}  → pengaturan untuk form admin
 *    POST {action:"adminDaftar", token}
 *    POST {action:"adminDetail", token, nim}
 *
 *  Esai (esai.html, endpoint yang sama):
 *    GET  ?action=getInfoEsai
 *    POST {action:"submitEsai", nama, nim, kelas, teks, meta}
 *    POST {action:"adminInfoEsai" | "adminUpdateEsai" | "adminDaftarEsai" | "adminDetailEsai", sandi/token, ...}
 *
 *  Catatan: deteksi AI / Google Translate di sini bersifat HEURISTIK
 *  (sinyal untuk ditinjau admin), bukan penentu otomatis.
 * ============================================================
 */

const SPREADSHEET_ID    = '1SV_Ym53q-2gAGZyKYTDxjSOX5PKUle9QkJS-3M8yUVw';
const SHEET_PENGATURAN  = 'Pengaturan';
const SHEET_JAWABAN     = 'Insya';          // utama; fallback otomatis ke "Jawaban" bila ada
const SHEET_JAWABAN_LAMA = 'Jawaban';
const SHEET_JAWABAN_ESAI = 'Esai';          // utama; fallback otomatis ke "Jawaban Esai" bila ada
const SHEET_JAWABAN_ESAI_LAMA = 'Jawaban Esai';
const TZ                = 'Asia/Jakarta';
const TOKEN_PROP        = 'ADMIN_TOKEN';
const SANDI_ADMIN       = 'hakim.92'; // dipakai panel admin di insya.html & esai.html
const MAKS_KARAKTER     = 40000;

// Pengaturan Esai disimpan di sheet "Pengaturan" yang sama dengan Insya (kunci diberi awalan Esai)
const PENGATURAN_ESAI_AWAL = [
  ['EsaiJudul',   'Esai', 'Judul halaman tugas esai'],
  ['EsaiSoal',    '',     'Teks soal esai yang ditampilkan ke peserta (bisa diedit admin)'],
  ['EsaiStatus',  'BUKA', 'BUKA atau TUTUP untuk Esai'],
  ['EsaiMulai',   '',     'Jadwal buka Esai otomatis — format YYYY-MM-DD HH:mm (WIB). Kosongkan bila tidak dipakai'],
  ['EsaiSelesai', '',     'Batas akhir / jadwal tutup Esai otomatis — format YYYY-MM-DD HH:mm (WIB). Kosongkan bila tidak dipakai'],
];

const HEADER_JAWABAN_ESAI = [
  'Waktu Kirim', 'NIM', 'Nama', 'Semester', 'Judul', 'Soal', 'Jumlah Kata',
  'Durasi Total (detik)', 'Durasi Aktif (detik)', 'Jumlah Ketukan', 'Jumlah Paste',
  'Skor Kecurigaan', 'Catatan Deteksi', 'Status Tinjau', 'Info Perangkat', 'Teks Jawaban'
];

const PENGATURAN_AWAL = [
  ['Judul',       "Menulis Insya' Bahasa Arab", 'Judul tugas yang tampil di halaman peserta'],
  ['Status',      'BUKA',                        'BUKA atau TUTUP (admin bisa menutup kapan saja)'],
  ['Mulai',       '',                            'Jadwal buka otomatis — format YYYY-MM-DD HH:mm (WIB). Kosongkan bila tidak dipakai'],
  ['Selesai',     '2026-12-20 23:59',            'Batas akhir / jadwal tutup otomatis — format YYYY-MM-DD HH:mm (WIB)'],
  ['MinimalKata', '700',                         'Jumlah kata minimal agar bisa dikirim'],
];

const HEADER_JAWABAN = [
  'Waktu Kirim', 'NIM', 'Nama', 'Semester', 'Judul Tugas', 'Jumlah Kata',
  'Durasi Total (detik)', 'Durasi Aktif (detik)', 'Jumlah Ketukan', 'Jumlah Paste',
  'Skor Kecurigaan', 'Catatan Deteksi', 'Status Tinjau', 'Info Perangkat', 'Teks Insya'
];

/* ============================ CACHE GLOBAL & VERSI ============================ */

const CACHE_SCHEMA = '2';
const CACHE_DATA_KEYS = ['CACHE_PENGATURAN_V1', 'CACHE_PENGATURAN_V2', 'CACHE_PENGATURAN_ESAI_V1'];

function versiBaru_() {
  return String(new Date().getTime()) + '_' + Math.floor(Math.random() * 10000);
}

function tsSpreadsheet_() {
  try { return String(DriveApp.getFileById(SPREADSHEET_ID).getLastUpdated().getTime() || ''); }
  catch (e) { return ''; }
}

function hapusCacheData_() {
  try { CacheService.getScriptCache().removeAll(CACHE_DATA_KEYS); } catch (e) { /* abaikan */ }
}

function tandaiSheetTerbaru_() {
  try {
    const ts = tsSpreadsheet_();
    if (ts) PropertiesService.getScriptProperties().setProperty('LAST_SHEET_TS', ts);
  } catch (e) { /* abaikan */ }
}

function resetCacheGlobal_() {
  const props = PropertiesService.getScriptProperties();
  props.setProperty('GLOBAL_CACHE_VERSION', versiBaru_());
  hapusCacheData_();
  tandaiSheetTerbaru_();
}

/** Versi cache global; otomatis berubah bila Spreadsheet diedit. forceRefresh = tombol refresh. */
function versiCacheGlobal_(forceRefresh, cekSheet) {
  const props = PropertiesService.getScriptProperties();
  let versi = props.getProperty('GLOBAL_CACHE_VERSION');
  if (!versi) {
    versi = versiBaru_();
    props.setProperty('GLOBAL_CACHE_VERSION', versi);
  }
  // Migrasi format cache: paksa semua perangkat mengambil ulang data dengan format waktu yang benar
  if (props.getProperty('CACHE_SCHEMA_VERSION') !== CACHE_SCHEMA) {
    props.setProperty('CACHE_SCHEMA_VERSION', CACHE_SCHEMA);
    versi = versiBaru_();
    props.setProperty('GLOBAL_CACHE_VERSION', versi);
    hapusCacheData_();
  }
  if (forceRefresh) {
    versi = versiBaru_();
    props.setProperty('GLOBAL_CACHE_VERSION', versi);
    tandaiSheetTerbaru_();
    hapusCacheData_();
    return versi;
  }
  if (!cekSheet) return versi;
  const ts = tsSpreadsheet_();
  if (ts) {
    const tsLama = props.getProperty('LAST_SHEET_TS') || '';
    if (!tsLama) {
      props.setProperty('LAST_SHEET_TS', ts);
    } else if (ts !== tsLama) {
      props.setProperty('LAST_SHEET_TS', ts);
      versi = versiBaru_();
      props.setProperty('GLOBAL_CACHE_VERSION', versi);
      hapusCacheData_();
    }
  }
  return versi;
}

/* ============================ ROUTING ============================ */

function doGet(e) {
  try {
    const action = (e && e.parameter && e.parameter.action) || 'getInfo';
    const forceRefresh = !!(e && e.parameter && e.parameter.forceRefresh === 'true');
    const cekSheet = (action === 'getInfo' || action === 'getInfoEsai' || action === 'cek_versi');
    const versi = versiCacheGlobal_(forceRefresh, cekSheet);
    if (action === 'cek_versi') return json_({ status: 'success', cacheVersion: versi });
    if (action === 'getInfo') {
      const info = infoPublik_();
      if (info && info.status === 'success') info.cacheVersion = versi;
      return json_(info);
    }
    if (action === 'getInfoEsai') {
      const info = infoPublikEsai_();
      if (info && info.status === 'success') info.cacheVersion = versi;
      return json_(info);
    }
    return json_({ status: 'error', message: 'Aksi tidak dikenal: ' + action });
  } catch (err) {
    return json_({ status: 'error', message: String(err) });
  }
}

function doPost(e) {
  try {
    let body = {};
    try { body = JSON.parse((e && e.postData && e.postData.contents) || '{}'); }
    catch (_) { return json_({ status: 'error', message: 'Format data tidak valid (harus JSON).' }); }

    const action = String(body.action || '');
    // Aksi baca admin tidak perlu menyentuh cache/versi agar tidak mengganggu peserta
    const aksiBacaAdmin = (
      action === 'adminInfo' || action === 'adminDaftar' || action === 'adminDetail' ||
      action === 'adminInfoEsai' || action === 'adminDaftarEsai' || action === 'adminDetailEsai'
    );
    if (!aksiBacaAdmin) versiCacheGlobal_(false, true);
    if (action === 'submit')          return json_(prosesKirim_(body));
    if (action === 'submitEsai')      return json_(prosesKirimEsai_(body));
    if (action === 'adminUpdate')     return json_(adminUpdate_(body));
    if (action === 'adminInfo')       return json_(adminInfo_(body));
    if (action === 'adminDaftar')     return json_(adminDaftar_(body));
    if (action === 'adminDetail')     return json_(adminDetail_(body));
    if (action === 'adminUpdateEsai') return json_(adminUpdateEsai_(body));
    if (action === 'adminInfoEsai')   return json_(adminInfoEsai_(body));
    if (action === 'adminDaftarEsai') return json_(adminDaftarEsai_(body));
    if (action === 'adminDetailEsai') return json_(adminDetailEsai_(body));
    return json_({ status: 'error', message: 'Aksi tidak dikenal: ' + action });
  } catch (err) {
    return json_({ status: 'error', message: String(err) });
  }
}

/* ============================ PENGATURAN ============================ */

function ss_() { return SpreadsheetApp.openById(SPREADSHEET_ID); }

/** Pastikan sheet punya cukup kolom agar getRange tidak error "columns out of bounds". */
function pastikanKolom_(sh, minimal) {
  if (!sh) return;
  const ada = sh.getMaxColumns();
  if (ada < minimal) sh.insertColumnsAfter(ada, minimal - ada);
}

/** Cari sheet utama; bila tidak ada pakai nama lama (fallback). */
function pilihSheet_(utama, lama) {
  const ss = ss_();
  return ss.getSheetByName(utama) || (lama ? ss.getSheetByName(lama) : null);
}

/** Pastikan baris header ada (menulis/menyisipkan bila belum ada) dan lebar kolom teks diatur. */
function pastikanHeader_(sh, header, lebarKolom) {
  if (!sh) return;
  pastikanKolom_(sh, Math.max(header.length, lebarKolom || 0));
  const baris1 = String(sh.getRange(1, 1).getDisplayValue()).trim();
  if (sh.getLastRow() === 0 || baris1 === '') {
    if (sh.getLastRow() > 0 && baris1 !== '') sh.insertRowBefore(1);
    sh.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  if (lebarKolom) {
    try { if (sh.getColumnWidth(lebarKolom) !== 600) sh.setColumnWidth(lebarKolom, 600); } catch (e) { /* abaikan */ }
  }
}

function pastikanStruktur_() {
  const ss = ss_();
  let shP = ss.getSheetByName(SHEET_PENGATURAN);
  if (shP) pastikanKolom_(shP, 3);
  if (!shP) {
    shP = ss.insertSheet(SHEET_PENGATURAN);
    shP.getRange(1, 1, 1, 3).setValues([['Kunci', 'Nilai', 'Keterangan']]).setFontWeight('bold');
    shP.getRange(2, 1, PENGATURAN_AWAL.length, 3).setValues(PENGATURAN_AWAL);
    shP.setColumnWidth(1, 150); shP.setColumnWidth(2, 300); shP.setColumnWidth(3, 420);
    shP.setFrozenRows(1);
  } else if (shP.getLastRow() > 1) {
    // Migrasi: "Deadline" lama → "Selesai"; pastikan baris "Mulai" ada
    const kunci = shP.getRange(2, 1, shP.getLastRow() - 1, 1).getValues().map(function (r) { return String(r[0] || '').trim(); });
    const iDeadline = kunci.indexOf('Deadline');
    const iSelesai = kunci.indexOf('Selesai');
    const iMulai = kunci.indexOf('Mulai');
    if (iDeadline >= 0 && iSelesai < 0) {
      shP.getRange(iDeadline + 2, 1).setValue('Selesai');
      shP.getRange(iDeadline + 2, 3).setValue('Batas akhir / jadwal tutup otomatis — format YYYY-MM-DD HH:mm (WIB)');
    } else if (iDeadline >= 0 && iSelesai >= 0) {
      shP.deleteRow(iDeadline + 2);
    }
    if (iMulai < 0) {
      shP.appendRow(['Mulai', '', 'Jadwal buka otomatis — format YYYY-MM-DD HH:mm (WIB). Kosongkan bila tidak dipakai']);
    }
    if (iSelesai < 0 && iDeadline < 0) {
      shP.appendRow(['Selesai', '', 'Batas akhir / jadwal tutup otomatis — format YYYY-MM-DD HH:mm (WIB)']);
    }
  }
  pastikanKolom_(shP, 3);
  pastikanPengaturanEsai_(shP);

  let shJ = pilihSheet_(SHEET_JAWABAN, SHEET_JAWABAN_LAMA);
  if (!shJ) shJ = ss.insertSheet(SHEET_JAWABAN);
  pastikanHeader_(shJ, HEADER_JAWABAN, 15);
  if (String(shJ.getRange(1, 4).getValue()).trim() === 'Kelas/Prodi') {
    shJ.getRange(1, 4).setValue('Semester');
  }
  return { shP: shP, shJ: shJ };
}

/** Normalisasi nilai jam dari sheet menjadi teks WIB "YYYY-MM-DD HH:mm" agar aman disimpan di cache JSON. */
function normalWaktuMentah_(nilai) {
  if (nilai === null || nilai === undefined || nilai === '') return '';
  if (nilai instanceof Date) {
    return isNaN(nilai.getTime()) ? '' : Utilities.formatDate(nilai, TZ, 'yyyy-MM-dd HH:mm');
  }
  const s = String(nilai).trim();
  if (s === '') return '';
  // String ISO (mis. sisa cache lama "2026-12-22T13:00:00.000Z") → konversi ke WIB
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(s)) {
    const d = new Date(s);
    if (!isNaN(d.getTime())) return Utilities.formatDate(d, TZ, 'yyyy-MM-dd HH:mm');
  }
  return s;
}

/** Pengaturan mentah (cache server 6 jam; diinvalidasi saat versi global berubah). */
function bacaPengaturanMentah_(force) {
  if (!force) {
    try {
      const cached = CacheService.getScriptCache().get('CACHE_PENGATURAN_V2');
      if (cached) return JSON.parse(cached);
    } catch (e) { /* baca ulang dari sheet */ }
  }
  const { shP } = pastikanStruktur_();
  const nilai = shP.getRange(2, 1, Math.max(shP.getLastRow() - 1, 0), 2).getValues();
  const peta = {};
  nilai.forEach(function (r) { if (r[0]) peta[String(r[0]).trim()] = r[1]; });
  const mentah = {
    judul: String(peta['Judul'] || "Menulis Insya' Bahasa Arab").trim(),
    statusSheet: String(peta['Status'] || 'BUKA').trim().toUpperCase(),
    minimalKata: Math.max(1, Number(peta['MinimalKata']) || 700),
    mulaiTeks: normalWaktuMentah_(peta['Mulai']),
    selesaiTeks: normalWaktuMentah_(peta['Selesai'] !== undefined ? peta['Selesai'] : peta['Deadline']),
  };
  try { CacheService.getScriptCache().put('CACHE_PENGATURAN_V2', JSON.stringify(mentah), 21600); } catch (e) { /* abaikan */ }
  return mentah;
}

function bacaPengaturan_(force) {
  const m = bacaPengaturanMentah_(force);
  const mulai = parseWaktu_(m.mulaiTeks);
  const selesai = parseWaktu_(m.selesaiTeks);
  const sekarang = new Date();

  let bolehKirim = true, alasan = '';
  if (m.statusSheet === 'TUTUP') {
    bolehKirim = false; alasan = 'Tugas sudah ditutup oleh admin.';
  } else if (mulai && sekarang.getTime() < mulai.getTime()) {
    bolehKirim = false; alasan = 'Waktu pengerjaan belum dimulai.';
  } else if (selesai && sekarang.getTime() > selesai.getTime()) {
    bolehKirim = false; alasan = 'Waktu pengerjaan sudah berakhir.';
  }

  return {
    judul: m.judul,
    status: m.statusSheet,
    minimalKata: m.minimalKata,
    mulai: mulai,
    selesai: selesai,
    deadline: selesai, // kompatibilitas field lama
    deadlineTeks: selesai ? formatTanggalIndo_(selesai) + ' WIB' : '',
    bolehKirim: bolehKirim,
    alasan: alasan,
  };
}

function infoPublik_(force) {
  const c = bacaPengaturan_(force);
  return {
    status: 'success',
    judul: c.judul,
    statusTugas: c.status,
    minimalKata: c.minimalKata,
    mulai: c.mulai ? c.mulai.toISOString() : '',
    mulaiTeks: c.mulai ? formatTanggalIndo_(c.mulai) + ' WIB' : '',
    selesai: c.selesai ? c.selesai.toISOString() : '',
    selesaiTeks: c.deadlineTeks,
    deadline: c.selesai ? c.selesai.toISOString() : '',
    deadlineTeks: c.deadlineTeks,
    bolehKirim: c.bolehKirim,
    alasan: c.alasan,
    waktuServer: new Date().toISOString(),
  };
}

function parseWaktu_(nilai) {
  if (!nilai) return null;
  if (nilai instanceof Date) return nilai;
  const s = String(nilai).trim().replace('T', ' ');
  const m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})[ ](\d{1,2}):(\d{2})/);
  if (!m) return null;
  const rapi = m[1] + '-' + pad2_(m[2]) + '-' + pad2_(m[3]) + ' ' + pad2_(m[4]) + ':' + m[5];
  try { return Utilities.parseDate(rapi, TZ, 'yyyy-MM-dd HH:mm'); } catch (_) { return null; }
}

function pad2_(n) { return ('0' + n).slice(-2); }

/* ============================ HITUNG KATA ARAB ============================ */

/**
 * Menghitung kata bahasa Arab:
 *  - harakat (fathah, kasrah, dhammah, sukun, tasydid, dll.) diabaikan
 *  - hanya deretan huruf Arab yang dihitung (tanda baca & angka tidak)
 */
function hitungKata_(teks) {
  if (!teks) return 0;
  const bersih = String(teks)
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')   // harakat & tanda waqaf kecil
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, ' '); // karakter tak terlihat
  const kata = bersih.match(/[\u0621-\u063A\u0641-\u064A\u0671-\u06D3]+/g);
  return kata ? kata.length : 0;
}

/* ============================ DETEKSI (HEURISTIK) ============================ */

function analisisKecurigaan_(teks, meta, jumlahKata) {
  const catatan = [];
  let skor = 0;
  const m = meta || {};

  const jumlahPaste   = Math.max(0, Number(m.jumlahPaste) || 0);
  const jumlahKetukan = Math.max(0, Number(m.jumlahKetukan) || 0);
  const durasiTotal   = Math.max(0, Number(m.durasiDetik) || 0);
  const durasiAktif   = Math.max(0, Number(m.durasiAktifDetik) || 0);
  const karakter      = String(teks).replace(/\s/g, '').length;

  // 1. Percobaan tempel (paste) — frontend memblokir, tapi tetap dilaporkan
  if (jumlahPaste > 0) {
    skor += 60;
    catatan.push('Terdeteksi percobaan tempel (paste) ' + jumlahPaste + '×');
  }

  // 2. Jumlah ketukan jauh lebih sedikit dari jumlah karakter → teks muncul tanpa diketik
  if (karakter > 0 && jumlahKetukan < karakter * 0.5) {
    skor += 40;
    catatan.push('Jumlah ketukan (' + jumlahKetukan + ') jauh lebih sedikit daripada karakter (' + karakter + ')');
  }

  // 3. Kecepatan mengetik tidak wajar (> 60 kata/menit)
  const menitAktif = durasiAktif / 60;
  if (menitAktif > 0.1 && jumlahKata / menitAktif > 60) {
    skor += 25;
    catatan.push('Kecepatan mengetik sangat tinggi: ' + Math.round(jumlahKata / menitAktif) + ' kata/menit');
  }

  // 4. Selesai terlalu cepat
  if (durasiTotal > 0 && durasiTotal < 180) {
    skor += 20;
    catatan.push('Durasi pengerjaan kurang dari 3 menit');
  }

  // 5. Karakter tak terlihat (zero-width) — sering muncul pada teks hasil salin
  const takTerlihat = (String(teks).match(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g) || []).length;
  if (takTerlihat > 0) {
    skor += 20;
    catatan.push('Terdapat ' + takTerlihat + ' karakter tak terlihat (zero-width)');
  }

  // 6. Banyak huruf Latin padahal tugas berbahasa Arab
  const latin = (String(teks).match(/[A-Za-z]/g) || []).length;
  if (karakter > 0 && latin > karakter * 0.05) {
    skor += 10;
    catatan.push('Memuat cukup banyak huruf Latin (' + latin + ' karakter)');
  }

  // 7. Keragaman kosakata sangat tinggi (indikasi teks jadi, bukan tulisan sendiri)
  const pecahan = String(teks).split(/\s+/).filter(Boolean);
  const unik = new Set(pecahan.map(function (w) { return w.replace(/[\u064B-\u065F]/g, ''); })).size;
  if (jumlahKata >= 300 && unik / jumlahKata > 0.75) {
    skor += 10;
    catatan.push('Keragaman kosakata sangat tinggi (' + Math.round(unik / jumlahKata * 100) + '%)');
  }

  skor = Math.min(100, skor);
  const statusTinjau = skor >= 60 ? 'PERLU DITINJAU' : (skor >= 30 ? 'PERHATIKAN' : 'WAJAR');
  if (!catatan.length) catatan.push('Tidak ada sinyal mencurigakan');

  return { skor: skor, statusTinjau: statusTinjau, catatan: catatan.join('; ') };
}

/* ============================ KIRIM JAWABAN ============================ */

function prosesKirim_(body) {
  const cfg = bacaPengaturan_();
  if (!cfg.bolehKirim) {
    return { status: 'error', code: 'TUTUP', message: cfg.alasan || 'Pengiriman sedang ditutup.' };
  }

  const nama     = bersihkan_(body.nama, 120);
  const nim      = bersihkan_(body.nim, 40);          // opsional
  const semester = bersihkan_(body.semester !== undefined ? body.semester : body.kelas, 60);
  const teks     = normalTeks_(body.teks);

  if (nama === '')     return { status: 'error', code: 'VALIDASI', message: 'Nama wajib diisi.' };
  if (semester === '') return { status: 'error', code: 'VALIDASI', message: 'Semester wajib diisi.' };
  if (teks.length > MAKS_KARAKTER) return { status: 'error', code: 'VALIDASI', message: 'Teks terlalu panjang.' };

  const jumlahKata = hitungKata_(teks);
  if (jumlahKata < cfg.minimalKata) {
    const kurang = cfg.minimalKata - jumlahKata;
    return { status: 'error', code: 'KURANG_KATA', jumlahKata: jumlahKata,
             message: 'Insya belum memenuhi batas minimal. Kurang ' + kurang + ' kata lagi (' + jumlahKata + '/' + cfg.minimalKata + ').' };
  }

  const { shJ } = pastikanStruktur_();
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    // Satu NIM satu kiriman bila NIM diisi (NIM kosong tidak dicek ganda)
    if (nim !== '' && shJ.getLastRow() > 1) {
      const daftarNim = shJ.getRange(2, 2, shJ.getLastRow() - 1, 1).getValues();
      for (let i = 0; i < daftarNim.length; i++) {
        if (String(daftarNim[i][0]).trim().toLowerCase() === nim.toLowerCase()) {
          return { status: 'error', code: 'SUDAH_ADA',
                   message: 'NIM ' + nim + ' sudah pernah mengirim jawaban. Hubungi admin bila perlu mengirim ulang.' };
        }
      }
    }

    const analisis = analisisKecurigaan_(teks, body.meta, jumlahKata);
    const baris = [
      Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss') + ' WIB',
      nim || '-', nama, semester, cfg.judul, jumlahKata,
      Math.round(Number(body.meta && body.meta.durasiDetik) || 0),
      Math.round(Number(body.meta && body.meta.durasiAktifDetik) || 0),
      Math.max(0, Math.round(Number(body.meta && body.meta.jumlahKetukan) || 0)),
      Math.max(0, Math.round(Number(body.meta && body.meta.jumlahPaste) || 0)),
      analisis.skor, analisis.catatan, analisis.statusTinjau,
      bersihkan_(body.meta && body.meta.perangkat, 200) || '-',
      teks,
    ];
    shJ.appendRow(baris);
    tandaiSheetTerbaru_();

    return { status: 'success', message: 'Insya berhasil dikirim.', jumlahKata: jumlahKata, skor: analisis.skor };
  } finally {
    lock.releaseLock();
  }
}

/* ============================ ADMIN ============================ */

/** Jalankan sekali dari editor untuk membuat token admin. Lihat Log hasilnya. */
function siapkanAdmin() {
  const props = PropertiesService.getScriptProperties();
  let token = props.getProperty(TOKEN_PROP);
  if (!token) {
    token = Utilities.getUuid().replace(/-/g, '').slice(0, 10).toUpperCase();
    props.setProperty(TOKEN_PROP, token);
  }
  Logger.log('Token admin INSYA: ' + token);
  return token;
}

function aksesAdminValid_(body) {
  const b = body || {};
  if (String(b.sandi || '') === SANDI_ADMIN) return true;
  const asli = PropertiesService.getScriptProperties().getProperty(TOKEN_PROP) || '';
  return asli !== '' && String(b.token || '') === asli;
}

function adminUpdate_(body) {
  if (!aksesAdminValid_(body)) return { status: 'error', code: 'AKSES', message: 'Sandi admin salah.' };
  const { shP } = pastikanStruktur_();
  const data = shP.getRange(2, 1, Math.max(shP.getLastRow() - 1, 0), 2).getValues();

  function set(kunci, nilai) {
    for (let i = 0; i < data.length; i++) {
      if (String(data[i][0]).trim() === kunci) {
        shP.getRange(i + 2, 2).setValue(nilai);
        return true;
      }
    }
    shP.appendRow([kunci, nilai, '']);
    return true;
  }

  if (body.judul !== undefined)       set('Judul', String(body.judul).trim());
  if (body.status !== undefined)      set('Status', String(body.status).trim().toUpperCase() === 'TUTUP' ? 'TUTUP' : 'BUKA');
  if (body.minimalKata !== undefined) set('MinimalKata', Math.max(1, Number(body.minimalKata) || 700));
  if (body.mulai !== undefined) {
    const teksWaktu = String(body.mulai).trim();
    if (teksWaktu === '') { set('Mulai', ''); }
    else {
      const dt = parseWaktu_(teksWaktu);
      if (!dt) return { status: 'error', code: 'VALIDASI', message: 'Format mulai harus YYYY-MM-DD HH:mm (WIB).' };
      set('Mulai', Utilities.formatDate(dt, TZ, 'yyyy-MM-dd HH:mm'));
    }
  }
  const selesaiInput = body.selesai !== undefined ? body.selesai : body.deadline;
  if (selesaiInput !== undefined) {
    const teksWaktu = String(selesaiInput).trim();
    if (teksWaktu === '') { set('Selesai', ''); }
    else {
      const dt = parseWaktu_(teksWaktu);
      if (!dt) return { status: 'error', code: 'VALIDASI', message: 'Format selesai harus YYYY-MM-DD HH:mm (WIB).' };
      set('Selesai', Utilities.formatDate(dt, TZ, 'yyyy-MM-dd HH:mm'));
    }
  }
  resetCacheGlobal_(); // Perbarui versi global agar SEMUA perangkat memakai pengaturan terbaru
  return infoPublik_(true);
}

/** Trigger (bila dipasang) untuk menginvalidasi cache saat Spreadsheet diedit manual. */
function onEdit(e) { resetCacheGlobal_(); }
function onChange(e) { resetCacheGlobal_(); }

/** Ambil pengaturan untuk form panel admin (read-only, wajib sandi admin). */
function adminInfo_(body) {
  if (!aksesAdminValid_(body)) return { status: 'error', code: 'AKSES', message: 'Sandi admin salah.' };
  const mentah = bacaPengaturanMentah_(true);
  const info = infoPublik_(true);
  const keInput = function (teks) {
    const d = parseWaktu_(teks);
    return d ? Utilities.formatDate(d, TZ, 'yyyy-MM-dd HH:mm') : '';
  };
  return {
    status: 'success',
    data: {
      statusManual: mentah.statusSheet === 'TUTUP' ? 'TUTUP' : 'BUKA',
      judul: mentah.judul || '',
      minimalKata: mentah.minimalKata || 700,
      mulai: keInput(mentah.mulaiTeks),
      selesai: keInput(mentah.selesaiTeks)
    },
    efektif: {
      bolehKirim: info.bolehKirim,
      alasan: info.alasan,
      statusTugas: info.statusTugas,
      mulaiTeks: info.mulaiTeks || '',
      selesaiTeks: info.selesaiTeks || ''
    }
  };
}

function adminDaftar_(body) {
  if (!aksesAdminValid_(body)) return { status: 'error', code: 'AKSES', message: 'Sandi admin salah.' };
  const { shJ } = pastikanStruktur_();
  if (shJ.getLastRow() <= 1) return { status: 'success', data: [] };
  const nilai = shJ.getRange(2, 1, shJ.getLastRow() - 1, 14).getValues();
  const data = nilai.map(function (r, i) {
    return {
      baris: i + 2,
      waktu: formatWaktu_(r[0]), nim: r[1], nama: r[2], semester: r[3], kelas: r[3], judul: r[4],
      jumlahKata: r[5], durasiDetik: r[6], durasiAktifDetik: r[7], jumlahKetukan: r[8],
      jumlahPaste: r[9], skor: r[10], catatan: r[11], statusTinjau: r[12], perangkat: r[13],
    };
  });
  return { status: 'success', data: data };
}

function adminDetail_(body) {
  if (!aksesAdminValid_(body)) return { status: 'error', code: 'AKSES', message: 'Sandi admin salah.' };
  const { shJ } = pastikanStruktur_();
  const terakhir = shJ.getLastRow();
  if (terakhir <= 1) return { status: 'error', message: 'Belum ada jawaban.' };

  let baris = Number(body && body.baris);
  if (!(baris >= 2 && baris <= terakhir)) {
    baris = 0;
    const cari = String((body && body.nim) || '').trim().toLowerCase();
    const nilai = shJ.getRange(2, 2, terakhir - 1, 1).getValues();
    for (let i = 0; i < nilai.length; i++) {
      if (cari !== '' && String(nilai[i][0]).trim().toLowerCase() === cari) { baris = i + 2; break; }
    }
    if (!baris) return { status: 'error', message: 'Data tidak ditemukan.' };
  }

  const r = shJ.getRange(baris, 1, 1, 15).getValues()[0];
  return { status: 'success', data: {
    baris: baris,
    waktu: formatWaktu_(r[0]), nim: r[1], nama: r[2], semester: r[3], kelas: r[3], judul: r[4],
    jumlahKata: r[5], durasiDetik: r[6], durasiAktifDetik: r[7], jumlahKetukan: r[8],
    jumlahPaste: r[9], skor: r[10], catatan: r[11], statusTinjau: r[12],
    perangkat: r[13], teks: r[14],
  } };
}

/* ============================ ESAI (esai.html) ============================ */

function pastikanPengaturanEsai_(shP) {
  const last = shP.getLastRow();
  const ada = {};
  if (last > 1) {
    shP.getRange(2, 1, last - 1, 1).getValues().forEach(function (r) {
      if (r[0]) ada[String(r[0]).trim()] = true;
    });
  }
  PENGATURAN_ESAI_AWAL.forEach(function (row) {
    if (!ada[row[0]]) shP.appendRow(row);
  });
}

function pastikanStrukturEsai_() {
  const base = pastikanStruktur_();
  const shP = base.shP;
  pastikanPengaturanEsai_(shP);
  const ss = ss_();
  let shJ = pilihSheet_(SHEET_JAWABAN_ESAI, SHEET_JAWABAN_ESAI_LAMA);
  if (!shJ) shJ = ss.insertSheet(SHEET_JAWABAN_ESAI);
  pastikanHeader_(shJ, HEADER_JAWABAN_ESAI, 16);
  return { shP: shP, shJ: shJ };
}

function bacaPengaturanEsaiMentah_(force) {
  if (!force) {
    try {
      const cached = CacheService.getScriptCache().get('CACHE_PENGATURAN_ESAI_V1');
      if (cached) return JSON.parse(cached);
    } catch (e) { /* baca ulang dari sheet */ }
  }
  const { shP } = pastikanStrukturEsai_();
  const nilai = shP.getRange(2, 1, Math.max(shP.getLastRow() - 1, 0), 2).getValues();
  const peta = {};
  nilai.forEach(function (r) { if (r[0]) peta[String(r[0]).trim()] = r[1]; });
  const mentah = {
    judul: String(peta['EsaiJudul'] || 'Esai').trim() || 'Esai',
    soal: String(peta['EsaiSoal'] === undefined || peta['EsaiSoal'] === null ? '' : peta['EsaiSoal']).trim(),
    statusSheet: String(peta['EsaiStatus'] || 'BUKA').trim().toUpperCase(),
    mulaiTeks: normalWaktuMentah_(peta['EsaiMulai']),
    selesaiTeks: normalWaktuMentah_(peta['EsaiSelesai'])
  };
  try { CacheService.getScriptCache().put('CACHE_PENGATURAN_ESAI_V1', JSON.stringify(mentah), 21600); } catch (e) { /* abaikan */ }
  return mentah;
}

function bacaPengaturanEsai_(force) {
  const m = bacaPengaturanEsaiMentah_(force);
  const mulai = parseWaktu_(m.mulaiTeks);
  const selesai = parseWaktu_(m.selesaiTeks);
  const sekarang = new Date();
  let bolehKirim = true, alasan = '';
  if (m.statusSheet === 'TUTUP') {
    bolehKirim = false; alasan = 'Tugas sudah ditutup oleh admin.';
  } else if (!m.soal) {
    bolehKirim = false; alasan = 'Soal belum tersedia.';
  } else if (mulai && sekarang.getTime() < mulai.getTime()) {
    bolehKirim = false; alasan = 'Waktu pengerjaan belum dimulai.';
  } else if (selesai && sekarang.getTime() > selesai.getTime()) {
    bolehKirim = false; alasan = 'Waktu pengerjaan sudah berakhir.';
  }
  return {
    judul: m.judul,
    soal: m.soal,
    status: m.statusSheet,
    mulai: mulai,
    selesai: selesai,
    deadline: selesai,
    deadlineTeks: selesai ? formatTanggalIndo_(selesai) + ' WIB' : '',
    bolehKirim: bolehKirim,
    alasan: alasan
  };
}

function infoPublikEsai_(force) {
  const c = bacaPengaturanEsai_(force);
  return {
    status: 'success',
    judul: c.judul,
    soal: c.soal,
    statusTugas: c.status,
    mulai: c.mulai ? c.mulai.toISOString() : '',
    mulaiTeks: c.mulai ? formatTanggalIndo_(c.mulai) + ' WIB' : '',
    selesai: c.selesai ? c.selesai.toISOString() : '',
    selesaiTeks: c.deadlineTeks,
    deadline: c.selesai ? c.selesai.toISOString() : '',
    deadlineTeks: c.deadlineTeks,
    bolehKirim: c.bolehKirim,
    alasan: c.alasan,
    waktuServer: new Date().toISOString()
  };
}

function prosesKirimEsai_(body) {
  const cfg = bacaPengaturanEsai_();
  if (!cfg.bolehKirim) return { status: 'error', code: 'TUTUP', message: cfg.alasan || 'Pengiriman sedang ditutup.' };

  const nama = bersihkan_(body.nama, 120);
  const nim = bersihkan_(body.nim, 40);
  const semester = bersihkan_(body.semester !== undefined ? body.semester : body.kelas, 60);
  const teks = normalTeks_(body.teks);

  if (nama === '') return { status: 'error', code: 'VALIDASI', message: 'Nama wajib diisi.' };
  if (semester === '') return { status: 'error', code: 'VALIDASI', message: 'Semester wajib diisi.' };
  if (teks === '') return { status: 'error', code: 'VALIDASI', message: 'Jawaban esai wajib diisi.' };
  if (teks.length > MAKS_KARAKTER) return { status: 'error', code: 'VALIDASI', message: 'Teks terlalu panjang.' };

  const jumlahKata = hitungKata_(teks);
  const { shJ } = pastikanStrukturEsai_();
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    if (nim !== '' && shJ.getLastRow() > 1) {
      const daftarNim = shJ.getRange(2, 2, shJ.getLastRow() - 1, 1).getValues();
      for (let i = 0; i < daftarNim.length; i++) {
        if (String(daftarNim[i][0]).trim().toLowerCase() === nim.toLowerCase()) {
          return { status: 'error', code: 'SUDAH_ADA',
            message: 'NIM ' + nim + ' sudah pernah mengirim jawaban. Hubungi admin bila perlu mengirim ulang.' };
        }
      }
    }
    const analisis = analisisKecurigaan_(teks, body.meta, jumlahKata);
    const baris = [
      Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss') + ' WIB',
      nim || '-', nama, semester, cfg.judul, cfg.soal, jumlahKata,
      Math.round(Number(body.meta && body.meta.durasiDetik) || 0),
      Math.round(Number(body.meta && body.meta.durasiAktifDetik) || 0),
      Math.max(0, Math.round(Number(body.meta && body.meta.jumlahKetukan) || 0)),
      Math.max(0, Math.round(Number(body.meta && body.meta.jumlahPaste) || 0)),
      analisis.skor, analisis.catatan, analisis.statusTinjau,
      bersihkan_(body.meta && body.meta.perangkat, 200) || '-',
      teks
    ];
    shJ.appendRow(baris);
    tandaiSheetTerbaru_();
    return { status: 'success', message: 'Esai berhasil dikirim.', jumlahKata: jumlahKata, skor: analisis.skor };
  } finally {
    lock.releaseLock();
  }
}

function adminInfoEsai_(body) {
  if (!aksesAdminValid_(body)) return { status: 'error', code: 'AKSES', message: 'Sandi admin salah.' };
  const mentah = bacaPengaturanEsaiMentah_(true);
  const info = infoPublikEsai_(true);
  const keInput = function (teks) {
    const d = parseWaktu_(teks);
    return d ? Utilities.formatDate(d, TZ, 'yyyy-MM-dd HH:mm') : '';
  };
  return {
    status: 'success',
    data: {
      statusManual: mentah.statusSheet === 'TUTUP' ? 'TUTUP' : 'BUKA',
      judul: mentah.judul || 'Esai',
      soal: mentah.soal || '',
      mulai: keInput(mentah.mulaiTeks),
      selesai: keInput(mentah.selesaiTeks)
    },
    efektif: {
      bolehKirim: info.bolehKirim,
      alasan: info.alasan,
      statusTugas: info.statusTugas,
      mulaiTeks: info.mulaiTeks || '',
      selesaiTeks: info.selesaiTeks || ''
    }
  };
}

function adminUpdateEsai_(body) {
  if (!aksesAdminValid_(body)) return { status: 'error', code: 'AKSES', message: 'Sandi admin salah.' };
  const { shP } = pastikanStrukturEsai_();
  const data = shP.getRange(2, 1, Math.max(shP.getLastRow() - 1, 0), 2).getValues();
  function set(kunci, nilai) {
    for (let i = 0; i < data.length; i++) {
      if (String(data[i][0]).trim() === kunci) { shP.getRange(i + 2, 2).setValue(nilai); return true; }
    }
    shP.appendRow([kunci, nilai, '']);
    return true;
  }
  if (body.judul !== undefined) set('EsaiJudul', String(body.judul).trim() || 'Esai');
  if (body.soal !== undefined) set('EsaiSoal', normalTeks_(body.soal).slice(0, 20000));
  if (body.status !== undefined) set('EsaiStatus', String(body.status).trim().toUpperCase() === 'TUTUP' ? 'TUTUP' : 'BUKA');
  if (body.mulai !== undefined) {
    const teksWaktu = String(body.mulai).trim();
    if (teksWaktu === '') set('EsaiMulai', '');
    else {
      const dt = parseWaktu_(teksWaktu);
      if (!dt) return { status: 'error', code: 'VALIDASI', message: 'Format mulai harus YYYY-MM-DD HH:mm (WIB).' };
      set('EsaiMulai', Utilities.formatDate(dt, TZ, 'yyyy-MM-dd HH:mm'));
    }
  }
  if (body.selesai !== undefined) {
    const teksWaktu = String(body.selesai).trim();
    if (teksWaktu === '') set('EsaiSelesai', '');
    else {
      const dt = parseWaktu_(teksWaktu);
      if (!dt) return { status: 'error', code: 'VALIDASI', message: 'Format selesai harus YYYY-MM-DD HH:mm (WIB).' };
      set('EsaiSelesai', Utilities.formatDate(dt, TZ, 'yyyy-MM-dd HH:mm'));
    }
  }
  resetCacheGlobal_();
  return infoPublikEsai_(true);
}

function adminDaftarEsai_(body) {
  if (!aksesAdminValid_(body)) return { status: 'error', code: 'AKSES', message: 'Sandi admin salah.' };
  const shJ = pilihSheet_(SHEET_JAWABAN_ESAI, SHEET_JAWABAN_ESAI_LAMA);
  if (!shJ || shJ.getLastRow() <= 1) return { status: 'success', data: [] };
  const nilai = shJ.getRange(2, 1, shJ.getLastRow() - 1, 15).getValues();
  const data = nilai.map(function (r, i) {
    return {
      baris: i + 2,
      waktu: formatWaktu_(r[0]),
      nim: String(r[1] || ''), nama: String(r[2] || ''), semester: String(r[3] || ''), kelas: String(r[3] || ''),
      judul: String(r[4] || ''), jumlahKata: Number(r[6]) || 0,
      durasiDetik: Number(r[7]) || 0, durasiAktifDetik: Number(r[8]) || 0,
      jumlahKetukan: Number(r[9]) || 0, jumlahPaste: Number(r[10]) || 0,
      skor: Number(r[11]) || 0, catatan: String(r[12] || ''), statusTinjau: String(r[13] || ''),
      perangkat: String(r[14] || '')
    };
  });
  return { status: 'success', data: data };
}

function adminDetailEsai_(body) {
  if (!aksesAdminValid_(body)) return { status: 'error', code: 'AKSES', message: 'Sandi admin salah.' };
  const shJ = pilihSheet_(SHEET_JAWABAN_ESAI, SHEET_JAWABAN_ESAI_LAMA);
  if (!shJ || shJ.getLastRow() <= 1) return { status: 'error', message: 'Belum ada jawaban.' };
  const terakhir = shJ.getLastRow();
  let baris = Number(body && body.baris);
  if (!(baris >= 2 && baris <= terakhir)) {
    baris = 0;
    const cari = String((body && body.nim) || '').trim().toLowerCase();
    if (cari !== '') {
      const nilai = shJ.getRange(2, 2, terakhir - 1, 1).getValues();
      for (let i = 0; i < nilai.length; i++) {
        if (String(nilai[i][0]).trim().toLowerCase() === cari) { baris = i + 2; break; }
      }
    }
    if (!baris) return { status: 'error', message: 'Data tidak ditemukan.' };
  }
  const r = shJ.getRange(baris, 1, 1, 16).getValues()[0];
  return { status: 'success', data: {
    baris: baris,
    waktu: formatWaktu_(r[0]),
    nim: String(r[1] || ''), nama: String(r[2] || ''), semester: String(r[3] || ''), kelas: String(r[3] || ''),
    judul: String(r[4] || ''), soal: String(r[5] || ''), jumlahKata: Number(r[6]) || 0,
    durasiDetik: Number(r[7]) || 0, durasiAktifDetik: Number(r[8]) || 0,
    jumlahKetukan: Number(r[9]) || 0, jumlahPaste: Number(r[10]) || 0,
    skor: Number(r[11]) || 0, catatan: String(r[12] || ''), statusTinjau: String(r[13] || ''),
    perangkat: String(r[14] || ''), teks: String(r[15] || '')
  } };
}

/* ============================ UTILITAS ============================ */

/**
 * Waktu kirim di sheet bisa berupa Date (baris lama, diubah otomatis oleh Sheets)
 * atau teks "yyyy-MM-dd HH:mm:ss WIB" (baris baru). Selalu keluarkan dalam WIB.
 */
function formatWaktu_(nilai) {
  if (nilai instanceof Date) return Utilities.formatDate(nilai, TZ, 'yyyy-MM-dd HH:mm:ss') + ' WIB';
  const teks = String(nilai === undefined || nilai === null ? '' : nilai).trim();
  if (teks === '') return '';
  return /WIB$/.test(teks) ? teks : teks + ' WIB';
}


function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function bersihkan_(nilai, maks) {
  const s = String(nilai === undefined || nilai === null ? '' : nilai)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim();
  return maks ? s.slice(0, maks) : s;
}

function normalTeks_(nilai) {
  return String(nilai === undefined || nilai === null ? '' : nilai)
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim();
}

function formatTanggalIndo_(tgl) {
  const hari  = ['Ahad', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const bulan = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
                 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const p = function (f) { return Utilities.formatDate(tgl, TZ, f); };
  return hari[Number(p('u')) % 7] + ', ' + Number(p('d')) + ' ' + bulan[Number(p('M')) - 1] + ' ' + p('yyyy') + ' pukul ' + p('HH.mm');
}
