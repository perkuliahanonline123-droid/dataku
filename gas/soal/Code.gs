/**
 * ============================================================
 *  UJIAN — Pilihan Ganda Bahasa Arab (ujian.html)
 *  Google Apps Script (standalone) → deploy sebagai Web App
 *  Deploy: Execute as = Me, Who has access = Anyone
 *
 *  Spreadsheet : 1wb5oQ81Q_353n2vXGVEpvMlJPGUCAwuRb4rBXzDipLc
 *
 *  Sheet:
 *   - "Soal"        : No. | Teks | Pertanyaan | Opsi A..D | Kunci Jawaban | Poin
 *   - "Admin"       : Kunci | Nilai | Keterangan  → Status, Mulai, Selesai (jadwal WIB), NamaUjian, teks hero
 *   - "Peserta Tes" : No. | الاسم الكامل | Nama Lengkap
 *   - "Jawaban"     : dibuat otomatis; 1 baris per peserta — merekam SEMUA jawaban
 *
 *  Endpoint:
 *    GET  ?action=getInfo
 *    GET  ?action=ambilSoal            (daftar soal; untuk uji manual)
 *    GET  ?action=cariPeserta&q=...    (mulai 1 huruf; saran nama otomatis)
 *    POST { action:"bukaSoal" }        → { tiket, soal:[...] }  (tanpa sandi)
 *    POST { action:"kirimPg", nama, semester, tiket, jawaban:{ "<no>":"A" }, meta }
 *    POST { action:"adminUpdate", sandi, status?, mulai?, selesai?, namaUjian?, keteranganAtas?, labelJumlahSoal?, labelNilaiMaksimal? }
 *    POST { action:"adminInfo", sandi }  → pengaturan Admin saat ini (untuk panel admin di halaman)
 *    POST { action:"adminDaftar", sandi } → daftar riwayat pengerjaan & nilai (read-only)
 *    POST { action:"adminDetail", sandi, baris } → detail jawaban per soal (read-only)
 *
 *  Catatan: Kunci Jawaban TIDAK pernah dikirim ke browser; penilaian di server.
 * ============================================================
 */

const SPREADSHEET_ID  = '1wb5oQ81Q_353n2vXGVEpvMlJPGUCAwuRb4rBXzDipLc';
const SHEET_SOAL      = 'Soal';
const SHEET_ADMIN     = 'Admin';
const SHEET_PESERTA   = 'Peserta Tes';
const SHEET_JAWABAN   = 'Jawaban';
const TZ              = 'Asia/Jakarta';
const SANDI_ADMIN     = 'hakim.92';
const OPSI_SAH        = ['A', 'B', 'C', 'D'];
const CACHE_SCHEMA    = '2';
const CACHE_DATA_KEYS = ['CACHE_SOAL_V1', 'CACHE_ADMIN_RAW_V1', 'CACHE_ADMIN_RAW_V2', 'PESERTA_TES_V3'];

const ADMIN_TEKS = [
  ['NamaUjian',           'اختبار اللغة العربية',          'Judul utama ujian di halaman (bahasa Arab)'],
  ['KeteranganAtas',      'القسم الأول: اختيار من متعدد', 'Teks kecil di atas judul ujian'],
  ['LabelJumlahSoal',     'عدد الأسئلة',                  'Label badge jumlah soal'],
  ['LabelNilaiMaksimal',  'الدرجة الكاملة',               'Label badge nilai maksimal'],
];

const ADMIN_JADWAL = [
  ['Mulai',   '', 'Jadwal buka otomatis — format YYYY-MM-DD HH:mm (WIB). Kosongkan bila tidak dipakai'],
  ['Selesai', '', 'Jadwal tutup otomatis — format YYYY-MM-DD HH:mm (WIB). Kosongkan bila tidak dipakai'],
];

const ADMIN_AWAL = [
  ['Status', 'BUKA', 'BUKA atau TUTUP — tutup untuk menghentikan pengerjaan soal'],
].concat(ADMIN_JADWAL, ADMIN_TEKS);

const HEADER_JAWABAN = [
  'Waktu', 'Semester', 'الاسم الكامل', 'Nama Lengkap', 'Token',
  'Jumlah Benar', 'Jumlah Soal', 'Nilai', 'Nilai Maksimal',
  'Jawaban PG', 'Rincian PG', 'Durasi PG (detik)'
];

const HEADER_PESERTA = ['No.', 'الاسم الكامل', 'Nama Lengkap'];

/* ============================ CACHE GLOBAL & VERSI ============================ */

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

/**
 * Ambil versi cache global. Bila Spreadsheet berubah (diedit langsung), versi otomatis
 * diperbarui sehingga semua perangkat memuat data terbaru. forceRefresh = tombol refresh.
 */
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
    const cekSheet = (action === 'cek_versi' || action === 'getInfo' || action === 'ambilSoal');
    const versi = versiCacheGlobal_(forceRefresh, cekSheet);
    if (action === 'cek_versi') return json_({ status: 'success', cacheVersion: versi });
    if (action === 'getInfo') {
      const info = infoPublik_();
      if (info && info.status === 'success') info.cacheVersion = versi;
      return json_(info);
    }
    if (action === 'ambilSoal') {
      const data = ambilSoalPublik_();
      if (data && data.status === 'success') data.cacheVersion = versi;
      return json_(data);
    }
    if (action === 'cariPeserta') return json_(cariPesertaPublik_((e && e.parameter && e.parameter.q) || ''));
    return json_({ status: 'error', message: 'إجراء غير معروف' });
  } catch (err) {
    const detail = (e && e.parameter && e.parameter.debug === '1') ? String(err) : undefined;
    return json_({ status: 'error', message: 'حدث خطأ في الخادم', detail: detail });
  }
}

function doPost(e) {
  let body = {};
  try {
    try { body = JSON.parse((e && e.postData && e.postData.contents) || '{}'); }
    catch (err) { return json_({ status: 'error', message: 'صيغة البيانات غير صحيحة' }); }

    const action = String(body.action || '');
    // Aksi admin riwayat hanya membaca sheet — jangan sentuh cache/versi agar tidak mengganggu peserta ujian
    const aksiBacaAdmin = (action === 'adminDaftar' || action === 'adminDetail');
    if (!aksiBacaAdmin) versiCacheGlobal_(false, true);
    if (action === 'bukaSoal')    return json_(bukaSoal_(body));
    if (action === 'kirimPg')     return json_(prosesKirimPg_(body));
    if (action === 'adminUpdate') return json_(adminUpdate_(body));
    if (action === 'adminInfo')   return json_(adminInfo_(body));
    if (action === 'adminDaftar') return json_(adminDaftarJawaban_(body));
    if (action === 'adminDetail') return json_(adminDetailJawaban_(body));
    return json_({ status: 'error', message: 'إجراء غير معروف' });
  } catch (err) {
    const detail = (body && body.debug) ? String(err) : undefined;
    return json_({ status: 'error', message: 'حدث خطأ في الخادم', detail: detail });
  }
}

/* ============================ STRUKTUR & PENGATURAN ============================ */

function ss_() { return SpreadsheetApp.openById(SPREADSHEET_ID); }

/** Pastikan sheet punya cukup kolom agar getRange / getColumnWidth tidak error "columns out of bounds". */
function pastikanKolom_(sh, minimal) {
  if (!sh) return;
  const ada = sh.getMaxColumns();
  if (ada < minimal) sh.insertColumnsAfter(ada, minimal - ada);
}

function pastikanStruktur_() {
  const ss = ss_();

  let shS = ss.getSheetByName(SHEET_SOAL);
  if (!shS) {
    shS = ss.insertSheet(SHEET_SOAL);
    shS.getRange(1, 1, 1, 9).setValues([['No.', 'Teks', 'Pertanyaan', 'Opsi A', 'Opsi B', 'Opsi C', 'Opsi D', 'Kunci Jawaban', 'Poin']]).setFontWeight('bold');
    shS.setFrozenRows(1);
  } else {
    pastikanKolom_(shS, 9);
  }

  let shA = ss.getSheetByName(SHEET_ADMIN);
  if (!shA) {
    shA = ss.insertSheet(SHEET_ADMIN);
    shA.getRange(1, 1, 1, 3).setValues([['Kunci', 'Nilai', 'Keterangan']]).setFontWeight('bold');
    shA.getRange(2, 1, ADMIN_AWAL.length, 3).setValues(ADMIN_AWAL);
    shA.setColumnWidth(1, 150); shA.setColumnWidth(2, 360); shA.setColumnWidth(3, 420);
    shA.setFrozenRows(1);
  } else {
    pastikanKolom_(shA, 3);
    if (shA.getLastRow() > 1) {
      // Bersihkan baris lama yang sudah tidak dipakai (insya & sandi sudah dihapus)
      const usang = ['JudulInsya', 'Sandi'];
      const kunci = shA.getRange(2, 1, shA.getLastRow() - 1, 1).getValues();
      for (let i = kunci.length - 1; i >= 0; i--) {
        if (usang.indexOf(String(kunci[i][0]).trim()) >= 0) shA.deleteRow(i + 2);
      }
    }
  }

  let shP = ss.getSheetByName(SHEET_PESERTA);
  if (!shP) {
    shP = ss.insertSheet(SHEET_PESERTA);
    shP.getRange(1, 1, 1, 3).setValues([HEADER_PESERTA]).setFontWeight('bold');
    shP.setColumnWidth(1, 60); shP.setColumnWidth(2, 300); shP.setColumnWidth(3, 300);
    shP.setFrozenRows(1);
  } else {
    pastikanKolom_(shP, 3);
    const kolomP = Math.max(shP.getLastColumn(), 3);
    const barisHeader = shP.getRange(1, 1, 1, kolomP).getDisplayValues()[0].map(function (x) { return String(x).trim(); });
    const headerUtamaSama = barisHeader[0] === 'No.' && barisHeader[1] === 'الاسم الكامل' && barisHeader[2] === 'Nama Lengkap';
    const adaKolomEkstra = kolomP > 3 && barisHeader.slice(3).some(function (h) { return h !== ''; });
    let perluRapikan = !headerUtamaSama || adaKolomEkstra;
    // Cek juga isi data: kolom الاسم الكامل harus berbahasa Arab, kolom Nama Lengkap berbahasa Latin
    if (!perluRapikan && shP.getLastRow() > 1) {
      const cek = shP.getRange(2, 1, Math.min(shP.getLastRow() - 1, 100), 3).getDisplayValues();
      for (let i = 0; i < cek.length; i++) {
        const b = String(cek[i][1] || '').trim();
        const c = String(cek[i][2] || '').trim();
        if (b === '' && /[\u0600-\u06FF]/.test(c)) { perluRapikan = true; break; }          // nama Arab nyasar di kolom Latin
        if (/[A-Za-z]/.test(b) && !/[\u0600-\u06FF]/.test(b)) { perluRapikan = true; break; } // kolom Arab berisi huruf Latin
      }
    }
    if (perluRapikan) normalisasiPeserta_(shP);
  }

  let shJ = ss.getSheetByName(SHEET_JAWABAN);
  if (!shJ) {
    shJ = ss.insertSheet(SHEET_JAWABAN);
    shJ.getRange(1, 1, 1, HEADER_JAWABAN.length).setValues([HEADER_JAWABAN]).setFontWeight('bold');
    shJ.setFrozenRows(1);
    shJ.setColumnWidth(13, 600);
  } else {
    pastikanKolom_(shJ, 13);
    // Migrasi otomatis: kalau header beda dengan layout terbaru, petakan berdasarkan nama kolom
    const kolomLama = Math.max(shJ.getLastColumn(), HEADER_JAWABAN.length);
    const headerLama = shJ.getRange(1, 1, 1, kolomLama).getDisplayValues()[0].map(function (x) { return String(x).trim(); });
    const sudahBaru = HEADER_JAWABAN.every(function (h, i) { return headerLama[i] === h; });
    if (!sudahBaru) {
      const petaKolom = {};
      headerLama.forEach(function (h, i) { if (h !== '') petaKolom[h] = i; });
      if (petaKolom['No. Pendaftaran'] === undefined && petaKolom['NIM'] !== undefined) petaKolom['No. Pendaftaran'] = petaKolom['NIM'];
      if (petaKolom['الاسم الكامل'] === undefined && petaKolom['Nama'] !== undefined) petaKolom['الاسم الكامل'] = petaKolom['Nama'];
      const terakhir = shJ.getLastRow();
      const lama = terakhir > 1 ? shJ.getRange(2, 1, terakhir - 1, kolomLama).getDisplayValues() : [];
      const baru = lama.map(function (r) {
        return HEADER_JAWABAN.map(function (h) {
          const idx = petaKolom[h];
          if (idx === undefined) return '';
          return r[idx];
        });
      });
      shJ.clear();
      shJ.getRange(1, 1, 1, HEADER_JAWABAN.length).setValues([HEADER_JAWABAN]).setFontWeight('bold');
      if (baru.length) shJ.getRange(2, 1, baru.length, HEADER_JAWABAN.length).setValues(baru);
      shJ.setFrozenRows(1);
      shJ.setColumnWidth(13, 600);
    } else {
      if (shJ.getFrozenRows() !== 1) shJ.setFrozenRows(1);
      if (shJ.getColumnWidth(13) !== 600) shJ.setColumnWidth(13, 600);
    }
  }

  return { shS: shS, shA: shA, shP: shP, shJ: shJ };
}

function normalNama_(s) {
  return String(s === undefined || s === null ? '' : s)
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')   // harakat & tatweel
    .replace(/[\u0623\u0625\u0622]/g, '\u0627')    // أ إ آ → ا
    .replace(/\u0649/g, '\u064A')                   // ى → ي
    .replace(/\u0629/g, '\u0647')                   // ة → ه
    .replace(/\s+/g, ' ').trim().toLowerCase();
}

/** Rapikan sheet Peserta Tes menjadi 3 kolom (No. | الاسم الكامل | Nama Lengkap) berdasarkan isi sel. */
function normalisasiPeserta_(shP) {
  const kolom = Math.max(shP.getLastColumn(), 3);
  const semua = shP.getRange(1, 1, shP.getLastRow(), kolom).getDisplayValues();
  const data = [];
  for (let i = 1; i < semua.length; i++) {
    const r = semua[i];
    if (r.every(function (c) { return String(c).trim() === ''; })) continue;
    let no = '', arab = '', latin = '';
    for (let j = 0; j < r.length; j++) {
      const sel = String(r[j] || '').trim();
      if (sel === '') continue;
      if (/[\u0600-\u06FF]/.test(sel)) { if (arab === '') arab = sel; }
      else if (/[A-Za-z]/.test(sel)) { if (latin === '') latin = sel; }
      else if (no === '' && j === 0) no = sel;
    }
    if (arab === '' && latin === '') continue;
    data.push([no !== '' ? no : String(data.length + 1), arab, latin]);
  }
  shP.clear();
  shP.getRange(1, 1, 1, 3).setValues([HEADER_PESERTA]).setFontWeight('bold');
  if (data.length) shP.getRange(2, 1, data.length, 3).setValues(data);
  shP.setFrozenRows(1);
  shP.setColumnWidth(1, 60); shP.setColumnWidth(2, 300); shP.setColumnWidth(3, 300);
}

/** Daftar peserta dari sheet "Peserta Tes": No. | الاسم الكامل | Nama Lengkap */
function bacaPeserta_() {
  const { shP } = pastikanStruktur_();
  const terakhir = shP.getLastRow();
  if (terakhir < 2) return [];
  const nilai = shP.getRange(2, 1, terakhir - 1, 3).getDisplayValues();
  const daftar = [];
  nilai.forEach(function (r) {
    const arab = String(r[1] || '').replace(/\s+/g, ' ').trim();
    const latin = String(r[2] || '').replace(/\s+/g, ' ').trim();
    if (arab === '' && latin === '') return;
    daftar.push({ arab: arab, latin: latin });
  });
  return daftar;
}

/**
 * Daftar peserta dengan cache (5 menit) supaya pencarian saran berikutnya cepat.
 * Validasi saat kirim (kirimPg) tetap membaca sheet langsung (bacaPeserta_), bukan cache.
 */
function bacaPesertaCache_() {
  const cache = CacheService.getScriptCache();
  const kunci = 'PESERTA_TES_V3';
  try {
    const ada = cache.get(kunci);
    if (ada) {
      const arr = JSON.parse(ada);
      if (Array.isArray(arr)) return arr;
    }
  } catch (e) { /* abaikan, baca ulang dari sheet */ }
  const daftar = bacaPeserta_();
  try { cache.put(kunci, JSON.stringify(daftar), 300); } catch (e) { /* abaikan */ }
  return daftar;
}

/** Saran nama: jalan mulai 1 huruf; cocok ke Nama Lengkap atau الاسم الكامل. */
function cariPesertaPublik_(q) {
  const kueri = normalNama_(q);
  if (kueri.length < 1) return { status: 'success', hasil: [] };
  const peserta = bacaPesertaCache_();
  const hasil = [];
  for (let i = 0; i < peserta.length && hasil.length < 12; i++) {
    const p = peserta[i];
    const cocokLatin = p.latin !== '' && normalNama_(p.latin).indexOf(kueri) >= 0;
    const cocokArab = p.arab !== '' && normalNama_(p.arab).indexOf(kueri) >= 0;
    if (cocokLatin || cocokArab) {
      hasil.push({ arab: p.arab, latin: p.latin });
    }
  }
  return { status: 'success', hasil: hasil };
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

/** Pengaturan Admin mentah (di-cache 6 jam di server; diinvalidasi saat versi berubah). */
function bacaAdminMentah_(force) {
  if (!force) {
    try {
      const cached = CacheService.getScriptCache().get('CACHE_ADMIN_RAW_V2');
      if (cached) return JSON.parse(cached);
    } catch (e) { /* baca ulang dari sheet */ }
  }
  const { shA } = pastikanStruktur_();
  const peta = {};
  if (shA.getLastRow() > 1) {
    shA.getRange(2, 1, shA.getLastRow() - 1, 2).getValues().forEach(function (r) {
      if (r[0]) peta[String(r[0]).trim()] = r[1];
    });
  }
  // Tambahkan baris jadwal / teks yang belum ada (untuk sheet Admin lama)
  ADMIN_JADWAL.forEach(function (row) {
    if (peta[row[0]] === undefined) {
      shA.appendRow([row[0], row[1], row[2]]);
      peta[row[0]] = row[1];
    }
  });
  const teks = {};
  ADMIN_TEKS.forEach(function (row) {
    const kunci = row[0], bawaan = row[1];
    if (peta[kunci] === undefined) {
      shA.appendRow([kunci, bawaan, row[2]]);
      peta[kunci] = bawaan;
    }
    const nilai = String(peta[kunci] === null || peta[kunci] === undefined ? '' : peta[kunci]).trim();
    teks[kunci] = nilai !== '' ? nilai : bawaan;
  });
  const mentah = {
    statusManual: String(peta['Status'] || 'BUKA').trim().toUpperCase() === 'TUTUP' ? 'TUTUP' : 'BUKA',
    mulaiTeks: normalWaktuMentah_(peta['Mulai']),
    selesaiTeks: normalWaktuMentah_(peta['Selesai']),
    namaUjian: teks['NamaUjian'],
    keteranganAtas: teks['KeteranganAtas'],
    labelJumlahSoal: teks['LabelJumlahSoal'],
    labelNilaiMaksimal: teks['LabelNilaiMaksimal'],
  };
  try { CacheService.getScriptCache().put('CACHE_ADMIN_RAW_V2', JSON.stringify(mentah), 21600); } catch (e) { /* abaikan */ }
  return mentah;
}

/** Hitung status efektif (Status manual + jadwal Mulai/Selesai WIB) memakai waktu sekarang. */
function statusAdminEfektif_(mentah) {
  const mulai = parseWaktu_(mentah.mulaiTeks);
  const selesai = parseWaktu_(mentah.selesaiTeks);
  const sekarang = new Date();
  let status = mentah.statusManual;
  let alasan = '';
  if (status === 'TUTUP') {
    alasan = 'الاختبار مغلق حالياً.';
  } else if (mulai && sekarang.getTime() < mulai.getTime()) {
    status = 'TUTUP';
    alasan = 'لم يبدأ الاختبار بعد.';
  } else if (selesai && sekarang.getTime() > selesai.getTime()) {
    status = 'TUTUP';
    alasan = 'انتهى وقت الاختبار.';
  }
  return {
    status: status,
    buka: status === 'BUKA',
    alasan: alasan,
    mulai: mulai,
    selesai: selesai,
    mulaiTeks: mulai ? Utilities.formatDate(mulai, TZ, 'yyyy-MM-dd HH:mm') : '',
    selesaiTeks: selesai ? Utilities.formatDate(selesai, TZ, 'yyyy-MM-dd HH:mm') : '',
  };
}

function bacaAdmin_(force) {
  const mentah = bacaAdminMentah_(force);
  const eff = statusAdminEfektif_(mentah);
  return {
    status: eff.status,
    buka: eff.buka,
    alasan: eff.alasan,
    namaUjian: mentah.namaUjian,
    keteranganAtas: mentah.keteranganAtas,
    labelJumlahSoal: mentah.labelJumlahSoal,
    labelNilaiMaksimal: mentah.labelNilaiMaksimal,
    mulai: eff.mulaiTeks,
    selesai: eff.selesaiTeks,
  };
}

function bacaSoal_(force) {
  if (!force) {
    try {
      const cached = CacheService.getScriptCache().get('CACHE_SOAL_V1');
      if (cached) {
        const arr = JSON.parse(cached);
        if (Array.isArray(arr)) return arr;
      }
    } catch (e) { /* baca ulang dari sheet */ }
  }
  const { shS } = pastikanStruktur_();
  const terakhir = shS.getLastRow();
  if (terakhir < 2) return [];
  const nilai = shS.getRange(2, 1, terakhir - 1, 9).getValues();
  const daftar = [];
  nilai.forEach(function (r, i) {
    const pertanyaan = String(r[2] || '').trim();
    if (pertanyaan === '') return;
    const noMentah = r[0];
    const no = (noMentah === '' || noMentah === null || noMentah === undefined) ? String(i + 1) : String(noMentah).trim();
    const poin = Number(r[8]);
    daftar.push({
      no: no,
      teks: String(r[1] || '').trim(),
      pertanyaan: pertanyaan,
      opsi: {
        A: String(r[3] || '').trim(),
        B: String(r[4] || '').trim(),
        C: String(r[5] || '').trim(),
        D: String(r[6] || '').trim(),
      },
      poin: (isFinite(poin) && poin > 0) ? poin : 1,
      kunci: String(r[7] || '').trim().toUpperCase(),
    });
  });
  try { CacheService.getScriptCache().put('CACHE_SOAL_V1', JSON.stringify(daftar), 21600); } catch (e) { /* abaikan */ }
  return daftar;
}

function infoPublik_(force) {
  const admin = bacaAdmin_(force);
  const soal = bacaSoal_(force);
  const mulaiDate = parseWaktu_(admin.mulai);
  const selesaiDate = parseWaktu_(admin.selesai);
  return {
    status: 'success',
    namaUjian: admin.namaUjian,
    keteranganAtas: admin.keteranganAtas,
    labelJumlahSoal: admin.labelJumlahSoal,
    labelNilaiMaksimal: admin.labelNilaiMaksimal,
    statusUjian: admin.status,
    bolehMulai: admin.buka && soal.length > 0,
    jumlahSoal: soal.length,
    totalPoin: soal.reduce(function (a, s) { return a + s.poin; }, 0),
    mulai: admin.mulai,
    selesai: admin.selesai,
    mulaiISO: mulaiDate ? mulaiDate.toISOString() : '',
    selesaiISO: selesaiDate ? selesaiDate.toISOString() : '',
    mulaiTeks: mulaiDate ? formatTanggalIndo_(mulaiDate) : '',
    selesaiTeks: selesaiDate ? formatTanggalIndo_(selesaiDate) : '',
    mulaiArab: mulaiDate ? formatTanggalArab_(mulaiDate) : '',
    selesaiArab: selesaiDate ? formatTanggalArab_(selesaiDate) : '',
    selesaiSingkat: selesaiDate ? formatTanggalSingkat_(selesaiDate) : '',
    alasan: admin.status === 'TUTUP' ? (admin.alasan || 'الاختبار مغلق حالياً.') : (soal.length === 0 ? 'لا توجد أسئلة.' : ''),
    waktuServer: new Date().toISOString(),
  };
}

function ambilSoalPublik_() {
  const admin = bacaAdmin_();
  if (!admin.buka) return { status: 'error', code: 'TUTUP', message: admin.alasan || 'الاختبار مغلق حالياً.' };
  const soal = bacaSoal_();
  return {
    status: 'success',
    namaUjian: admin.namaUjian,
    jumlahSoal: soal.length,
    soal: soal.map(function (s) {
      return { no: s.no, teks: s.teks, pertanyaan: s.pertanyaan, opsi: s.opsi, poin: s.poin };
    }),
  };
}

/** Buka soal (tanpa sandi). Bila ujian BUKA → terbitkan tiket sesi 6 jam untuk kirimPg. */
function bukaSoal_(body) {
  const hasil = ambilSoalPublik_();
  if (hasil.status !== 'success') return hasil;
  const tiket = Utilities.getUuid().replace(/-/g, '').slice(0, 16).toUpperCase();
  try { CacheService.getScriptCache().put('TIKET_SOAL_' + tiket, '1', 21600); } catch (e) { /* abaikan */ }
  return { status: 'success', tiket: tiket, jumlahSoal: hasil.jumlahSoal, soal: hasil.soal };
}

function tiketValid_(tiket) {
  const t = String(tiket || '').trim().toUpperCase();
  if (t === '') return false;
  try { return CacheService.getScriptCache().get('TIKET_SOAL_' + t) === '1'; } catch (e) { return false; }
}

/* ============================ KIRIM JAWABAN PILIHAN GANDA ============================ */

function prosesKirimPg_(body) {
  const admin = bacaAdmin_(true);
  if (!admin.buka) return { status: 'error', code: 'TUTUP', message: 'الاختبار مغلق حالياً.' };

  if (!tiketValid_(body.tiket)) {
    return { status: 'error', code: 'SANDI', message: 'انتهت الجلسة، يرجى إعادة تحميل الصفحة.' };
  }

  const nama = bersihkan_(body.nama, 200).replace(/\s+/g, ' ');
  const semester = bersihkan_(body.semester !== undefined ? body.semester : body.kelas, 40).replace(/\s+/g, ' ');

  if (nama === '')     return { status: 'error', code: 'VALIDASI', message: 'الاسم الكامل مطلوب.' };
  if (semester === '') return { status: 'error', code: 'VALIDASI', message: 'الفصل الدراسي مطلوب.' };

  // Cocokkan nama (Arab atau Latin) dengan sheet "Peserta Tes" untuk mendapat bentuk kanonik
  const peserta = bacaPeserta_();
  let pesertaCocok = null;
  for (let i = 0; i < peserta.length; i++) {
    const p = peserta[i];
    if ((p.arab !== '' && normalNama_(p.arab) === normalNama_(nama)) ||
        (p.latin !== '' && normalNama_(p.latin) === normalNama_(nama))) {
      pesertaCocok = p; break;
    }
  }
  let namaArab, namaLatin;
  if (pesertaCocok) {
    namaArab = pesertaCocok.arab || nama;
    namaLatin = pesertaCocok.latin || '';
  } else if (/[\u0600-\u06FF]/.test(nama)) {
    namaArab = nama; namaLatin = '';
  } else {
    namaArab = nama; namaLatin = nama;
  }

  const soal = bacaSoal_(true);
  if (!soal.length) return { status: 'error', code: 'TUTUP', message: 'لا توجد أسئلة.' };

  const jawaban = (body.jawaban && typeof body.jawaban === 'object') ? body.jawaban : {};
  const belum = [];
  const dipilih = {};
  soal.forEach(function (s) {
    const pilih = String(jawaban[s.no] || '').trim().toUpperCase();
    if (OPSI_SAH.indexOf(pilih) < 0) belum.push(s.no);
    dipilih[s.no] = pilih;
  });
  if (belum.length) {
    return { status: 'error', code: 'BELUM_LENGKAP', belum: belum,
             message: 'يجب الإجابة على جميع الأسئلة. الأسئلة الناقصة: ' + belum.join('، ') };
  }

  const { shJ } = pastikanStruktur_();
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    // Cegah kiriman ganda: cocokkan nama (Arab / Latin) dengan baris yang sudah ada
    if (shJ.getLastRow() > 1) {
      const barisLama = shJ.getRange(2, 1, shJ.getLastRow() - 1, 4).getDisplayValues();
      for (let i = 0; i < barisLama.length; i++) {
        const ar = normalNama_(barisLama[i][2]);
        const la = normalNama_(barisLama[i][3]);
        if ((namaArab !== '' && ar === normalNama_(namaArab)) ||
            (namaLatin !== '' && la !== '' && la === normalNama_(namaLatin))) {
          return { status: 'error', code: 'SUDAH_ADA', message: 'لقد سجّلت إجاباتك في هذا الاختبار من قبل.' };
        }
      }
    }

    let benar = 0, nilai = 0, nilaiMaks = 0;
    const ringkas = [], rincian = [];
    soal.forEach(function (s) {
      const pilih = dipilih[s.no];
      const teksPilih = (pilih && s.opsi && s.opsi[pilih]) ? s.opsi[pilih] : '';
      const cocok = s.kunci !== '' && OPSI_SAH.indexOf(s.kunci) >= 0 && pilih === s.kunci;
      nilaiMaks += s.poin;
      if (cocok) { benar += 1; nilai += s.poin; }
      ringkas.push(s.no + '=' + pilih);
      rincian.push({
        no: s.no, pilih: pilih, teksPilih: teksPilih, kunci: s.kunci,
        benar: cocok, poin: cocok ? s.poin : 0
      });
    });

    const token = Utilities.getUuid().replace(/-/g, '').slice(0, 12).toUpperCase();
    const meta = (body.meta && typeof body.meta === 'object') ? body.meta : {};
    const durasiPg = Math.max(0, Math.round(Number(meta.durasiDetik) || 0));

    const baris = [
      waktuSekarang_(), semester, namaArab, namaLatin, token,
      benar, soal.length, nilai, nilaiMaks,
      ringkas.join('; '), JSON.stringify(rincian), durasiPg
    ];
    shJ.appendRow(baris);
    tandaiSheetTerbaru_();

    return {
      status: 'success', token: token,
      jumlahBenar: benar, jumlahSoal: soal.length, nilai: nilai, nilaiMaksimal: nilaiMaks,
      message: 'تم إرسال إجابات الاختبار بنجاح.'
    };
  } finally {
    lock.releaseLock();
  }
}

/* ============================ ADMIN ============================ */

/** Ambil pengaturan Admin mentah (khusus panel admin; wajib sandi admin). */
function adminInfo_(body) {
  if (String((body && body.sandi) || '') !== SANDI_ADMIN) {
    return { status: 'error', code: 'AKSES', message: 'Sandi admin salah.' };
  }
  const mentah = bacaAdminMentah_(true);
  const info = infoPublik_(true);
  return {
    status: 'success',
    data: {
      statusManual: mentah.statusManual,
      mulai: info.mulai || '',
      selesai: info.selesai || '',
      namaUjian: info.namaUjian || '',
      keteranganAtas: info.keteranganAtas || '',
      labelJumlahSoal: info.labelJumlahSoal || '',
      labelNilaiMaksimal: info.labelNilaiMaksimal || '',
    },
    efektif: {
      statusUjian: info.statusUjian,
      bolehMulai: info.bolehMulai,
      alasan: info.alasan,
      mulaiTeks: info.mulaiTeks,
      selesaiTeks: info.selesaiTeks,
      jumlahSoal: info.jumlahSoal,
      totalPoin: info.totalPoin,
    }
  };
}

function adminUpdate_(body) {
  if (String((body && body.sandi) || '') !== SANDI_ADMIN) {
    return { status: 'error', code: 'AKSES', message: 'Sandi admin salah.' };
  }
  const { shA } = pastikanStruktur_();
  const sel = Math.max(shA.getLastRow() - 1, 0);
  const data = sel > 0 ? shA.getRange(2, 1, sel, 2).getValues() : [];

  function set(kunci, nilai) {
    for (let i = 0; i < data.length; i++) {
      if (String(data[i][0]).trim() === kunci) {
        shA.getRange(i + 2, 2).setValue(nilai);
        return;
      }
    }
    shA.appendRow([kunci, nilai, '']);
  }

  if (body.status !== undefined)      set('Status', String(body.status).trim().toUpperCase() === 'TUTUP' ? 'TUTUP' : 'BUKA');
  if (body.mulai !== undefined) {
    const teksWaktu = String(body.mulai).trim();
    if (teksWaktu === '') { set('Mulai', ''); }
    else {
      const dt = parseWaktu_(teksWaktu);
      if (!dt) return { status: 'error', code: 'VALIDASI', message: 'Format Mulai harus YYYY-MM-DD HH:mm' };
      set('Mulai', Utilities.formatDate(dt, TZ, 'yyyy-MM-dd HH:mm'));
    }
  }
  if (body.selesai !== undefined) {
    const teksWaktu = String(body.selesai).trim();
    if (teksWaktu === '') { set('Selesai', ''); }
    else {
      const dt = parseWaktu_(teksWaktu);
      if (!dt) return { status: 'error', code: 'VALIDASI', message: 'Format Selesai harus YYYY-MM-DD HH:mm' };
      set('Selesai', Utilities.formatDate(dt, TZ, 'yyyy-MM-dd HH:mm'));
    }
  }
  if (body.namaUjian !== undefined)   set('NamaUjian', String(body.namaUjian).trim());
  if (body.keteranganAtas !== undefined)      set('KeteranganAtas', String(body.keteranganAtas).trim());
  if (body.labelJumlahSoal !== undefined)     set('LabelJumlahSoal', String(body.labelJumlahSoal).trim());
  if (body.labelNilaiMaksimal !== undefined)  set('LabelNilaiMaksimal', String(body.labelNilaiMaksimal).trim());
  resetCacheGlobal_(); // Perbarui versi global agar SEMUA perangkat memakai pengaturan terbaru
  return infoPublik_(true);
}

/** Trigger (bila dipasang) untuk menginvalidasi cache saat Spreadsheet diedit manual. */
function onEdit(e) { resetCacheGlobal_(); }
function onChange(e) { resetCacheGlobal_(); }

/* ============================ ADMIN: RIWAYAT PENGERJAAN (READ-ONLY) ============================ */

function formatWaktuJawaban_(nilai) {
  if (nilai instanceof Date) return isNaN(nilai.getTime()) ? '' : Utilities.formatDate(nilai, TZ, 'yyyy-MM-dd HH:mm:ss') + ' WIB';
  const teks = String(nilai === undefined || nilai === null ? '' : nilai).trim();
  if (teks === '') return '';
  return /WIB$/.test(teks) ? teks : teks + ' WIB';
}

function sheetJawabanAdmin_() {
  try { return ss_().getSheetByName(SHEET_JAWABAN); } catch (e) { return null; }
}

/** Daftar ringkas semua pengerjaan (tanpa rincian jawaban) untuk panel admin. */
function adminDaftarJawaban_(body) {
  if (String((body && body.sandi) || '') !== SANDI_ADMIN) {
    return { status: 'error', code: 'AKSES', message: 'Sandi admin salah.' };
  }
  const shJ = sheetJawabanAdmin_();
  if (!shJ) return { status: 'success', data: [] };
  const terakhir = shJ.getLastRow();
  if (terakhir <= 1) return { status: 'success', data: [] };
  const n = terakhir - 1;
  const waktuVals = shJ.getRange(2, 1, n, 1).getValues();
  const disp = shJ.getRange(2, 2, n, 8).getDisplayValues(); // kolom 2..9
  const durasiVals = shJ.getRange(2, 12, n, 1).getValues();
  const data = [];
  for (let i = 0; i < n; i++) {
    const d = disp[i];
    const namaArab = String(d[1] || '').trim();
    const namaLatin = String(d[2] || '').trim();
    if (namaArab === '' && namaLatin === '' && String(waktuVals[i][0] || '').trim() === '') continue;
    data.push({
      baris: i + 2,
      waktu: formatWaktuJawaban_(waktuVals[i][0]),
      semester: String(d[0] || '').trim(),
      namaArab: namaArab,
      namaLatin: namaLatin,
      token: String(d[3] || '').trim(),
      jumlahBenar: Number(d[4]) || 0,
      jumlahSoal: Number(d[5]) || 0,
      nilai: Number(d[6]) || 0,
      nilaiMaksimal: Number(d[7]) || 0,
      durasiDetik: Number(durasiVals[i][0]) || 0
    });
  }
  return { status: 'success', data: data };
}

/** Detail satu baris pengerjaan beserta rincian jawaban per soal. */
function adminDetailJawaban_(body) {
  if (String((body && body.sandi) || '') !== SANDI_ADMIN) {
    return { status: 'error', code: 'AKSES', message: 'Sandi admin salah.' };
  }
  const shJ = sheetJawabanAdmin_();
  if (!shJ) return { status: 'error', message: 'Belum ada jawaban.' };
  const terakhir = shJ.getLastRow();
  if (terakhir <= 1) return { status: 'error', message: 'Belum ada jawaban.' };
  const baris = Number(body && body.baris);
  if (!(baris >= 2 && baris <= terakhir)) return { status: 'error', message: 'Data tidak ditemukan.' };

  const raw = shJ.getRange(baris, 1, 1, 12).getValues()[0];
  const disp = shJ.getRange(baris, 1, 1, 12).getDisplayValues()[0];

  let rincian = [];
  try {
    const parsed = JSON.parse(String(raw[10] || ''));
    if (Array.isArray(parsed)) rincian = parsed;
  } catch (e) { rincian = []; }

  const jawabanPg = String(disp[9] || '').trim();
  if (!rincian.length && jawabanPg !== '') {
    rincian = jawabanPg.split(';').map(function (part) {
      const m = part.trim().match(/^(\d+)\s*=\s*([A-Da-d])$/);
      return m ? { no: Number(m[1]), pilih: m[2].toUpperCase(), teksPilih: '', kunci: '', benar: null, poin: 0 } : null;
    }).filter(Boolean);
  }

  // Lengkapi teks soal & kunci dari sheet Soal (baca langsung, tanpa mengubah apa pun)
  const petaSoal = {};
  try {
    const shS = ss_().getSheetByName(SHEET_SOAL);
    if (shS && shS.getLastRow() > 1) {
      const rows = shS.getRange(2, 1, shS.getLastRow() - 1, 9).getValues();
      rows.forEach(function (r, i) {
        const pertanyaan = String(r[2] || '').trim();
        if (pertanyaan === '') return;
        const no = (r[0] === '' || r[0] === null || r[0] === undefined) ? String(i + 1) : String(r[0]).trim();
        petaSoal[no] = {
          teks: String(r[1] || '').trim(),
          pertanyaan: pertanyaan,
          opsi: {
            A: String(r[3] || '').trim(), B: String(r[4] || '').trim(),
            C: String(r[5] || '').trim(), D: String(r[6] || '').trim()
          }
        };
      });
    }
  } catch (e) { /* teks soal opsional */ }

  rincian = rincian.map(function (x) {
    const no = String(x.no === undefined || x.no === null ? '' : x.no);
    const s = petaSoal[no] || null;
    const kunci = String(x.kunci || '').toUpperCase();
    return {
      no: x.no,
      pilih: String(x.pilih || '').toUpperCase(),
      teksPilih: String(x.teksPilih || (s && x.pilih ? (s.opsi[String(x.pilih).toUpperCase()] || '') : '')),
      kunci: kunci,
      teksKunci: (s && kunci && s.opsi[kunci]) ? s.opsi[kunci] : '',
      benar: x.benar,
      poin: Number(x.poin) || 0,
      pertanyaan: s ? s.pertanyaan : '',
      teks: s ? s.teks : ''
    };
  });

  return { status: 'success', data: {
    baris: baris,
    waktu: formatWaktuJawaban_(raw[0]),
    semester: String(disp[1] || '').trim(),
    namaArab: String(disp[2] || '').trim(),
    namaLatin: String(disp[3] || '').trim(),
    token: String(disp[4] || '').trim(),
    jumlahBenar: Number(disp[5]) || 0,
    jumlahSoal: Number(disp[6]) || 0,
    nilai: Number(disp[7]) || 0,
    nilaiMaksimal: Number(disp[8]) || 0,
    jawabanPg: jawabanPg,
    rincian: rincian,
    durasiDetik: Number(raw[11]) || 0
  } };
}

/* ============================ UTILITAS ============================ */

/** Baca waktu dari sel sheet (teks "YYYY-MM-DD HH:mm" atau objek Date) sebagai WIB. Null bila kosong/tidak valid. */
function parseWaktu_(nilai) {
  if (nilai === null || nilai === undefined || nilai === '') return null;
  if (nilai instanceof Date) return isNaN(nilai.getTime()) ? null : nilai;
  const s = String(nilai).trim().replace('T', ' ');
  if (s === '') return null;
  const m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})[ ](\d{1,2}):(\d{2})/);
  if (!m) return null;
  const rapi = m[1] + '-' + pad2_(m[2]) + '-' + pad2_(m[3]) + ' ' + pad2_(m[4]) + ':' + m[5];
  try { return Utilities.parseDate(rapi, TZ, 'yyyy-MM-dd HH:mm'); } catch (e) { return null; }
}

function pad2_(n) { return ('0' + n).slice(-2); }

/** Contoh hasil: "الاثنين، 21 ديسمبر 2026، الساعة 10:00" */
function formatTanggalArab_(tgl) {
  const hari = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  const bulan = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  const p = function (f) { return Utilities.formatDate(tgl, TZ, f); };
  return hari[Number(p('u')) % 7] + '، ' + Number(p('d')) + ' ' + bulan[Number(p('M')) - 1] +
    ' ' + p('yyyy') + '، الساعة ' + p('HH:mm');
}

/** Contoh hasil: "Sen, 21 Des 2026 · 22.00 WIB" (untuk layar HP) */
function formatTanggalSingkat_(tgl) {
  const hari = ['Ahd', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
  const bulan = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const p = function (f) { return Utilities.formatDate(tgl, TZ, f); };
  return hari[Number(p('u')) % 7] + ', ' + Number(p('d')) + ' ' + bulan[Number(p('M')) - 1] +
    ' ' + p('yyyy') + ' · ' + p('HH.mm') + ' WIB';
}

/** Contoh hasil: "Senin, 21 Desember 2026 pukul 23.59 WIB" */
function formatTanggalIndo_(tgl) {
  const hari = ['Ahad', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const bulan = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
                 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const p = function (f) { return Utilities.formatDate(tgl, TZ, f); };
  return hari[Number(p('u')) % 7] + ', ' + Number(p('d')) + ' ' + bulan[Number(p('M')) - 1] +
    ' ' + p('yyyy') + ' pukul ' + p('HH.mm') + ' WIB';
}

function waktuSekarang_() {
  return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss') + ' WIB';
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function bersihkan_(nilai, maks) {
  const s = String(nilai === undefined || nilai === null ? '' : nilai)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim();
  return maks ? s.slice(0, maks) : s;
}
