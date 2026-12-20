/**
 * ============================================================
 *  UJIAN — Pilihan Ganda + Insya' Bahasa Arab
 *  Google Apps Script (standalone) → deploy sebagai Web App
 *  Deploy: Execute as = Me, Who has access = Anyone
 *
 *  Spreadsheet : 1VvVmUqSQOdZWaNLdD5HEDeNrCXH1Ib3sUeBX3va8Ymc
 *
 *  Sheet:
 *   - "Soal"        : No. | Teks | Pertanyaan | Opsi A..D | Kunci Jawaban | Poin
 *   - "Admin"       : Kunci | Nilai | Keterangan  → Status (BUKA/TUTUP), NamaUjian, JudulInsya, Sandi
 *   - "Peserta Tes" : No. | No. Pendaftaran | الاسم الكامل | Nama Lengkap  (daftar peserta SPMB)
 *   - "Jawaban"     : dibuat otomatis; 1 baris per peserta (PG lalu Insya)
 *
 *  Endpoint:
 *    GET  ?action=getInfo
 *    GET  ?action=ambilSoal&sandi=...  (perlu sandi; untuk uji manual)
 *    GET  ?action=cariPeserta&q=...    (minimal 3 huruf; untuk saran nama otomatis)
 *    POST { action:"bukaSoal", sandi } → { tiket, soal:[...] }  (sandi dari sheet Admin)
 *    POST { action:"kirimPg", nama, noPendaftaran, tiket, jawaban:{ "<no>":"A" }, meta }
 *    POST { action:"kirimInsya", token, teks, meta }
 *    POST { action:"adminUpdate", sandi, status?, namaUjian?, judulInsya? }
 *
 *  Catatan: Kunci Jawaban TIDAK pernah dikirim ke browser; penilaian di server.
 * ============================================================
 */

const SPREADSHEET_ID = '1VvVmUqSQOdZWaNLdD5HEDeNrCXH1Ib3sUeBX3va8Ymc';
const SHEET_SOAL     = 'Soal';
const SHEET_ADMIN    = 'Admin';
const SHEET_PESERTA  = 'Peserta Tes';
const SHEET_JAWABAN  = 'Jawaban';
const TZ             = 'Asia/Jakarta';
const SANDI_ADMIN    = 'hakim.92';
const SANDI_SOAL_AWAL = 'spmb2026';   // sandi bawaan untuk membuka soal (ubah di sheet Admin)
const MAKS_KARAKTER  = 40000;
const OPSI_SAH       = ['A', 'B', 'C', 'D'];

const ADMIN_AWAL = [
  ['Status',     'BUKA', 'BUKA atau TUTUP — tutup untuk menghentikan pengerjaan soal'],
  ['NamaUjian',  'اختبار اللغة العربية', 'Judul ujian yang tampil di halaman (bahasa Arab)'],
  ['JudulInsya', 'الوجبات المغذية المجانية بين الأثر الاجتماعي والتحديات الاقتصادية', 'Judul/topik soal insya (bahasa Arab)'],
  ['Sandi',      'spmb2026', 'Sandi untuk membuka soal — bisa diubah kapan saja di sini'],
];

const HEADER_JAWABAN = [
  'Waktu', 'No. Pendaftaran', 'الاسم الكامل', 'Nama Lengkap', 'Token',
  'Jumlah Benar', 'Jumlah Soal', 'Nilai', 'Nilai Maksimal',
  'Jawaban PG', 'Rincian PG', 'Durasi PG (detik)',
  'Teks Insya', 'Durasi Insya (detik)', 'Durasi Aktif Insya (detik)',
  'Jumlah Ketukan', 'Jumlah Paste', 'Skor Kecurigaan', 'Catatan Deteksi',
  'Status Tinjau', 'Info Perangkat', 'Status Insya'
];

const HEADER_PESERTA = ['No.', 'No. Pendaftaran', 'الاسم الكامل', 'Nama Lengkap'];

/* ============================ ROUTING ============================ */

function doGet(e) {
  try {
    const action = (e && e.parameter && e.parameter.action) || 'getInfo';
    if (action === 'getInfo')   return json_(infoPublik_());
    if (action === 'ambilSoal') return json_(ambilSoalPublik_(String((e.parameter && e.parameter.sandi) || '')));
    if (action === 'cariPeserta') return json_(cariPesertaPublik_((e && e.parameter && e.parameter.q) || ''));
    return json_({ status: 'error', message: 'إجراء غير معروف' });
  } catch (err) {
    const detail = (e && e.parameter && e.parameter.debug === '1') ? String(err) : undefined;
    return json_({ status: 'error', message: 'حدث خطأ في الخادم', detail: detail });
  }
}

function doPost(e) {
  try {
    let body = {};
    try { body = JSON.parse((e && e.postData && e.postData.contents) || '{}'); }
    catch (_) { return json_({ status: 'error', message: 'صيغة البيانات غير صحيحة' }); }

    const action = String(body.action || '');
    if (action === 'bukaSoal')    return json_(bukaSoal_(body));
    if (action === 'kirimPg')     return json_(prosesKirimPg_(body));
    if (action === 'kirimInsya')  return json_(prosesKirimInsya_(body));
    if (action === 'adminUpdate') return json_(adminUpdate_(body));
    return json_({ status: 'error', message: 'إجراء غير معروف' });
  } catch (err) {
    const detail = (body && body.debug) ? String(err) : undefined;
    return json_({ status: 'error', message: 'حدث خطأ في الخادم', detail: detail });
  }
}

/* ============================ STRUKTUR & PENGATURAN ============================ */

function ss_() { return SpreadsheetApp.openById(SPREADSHEET_ID); }

function pastikanStruktur_() {
  const ss = ss_();

  let shS = ss.getSheetByName(SHEET_SOAL);
  if (!shS) {
    shS = ss.insertSheet(SHEET_SOAL);
    shS.getRange(1, 1, 1, 9).setValues([['No.', 'Teks', 'Pertanyaan', 'Opsi A', 'Opsi B', 'Opsi C', 'Opsi D', 'Kunci Jawaban', 'Poin']]).setFontWeight('bold');
    shS.setFrozenRows(1);
  }

  let shA = ss.getSheetByName(SHEET_ADMIN);
  if (!shA) {
    shA = ss.insertSheet(SHEET_ADMIN);
    shA.getRange(1, 1, 1, 3).setValues([['Kunci', 'Nilai', 'Keterangan']]).setFontWeight('bold');
    shA.getRange(2, 1, ADMIN_AWAL.length, 3).setValues(ADMIN_AWAL);
    shA.setColumnWidth(1, 150); shA.setColumnWidth(2, 360); shA.setColumnWidth(3, 420);
    shA.setFrozenRows(1);
  }

  let shP = ss.getSheetByName(SHEET_PESERTA);
  if (!shP) {
    shP = ss.insertSheet(SHEET_PESERTA);
    shP.getRange(1, 1, 1, 4).setValues([HEADER_PESERTA]).setFontWeight('bold');
    shP.setColumnWidth(1, 60); shP.setColumnWidth(2, 160); shP.setColumnWidth(3, 280); shP.setColumnWidth(4, 280);
    shP.setFrozenRows(1);
  } else {
    const hP = shP.getRange(1, 1, 1, 4).getDisplayValues()[0].map(function (x) { return String(x).trim(); });
    const hP2 = hP[1];
    if (hP2 === 'ID Pendaftaran') {
      // hanya ganti nama kolom
      shP.getRange(1, 1, 1, 4).setValues([HEADER_PESERTA]).setFontWeight('bold');
    } else if (hP2 !== 'No. Pendaftaran') {
      // layout lama 3 kolom (No, Nama Lengkap, ID) → susunan baru
      const terakhirP = shP.getLastRow();
      const lamaP = terakhirP > 1 ? shP.getRange(2, 1, terakhirP - 1, 3).getDisplayValues() : [];
      const baruP = lamaP.map(function (r) { return [r[0], r[2], '', r[1]]; });
      shP.clear();
      shP.getRange(1, 1, 1, 4).setValues([HEADER_PESERTA]).setFontWeight('bold');
      if (baruP.length) shP.getRange(2, 1, baruP.length, 4).setValues(baruP);
      shP.setFrozenRows(1);
      shP.setColumnWidth(1, 60); shP.setColumnWidth(2, 160); shP.setColumnWidth(3, 280); shP.setColumnWidth(4, 280);
    }
  }

  let shJ = ss.getSheetByName(SHEET_JAWABAN);
  if (!shJ) {
    shJ = ss.insertSheet(SHEET_JAWABAN);
    shJ.getRange(1, 1, 1, HEADER_JAWABAN.length).setValues([HEADER_JAWABAN]).setFontWeight('bold');
    shJ.setFrozenRows(1);
    shJ.setColumnWidth(13, 600);
  } else {
    const hB = String(shJ.getRange(1, 2).getDisplayValue()).trim();
    const hC = String(shJ.getRange(1, 3).getDisplayValue()).trim();
    const terakhir = shJ.getLastRow();
    let baru = null;
    if (hB === 'NIM') {
      // Layout awal (22 kolom: NIM, Nama, Semester, Token, ...) → layout baru
      const lama = terakhir > 1 ? shJ.getRange(2, 1, terakhir - 1, 22).getDisplayValues() : [];
      baru = lama.map(function (r) { return [r[0], r[1], r[2], '', r[4]].concat(r.slice(5)); });
    } else if (hB === 'ID Pendaftar' && hC === 'Nama Lengkap') {
      // Layout antara (21 kolom: ID Pendaftar, Nama Lengkap, Token, ...) → layout baru
      const lama = terakhir > 1 ? shJ.getRange(2, 1, terakhir - 1, 21).getDisplayValues() : [];
      baru = lama.map(function (r) { return [r[0], r[1], r[2], '', r[3]].concat(r.slice(4)); });
    }
    if (baru !== null) {
      shJ.clear();
      shJ.getRange(1, 1, 1, HEADER_JAWABAN.length).setValues([HEADER_JAWABAN]).setFontWeight('bold');
      if (baru.length) shJ.getRange(2, 1, baru.length, HEADER_JAWABAN.length).setValues(baru);
      shJ.setFrozenRows(1);
      shJ.setColumnWidth(13, 600);
    } else if (hB === 'ID Pendaftaran') {
      // hanya ganti nama kolom
      shJ.getRange(1, 1, 1, HEADER_JAWABAN.length).setValues([HEADER_JAWABAN]).setFontWeight('bold');
    }
  }

  return { shS: shS, shA: shA, shP: shP, shJ: shJ };
}

function normalNama_(s) {
  return String(s === undefined || s === null ? '' : s)
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')   // harakat & tatweel
    .replace(/[\u0623\u0625\u0622]/g, '\u0627')  // أ إ آ → ا
    .replace(/\u0649/g, '\u064A')                 // ى → ي
    .replace(/\u0629/g, '\u0647')                 // ة → ه
    .replace(/\s+/g, ' ').trim().toLowerCase();
}

/** Daftar peserta dari sheet "Peserta Tes": No. | No. Pendaftaran | الاسم الكامل | Nama Lengkap */
function bacaPeserta_() {
  const { shP } = pastikanStruktur_();
  const terakhir = shP.getLastRow();
  if (terakhir < 2) return [];
  const nilai = shP.getRange(2, 1, terakhir - 1, 4).getDisplayValues();
  const daftar = [];
  nilai.forEach(function (r) {
    const id = String(r[1] || '').trim();
    const arab = String(r[2] || '').replace(/\s+/g, ' ').trim();
    const latin = String(r[3] || '').replace(/\s+/g, ' ').trim();
    if (id === '' || arab === '' || latin === '') return;
    daftar.push({ id: id, arab: arab, latin: latin });
  });
  return daftar;
}

/**
 * Daftar peserta dengan cache (5 menit) supaya pencarian saran berikutnya cepat.
 * Catatan: validasi saat kirim (kirimPg) tetap membaca sheet langsung (bacaPeserta_), bukan cache.
 */
function bacaPesertaCache_() {
  const cache = CacheService.getScriptCache();
  const kunci = 'PESERTA_TES_V1';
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

/** Saran nama: jalan bila kata kunci minimal 3 huruf; cocok ke Nama Lengkap atau الاسم الكامل. */
function cariPesertaPublik_(q) {
  const kueri = normalNama_(q);
  if (kueri.length < 3) return { status: 'success', hasil: [] };
  const peserta = bacaPesertaCache_();
  const hasil = [];
  for (let i = 0; i < peserta.length && hasil.length < 12; i++) {
    const p = peserta[i];
    if (normalNama_(p.latin).indexOf(kueri) >= 0 || normalNama_(p.arab).indexOf(kueri) >= 0) {
      hasil.push({ id: p.id, arab: p.arab, latin: p.latin });
    }
  }
  return { status: 'success', hasil: hasil };
}

function bacaAdmin_() {
  const { shA } = pastikanStruktur_();
  const peta = {};
  if (shA.getLastRow() > 1) {
    shA.getRange(2, 1, shA.getLastRow() - 1, 2).getValues().forEach(function (r) {
      if (r[0]) peta[String(r[0]).trim()] = r[1];
    });
  }
  // Baris Sandi ditambahkan otomatis bila sheet Admin lama belum memilikinya
  if (peta['Sandi'] === undefined) {
    shA.appendRow(['Sandi', SANDI_SOAL_AWAL, 'Sandi untuk membuka soal — bisa diubah kapan saja di sini']);
    peta['Sandi'] = SANDI_SOAL_AWAL;
  }
  const status = String(peta['Status'] || 'BUKA').trim().toUpperCase() === 'TUTUP' ? 'TUTUP' : 'BUKA';
  const sandiMentah = String(peta['Sandi'] === null || peta['Sandi'] === undefined ? '' : peta['Sandi']).trim();
  return {
    status: status,
    buka: status === 'BUKA',
    namaUjian: String(peta['NamaUjian'] || 'اختبار اللغة العربية').trim(),
    judulInsya: String(peta['JudulInsya'] || '').trim(),
    sandi: sandiMentah !== '' ? sandiMentah : SANDI_SOAL_AWAL,
  };
}

function bacaSoal_() {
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
  return daftar;
}

function infoPublik_() {
  const admin = bacaAdmin_();
  const soal = bacaSoal_();
  return {
    status: 'success',
    namaUjian: admin.namaUjian,
    judulInsya: admin.judulInsya,
    statusUjian: admin.status,
    bolehMulai: admin.buka && soal.length > 0,
    jumlahSoal: soal.length,
    totalPoin: soal.reduce(function (a, s) { return a + s.poin; }, 0),
    butuhSandi: true,
    alasan: admin.status === 'TUTUP' ? 'الاختبار مغلق حالياً.' : (soal.length === 0 ? 'لا توجد أسئلة.' : ''),
    waktuServer: new Date().toISOString(),
  };
}

function ambilSoalPublik_(sandi) {
  const admin = bacaAdmin_();
  if (String(sandi || '') !== admin.sandi) {
    return { status: 'error', code: 'SANDI', message: 'كلمة السر غير صحيحة.' };
  }
  if (!admin.buka) return { status: 'error', code: 'TUTUP', message: 'الاختبار مغلق حالياً.' };
  const soal = bacaSoal_();
  return {
    status: 'success',
    namaUjian: admin.namaUjian,
    judulInsya: admin.judulInsya,
    jumlahSoal: soal.length,
    soal: soal.map(function (s) {
      return { no: s.no, teks: s.teks, pertanyaan: s.pertanyaan, opsi: s.opsi, poin: s.poin };
    }),
  };
}

/** Buka soal dengan sandi (dari sheet Admin). Bila benar → terbitkan tiket sesi 6 jam untuk kirimPg. */
function bukaSoal_(body) {
  const hasil = ambilSoalPublik_(body && body.sandi);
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

/* ============================ KIRIM PILIHAN GANDA ============================ */

function prosesKirimPg_(body) {
  const admin = bacaAdmin_();
  if (!admin.buka) return { status: 'error', code: 'TUTUP', message: 'الاختبار مغلق حالياً.' };

  const aksesSah = tiketValid_(body.tiket) || (body.sandi !== undefined && String(body.sandi) === admin.sandi);
  if (!aksesSah) {
    return { status: 'error', code: 'SANDI', message: 'انتهت الجلسة، يرجى إدخال كلمة السر مرة أخرى.' };
  }

  const nama = bersihkan_(body.nama, 200).replace(/\s+/g, ' ');
  const idMentah = body.noPendaftaran !== undefined ? body.noPendaftaran
    : (body.idPendaftar !== undefined ? body.idPendaftar : body.idPendaftaran);
  const noPendaftaran = bersihkan_(idMentah, 60);

  if (nama === '')          return { status: 'error', code: 'VALIDASI', message: 'الاسم الكامل مطلوب.' };
  if (noPendaftaran === '') return { status: 'error', code: 'VALIDASI', message: 'رقم التسجيل مطلوب.' };

  // Pasangan Nama (Arab atau Latin) + No. Pendaftaran harus ada di sheet "Peserta Tes"
  const peserta = bacaPeserta_();
  let pesertaCocok = null;
  for (let i = 0; i < peserta.length; i++) {
    const p = peserta[i];
    if (p.id.trim().toLowerCase() !== noPendaftaran.toLowerCase()) continue;
    if (normalNama_(p.arab) === normalNama_(nama) || normalNama_(p.latin) === normalNama_(nama)) {
      pesertaCocok = p; break;
    }
  }
  if (!pesertaCocok) {
    return { status: 'error', code: 'PESERTA', message: 'الاسم أو رقم التسجيل غير صحيح.' };
  }

  const soal = bacaSoal_();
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
    // Satu No. Pendaftaran hanya boleh satu kali
    if (shJ.getLastRow() > 1) {
      const daftarId = shJ.getRange(2, 2, shJ.getLastRow() - 1, 1).getDisplayValues();
      for (let i = 0; i < daftarId.length; i++) {
        if (String(daftarId[i][0]).trim().toLowerCase() === noPendaftaran.toLowerCase()) {
          return { status: 'error', code: 'SUDAH_ADA', message: 'رقم التسجيل هذا قد شارك في الاختبار من قبل.' };
        }
      }
    }

    let benar = 0, nilai = 0, nilaiMaks = 0;
    const ringkas = [], rincian = [];
    soal.forEach(function (s) {
      const pilih = dipilih[s.no];
      const cocok = s.kunci !== '' && OPSI_SAH.indexOf(s.kunci) >= 0 && pilih === s.kunci;
      nilaiMaks += s.poin;
      if (cocok) { benar += 1; nilai += s.poin; }
      ringkas.push(s.no + '=' + pilih);
      rincian.push({ no: s.no, pilih: pilih, kunci: s.kunci, benar: cocok, poin: cocok ? s.poin : 0 });
    });

    const token = Utilities.getUuid().replace(/-/g, '').slice(0, 12).toUpperCase();
    const meta = (body.meta && typeof body.meta === 'object') ? body.meta : {};
    const durasiPg = Math.max(0, Math.round(Number(meta.durasiDetik) || 0));

    const baris = [
      waktuSekarang_(), pesertaCocok.id, pesertaCocok.arab, pesertaCocok.latin, token,
      benar, soal.length, nilai, nilaiMaks,
      ringkas.join('; '), JSON.stringify(rincian), durasiPg,
      '', '', '', '', '', '', '', '', '', 'BELUM'
    ];
    shJ.appendRow(baris);

    return {
      status: 'success', token: token,
      jumlahBenar: benar, jumlahSoal: soal.length, nilai: nilai, nilaiMaksimal: nilaiMaks,
      message: 'تم إرسال إجابات الاختبار بنجاح.'
    };
  } finally {
    lock.releaseLock();
  }
}

/* ============================ KIRIM INSYA' ============================ */

function prosesKirimInsya_(body) {
  const admin = bacaAdmin_();
  if (!admin.buka) return { status: 'error', code: 'TUTUP', message: 'الاختبار مغلق حالياً.' };

  const token = String((body && body.token) || '').trim().toUpperCase();
  if (token === '') return { status: 'error', code: 'TOKEN', message: 'انتهت الجلسة، يرجى البدء من جديد.' };

  const teks = normalTeks_(body.teks);
  if (teks.length > MAKS_KARAKTER) return { status: 'error', code: 'VALIDASI', message: 'النص طويل جداً.' };
  const jumlahKata = hitungKata_(teks);
  if (jumlahKata < 1) return { status: 'error', code: 'KOSONG', message: 'النص مطلوب.' };

  const { shJ } = pastikanStruktur_();
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const terakhir = shJ.getLastRow();
    if (terakhir < 2) return { status: 'error', code: 'TOKEN', message: 'انتهت الجلسة، يرجى البدء من جديد.' };
    const tokens = shJ.getRange(2, 5, terakhir - 1, 1).getValues();
    let barisKe = 0;
    for (let i = 0; i < tokens.length; i++) {
      if (String(tokens[i][0]).trim().toUpperCase() === token) { barisKe = i + 2; break; }
    }
    if (!barisKe) return { status: 'error', code: 'TOKEN', message: 'انتهت الجلسة، يرجى البدء من جديد.' };

    const statusLama = String(shJ.getRange(barisKe, 22).getValue()).trim().toUpperCase();
    if (statusLama === 'SUDAH') {
      return { status: 'error', code: 'SUDAH_ADA', message: 'تم إرسال الإنشاء مسبقاً.' };
    }

    const analisis = analisisKecurigaan_(teks, body.meta, jumlahKata);
    const meta = (body.meta && typeof body.meta === 'object') ? body.meta : {};
    const durasi   = Math.max(0, Math.round(Number(meta.durasiDetik) || 0));
    const durasiAk = Math.max(0, Math.round(Number(meta.durasiAktifDetik) || 0));
    const ketukan  = Math.max(0, Math.round(Number(meta.jumlahKetukan) || 0));
    const paste    = Math.max(0, Math.round(Number(meta.jumlahPaste) || 0));
    const perangkat = bersihkan_(meta.perangkat, 200) || '-';

    // Kolom M..V = 13..22
    shJ.getRange(barisKe, 13, 1, 10).setValues([[
      teks, durasi, durasiAk, ketukan, paste,
      analisis.skor, analisis.catatan, analisis.statusTinjau, perangkat, 'SUDAH'
    ]]);

    return {
      status: 'success', jumlahKata: jumlahKata,
      message: 'تم إرسال الإنشاء بنجاح.',
    };
  } finally {
    lock.releaseLock();
  }
}

/* ============================ ADMIN ============================ */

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
  if (body.namaUjian !== undefined)   set('NamaUjian', String(body.namaUjian).trim());
  if (body.judulInsya !== undefined)  set('JudulInsya', String(body.judulInsya).trim());
  if (body.sandiSoal !== undefined && String(body.sandiSoal).trim() !== '') set('Sandi', String(body.sandiSoal).trim());
  return infoPublik_();
}

/* ============================ HITUNG KATA & DETEKSI ============================ */

function hitungKata_(teks) {
  if (!teks) return 0;
  const bersih = String(teks)
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, ' ');
  const kata = bersih.match(/[\u0621-\u063A\u0641-\u064A\u0671-\u06D3]+/g);
  return kata ? kata.length : 0;
}

/** Heuristik sinyal kecurangan untuk ditinjau admin (bukan penolakan otomatis). */
function analisisKecurigaan_(teks, meta, jumlahKata) {
  const catatan = [];
  let skor = 0;
  const m = meta || {};

  const jumlahPaste   = Math.max(0, Number(m.jumlahPaste) || 0);
  const jumlahKetukan = Math.max(0, Number(m.jumlahKetukan) || 0);
  const durasiTotal   = Math.max(0, Number(m.durasiDetik) || 0);
  const durasiAktif   = Math.max(0, Number(m.durasiAktifDetik) || 0);
  const karakter      = String(teks).replace(/\s/g, '').length;

  if (jumlahPaste > 0) {
    skor += 60; catatan.push('Terdeteksi percobaan tempel (paste) ' + jumlahPaste + '×');
  }
  if (karakter > 0 && jumlahKetukan < karakter * 0.5) {
    skor += 40; catatan.push('Jumlah ketukan (' + jumlahKetukan + ') jauh lebih sedikit daripada karakter (' + karakter + ')');
  }
  const menitAktif = durasiAktif / 60;
  if (menitAktif > 0.1 && jumlahKata / menitAktif > 60) {
    skor += 25; catatan.push('Kecepatan mengetik sangat tinggi: ' + Math.round(jumlahKata / menitAktif) + ' kata/menit');
  }
  if (durasiTotal > 0 && durasiTotal < 60) {
    skor += 20; catatan.push('Durasi pengerjaan kurang dari 1 menit');
  }
  const takTerlihat = (String(teks).match(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g) || []).length;
  if (takTerlihat > 0) {
    skor += 20; catatan.push('Terdapat ' + takTerlihat + ' karakter tak terlihat (zero-width)');
  }
  const latin = (String(teks).match(/[A-Za-z]/g) || []).length;
  if (karakter > 0 && latin > karakter * 0.05) {
    skor += 10; catatan.push('Memuat cukup banyak huruf Latin (' + latin + ' karakter)');
  }
  const pecahan = String(teks).split(/\s+/).filter(Boolean);
  const unik = new Set(pecahan.map(function (w) { return w.replace(/[\u064B-\u065F]/g, ''); })).size;
  if (jumlahKata >= 120 && unik / jumlahKata > 0.75) {
    skor += 10; catatan.push('Keragaman kosakata sangat tinggi (' + Math.round(unik / jumlahKata * 100) + '%)');
  }

  skor = Math.min(100, skor);
  const statusTinjau = skor >= 60 ? 'PERLU DITINJAU' : (skor >= 30 ? 'PERHATIKAN' : 'WAJAR');
  if (!catatan.length) catatan.push('Tidak ada sinyal mencurigakan');
  return { skor: skor, statusTinjau: statusTinjau, catatan: catatan.join('; ') };
}

/* ============================ UTILITAS ============================ */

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

function normalTeks_(nilai) {
  return String(nilai === undefined || nilai === null ? '' : nilai)
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim();
}
