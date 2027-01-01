/**
 * ============================================================
 *  SCAN & ARSIP KTP — API Google Apps Script (Web App)
 *  Deploy: Execute as = Me, Who has access = Anyone
 *
 *  Spreadsheet data KTP : 1-PbY2CYRBgNWxWppqKXv4R2kBjotc_1c6MfDymn97mI
 *  Folder Drive foto KTP: 1kkwUNiFIUu9tj1QeD-iYFwOToeuzp_S0
 *  Sheet "Pengaturan" dibuat otomatis berisi:
 *    - BatasUsiaAktif : AKTIF / NONAKTIF  (maksimal 22 tahun pada 1 Juli acuan)
 *    - LanjutanWA       : YA / TIDAK
 *    - LinkWALakiLaki   : https://chat.whatsapp.com/... (untuk peserta LAKI-LAKI)
 *    - LinkWAPerempuan  : https://chat.whatsapp.com/... (untuk peserta PEREMPUAN)
 *
 *  Endpoint:
 *    GET  ?action=getInfo                → pengaturan publik (untuk halaman)
 *    POST { action:"scan_and_save", ocrBase64, archiveBase64, mimeType }
 *    POST { action:"adminInfo", sandi }  → pengaturan untuk panel admin
 *    POST { action:"adminUpdate", sandi, batasUsiaAktif?, lanjutanWA?, linkWALakiLaki?, linkWAPerempuan? }
 * ============================================================
 */

const SPREADSHEET_ID   = '1-PbY2CYRBgNWxWppqKXv4R2kBjotc_1c6MfDymn97mI';
const FOLDER_KTP_ID    = '1kkwUNiFIUu9tj1QeD-iYFwOToeuzp_S0';
const SHEET_PENGATURAN      = 'Pengaturan';
const SHEET_DATA_MEMENUHI   = 'Data KTP Memenuhi';
const SHEET_DATA_TIDAK      = 'Data KTP Tidak Memenuhi';
const TZ               = 'Asia/Jakarta';
const SANDI_ADMIN      = 'hakim.92';
const BATAS_UMUR_TAHUN = 22;

const PENGATURAN_AWAL = [
  ['BatasUsiaAktif', 'AKTIF',    'AKTIF atau NONAKTIF — bila AKTIF: usia maksimal 22 tahun pada 1 Juli acuan (periode scan 1 Agustus – 30 Juni)'],
  ['LanjutanWA',      'TIDAK', 'YA atau TIDAK — tampilkan ajakan bergabung ke grup WhatsApp setelah scan berhasil'],
  ['LinkWALakiLaki',  '',      'Link grup WhatsApp untuk peserta LAKI-LAKI (https://chat.whatsapp.com/...)'],
  ['LinkWAPerempuan', '',      'Link grup WhatsApp untuk peserta PEREMPUAN (https://chat.whatsapp.com/...)'],
];

const HEADER_DATA = [
  'Timestamp', 'NIK', 'Nama', 'Tempat Lahir', 'Tanggal Lahir',
  'Jenis Kelamin', 'Alamat', 'RT/RW', 'Kel/Desa',
  'Kecamatan', 'Agama', 'Status Perkawinan', 'Pekerjaan',
  'Kewarganegaraan', 'Berlaku Hingga', 'Link File KTP', 'Usia Saat Ini', 'Status Usia',
  'Usia Saat 1 Juli'
];

/* ============================ ROUTING ============================ */

function doGet(e) {
  try {
    const action = (e && e.parameter && e.parameter.action) || '';
    if (action === 'getInfo') return responseJSON(infoPublikScan_());
    return responseJSON({
      status: 'online',
      service: 'API Scan & Arsip Otomatis KTP'
    });
  } catch (err) {
    return responseJSON({ status: 'error', message: err.toString() });
  }
}

function doPost(e) {
  try {
    const payload = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const action = payload.action;

    if (action === 'scan_and_save') return responseJSON(prosesScanDanSimpan_(payload));
    if (action === 'adminInfo')     return responseJSON(adminInfo_(payload));
    if (action === 'adminUpdate')   return responseJSON(adminUpdate_(payload));

    return responseJSON({ status: 'error', message: 'Action tidak dikenali.' });
  } catch (err) {
    return responseJSON({ status: 'error', message: err.toString() });
  }
}

/* ============================ PENGATURAN ============================ */

function pastikanSheetPengaturan_() {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  let sh = ss.getSheetByName(SHEET_PENGATURAN);
  if (!sh) {
    sh = ss.insertSheet(SHEET_PENGATURAN);
    sh.getRange(1, 1, 1, 3).setValues([['Kunci', 'Nilai', 'Keterangan']]).setFontWeight('bold');
    sh.getRange(2, 1, PENGATURAN_AWAL.length, 3).setValues(PENGATURAN_AWAL);
    sh.setColumnWidth(1, 170); sh.setColumnWidth(2, 320); sh.setColumnWidth(3, 560);
    sh.setFrozenRows(1);
  } else if (sh.getLastRow() > 1) {
    // Migrasi: baris lama "LinkWA" → "LinkWALakiLaki" (bila belum ada)
    const kunci = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().map(function (r) { return String(r[0] || '').trim(); });
    const iLama = kunci.indexOf('LinkWA');
    const iLk = kunci.indexOf('LinkWALakiLaki');
    if (iLama >= 0 && iLk < 0) {
      sh.getRange(iLama + 2, 1).setValue('LinkWALakiLaki');
      sh.getRange(iLama + 2, 3).setValue('Link grup WhatsApp untuk peserta LAKI-LAKI (https://chat.whatsapp.com/...)');
    } else if (iLama >= 0 && iLk >= 0) {
      sh.deleteRow(iLama + 2);
    }
  }
  return sh;
}

function perbaruiHeaderSheet_(sh) {
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, HEADER_DATA.length).setValues([HEADER_DATA]).setFontWeight('bold');
    sh.setFrozenRows(1);
    return;
  }
  const kolom = Math.max(sh.getLastColumn(), HEADER_DATA.length);
  const header = sh.getRange(1, 1, 1, kolom).getDisplayValues()[0];
  for (let i = 0; i < header.length; i++) {
    if (String(header[i]).trim() === 'Usia pada 1 Juli Acuan') {
      sh.getRange(1, i + 1).setValue('Usia Saat Ini');
      header[i] = 'Usia Saat Ini';
    }
  }
  // Tambahkan kolom header baru yang belum ada di sheet lama (mis. "Usia Saat 1 Juli")
  let kolomTerakhir = sh.getLastColumn();
  const ada = {};
  for (let i = 0; i < kolomTerakhir; i++) {
    const nama = String(header[i] || '').trim();
    if (nama) ada[nama] = true;
  }
  let kolomUsiaAcuanBaru = 0;
  HEADER_DATA.forEach(function (nama) {
    if (!ada[nama]) {
      kolomTerakhir += 1;
      sh.getRange(1, kolomTerakhir).setValue(nama).setFontWeight('bold');
      ada[nama] = true;
      if (nama === 'Usia Saat 1 Juli') kolomUsiaAcuanBaru = kolomTerakhir;
    }
  });
  if (kolomUsiaAcuanBaru > 0) isiUsiaAcuanBarisLama_(sh, kolomUsiaAcuanBaru);
}

/** Isi kolom "Usia Saat 1 Juli" untuk baris lama dari Tanggal Lahir + Timestamp scan. */
function isiUsiaAcuanBarisLama_(sh, kolomUsiaAcuan) {
  const terakhir = sh.getLastRow();
  if (terakhir < 2) return;
  const jumlahKolom = sh.getLastColumn();
  const header = sh.getRange(1, 1, 1, jumlahKolom).getDisplayValues()[0].map(function (h) { return String(h || '').trim(); });
  const iLahir = header.indexOf('Tanggal Lahir');
  const iWaktu = header.indexOf('Timestamp');
  const iAcuan = kolomUsiaAcuan - 1;
  if (iLahir < 0 || iAcuan < 0) return;
  const data = sh.getRange(2, 1, terakhir - 1, jumlahKolom).getValues();
  let berubah = false;
  for (let r = 0; r < data.length; r++) {
    if (String(data[r][iAcuan] || '').trim() !== '') continue;
    const lahir = parseTanggalLahir_(data[r][iLahir]);
    if (!lahir) continue;
    let waktu = new Date();
    if (iWaktu >= 0) {
      const w = data[r][iWaktu];
      if (w instanceof Date) waktu = w;
      else if (w) { const d = new Date(w); if (!isNaN(d.getTime())) waktu = d; }
    }
    const acuan = hitungAcuanUsia_(waktu);
    data[r][iAcuan] = formatUmurLengkap_(lahir, new Date(acuan.getFullYear(), 6, 1)).teks;
    berubah = true;
  }
  if (berubah) sh.getRange(2, 1, data.length, jumlahKolom).setValues(data);
}

function pastikanKeduaSheetData_(ss) {
  // Bersihkan sheet lama "DATA_KTP" (sudah digantikan Data KTP Memenuhi / Tidak Memenuhi)
  const shLama = ss.getSheetByName('DATA_KTP');
  if (shLama) ss.deleteSheet(shLama);

  [SHEET_DATA_MEMENUHI, SHEET_DATA_TIDAK].forEach(function (nama) {
    let sh = ss.getSheetByName(nama);
    if (!sh) {
      sh = ss.insertSheet(nama);
      sh.getRange(1, 1, 1, HEADER_DATA.length).setValues([HEADER_DATA]).setFontWeight('bold');
      sh.setFrozenRows(1);
    } else {
      perbaruiHeaderSheet_(sh);
    }
  });
}

function bacaPengaturanScan_() {
  const sh = pastikanSheetPengaturan_();
  pastikanKeduaSheetData_(SpreadsheetApp.openById(SPREADSHEET_ID));
  const peta = {};
  if (sh.getLastRow() > 1) {
    sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues().forEach(function (r) {
      if (r[0]) peta[String(r[0]).trim()] = r[1];
    });
  }
  // Pastikan baris baru ada (untuk sheet Pengaturan lama)
  let perluTulis = false;
  PENGATURAN_AWAL.forEach(function (row) {
    if (peta[row[0]] === undefined) {
      sh.appendRow([row[0], row[1], row[2]]);
      peta[row[0]] = row[1];
      perluTulis = true;
    }
  });

  const batasUsiaAktif = String(peta['BatasUsiaAktif'] || 'AKTIF').trim().toUpperCase() !== 'NONAKTIF';
  const lanjutanWA = String(peta['LanjutanWA'] || 'TIDAK').trim().toUpperCase() === 'YA';
  const linkWALakiLaki = String(peta['LinkWALakiLaki'] === null || peta['LinkWALakiLaki'] === undefined ? '' : peta['LinkWALakiLaki']).trim();
  const linkWAPerempuan = String(peta['LinkWAPerempuan'] === null || peta['LinkWAPerempuan'] === undefined ? '' : peta['LinkWAPerempuan']).trim();

  return {
    batasUsiaAktif: batasUsiaAktif,
    lanjutanWA: lanjutanWA,
    linkWALakiLaki: linkWALakiLaki,
    linkWAPerempuan: linkWAPerempuan,
  };
}

function tulisPengaturan_(kunci, nilai) {
  const sh = pastikanSheetPengaturan_();
  const terakhir = sh.getLastRow();
  const data = terakhir > 1 ? sh.getRange(2, 1, terakhir - 1, 1).getValues() : [];
  for (let i = 0; i < data.length; i++) {
    if (String(data[i][0]).trim() === kunci) {
      sh.getRange(i + 2, 2).setValue(nilai);
      return;
    }
  }
  sh.appendRow([kunci, nilai, '']);
}

function infoPublikScan_() {
  const c = bacaPengaturanScan_();
  return {
    status: 'success',
    batasUsiaAktif: c.batasUsiaAktif,
    lanjutanWA: c.lanjutanWA,
    linkWALakiLaki: c.linkWALakiLaki,
    linkWAPerempuan: c.linkWAPerempuan,
    acuanUsia: teksAcuanUsia_(),
  };
}

/* ============================ ADMIN ============================ */

function adminInfo_(payload) {
  if (String((payload && payload.sandi) || '') !== SANDI_ADMIN) {
    return { status: 'error', code: 'AKSES', message: 'Sandi admin salah.' };
  }
  const c = bacaPengaturanScan_();
  return {
    status: 'success',
    data: {
      batasUsiaAktif: c.batasUsiaAktif ? 'AKTIF' : 'NONAKTIF',
      lanjutanWA: c.lanjutanWA ? 'YA' : 'TIDAK',
      linkWALakiLaki: c.linkWALakiLaki,
      linkWAPerempuan: c.linkWAPerempuan,
    },
    info: { acuanUsia: teksAcuanUsia_(), batasUmur: BATAS_UMUR_TAHUN }
  };
}

function adminUpdate_(payload) {
  if (String((payload && payload.sandi) || '') !== SANDI_ADMIN) {
    return { status: 'error', code: 'AKSES', message: 'Sandi admin salah.' };
  }
  if (payload.batasUsiaAktif !== undefined) {
    const v = String(payload.batasUsiaAktif).trim().toUpperCase() === 'AKTIF' ? 'AKTIF' : 'NONAKTIF';
    tulisPengaturan_('BatasUsiaAktif', v);
  }
  if (payload.lanjutanWA !== undefined) {
    const v = String(payload.lanjutanWA).trim().toUpperCase() === 'YA' ? 'YA' : 'TIDAK';
    tulisPengaturan_('LanjutanWA', v);
  }
  if (payload.linkWALakiLaki !== undefined) {
    const link = String(payload.linkWALakiLaki).trim();
    if (link !== '' && !/^https?:\/\//i.test(link)) {
      return { status: 'error', code: 'VALIDASI', message: 'Link WhatsApp laki-laki harus diawali http:// atau https://' };
    }
    tulisPengaturan_('LinkWALakiLaki', link);
  }
  if (payload.linkWAPerempuan !== undefined) {
    const link = String(payload.linkWAPerempuan).trim();
    if (link !== '' && !/^https?:\/\//i.test(link)) {
      return { status: 'error', code: 'VALIDASI', message: 'Link WhatsApp perempuan harus diawali http:// atau https://' };
    }
    tulisPengaturan_('LinkWAPerempuan', link);
  }
  return adminInfo_({ sandi: payload.sandi });
}

/* ============================ SCAN & SIMPAN ============================ */

function ambilSheetData_(ss, nama) {
  let sh = ss.getSheetByName(nama);
  if (!sh) sh = ss.insertSheet(nama);
  perbaruiHeaderSheet_(sh);
  return sh;
}

function prosesScanDanSimpan_(payload) {
  const ocrImage = payload.ocrBase64 || payload.imageBase64;
  const archiveImage = payload.archiveBase64 || ocrImage;

  if (!ocrImage) {
    return { status: 'error', message: 'Gambar KTP tidak ditemukan.' };
  }

  // 1. Ekstrak data KTP menggunakan Google Drive OCR + Validasi NIK
  const dataKTP = ekstrakKTPdenganDriveOCR(ocrImage, payload.mimeType);

  // 2. Cek batas usia (bila diaktifkan admin di sheet Pengaturan)
  //    Baik yang memenuhi maupun tidak memenuhi tetap disimpan — ke sheet berbeda.
  const pengaturan = bacaPengaturanScan_();
  const infoUsia = periksaBatasUsia_(dataKTP.tanggal_lahir);
  // Kategori usia selalu dihitung: > 22 tahun pada 1 Juli acuan = "Tidak Memenuhi",
  // baik syarat usia AKTIF maupun NONAKTIF (hanya saja saat NONAKTIF tidak ditolak).
  const lebih22 = !infoUsia.lolos;
  const ditolak = pengaturan.batasUsiaAktif && lebih22;
  const statusUsia = lebih22 ? 'TIDAK MEMENUHI' : (pengaturan.batasUsiaAktif ? 'MEMENUHI' : 'TANPA SYARAT');
  const namaSheet = lebih22 ? SHEET_DATA_TIDAK : SHEET_DATA_MEMENUHI;

  // 3. Simpan foto KTP ke Google Drive (keduanya, baik lolos maupun tidak)
  const folder = DriveApp.getFolderById(FOLDER_KTP_ID);
  const safeNama = (dataKTP.nama || 'TANPA_NAMA').replace(/[^a-zA-Z0-9\s]/g, '').trim().replace(/\s+/g, '_');
  const safeNik = (dataKTP.nik || Date.now()).toString().replace(/[^0-9]/g, '');
  const fileName = `KTP_${safeNik}_${safeNama}.jpg`;

  const decodedBytes = Utilities.base64Decode(archiveImage);
  const blob = Utilities.newBlob(decodedBytes, 'image/jpeg', fileName);
  const savedFile = folder.createFile(blob);
  const fileUrl = savedFile.getUrl();

  // 4. Simpan data ke Google Spreadsheet — sheet dibedakan menurut hasil syarat usia
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  const sheet = ambilSheetData_(ss, namaSheet);

  sheet.appendRow([
    new Date(),
    "'" + (dataKTP.nik || ''),
    dataKTP.nama || '',
    dataKTP.tempat_lahir || '',
    dataKTP.tanggal_lahir || '',
    dataKTP.jenis_kelamin || '',
    dataKTP.alamat || '',
    dataKTP.rt_rw || '',
    dataKTP.kel_desa || '',
    dataKTP.kecamatan || '',
    dataKTP.agama || '',
    dataKTP.status_perkawinan || '',
    dataKTP.pekerjaan || '',
    dataKTP.kewarganegaraan || 'WNI',
    dataKTP.berlaku_hingga || 'SEUMUR HIDUP',
    fileUrl,
    infoUsia && infoUsia.umurTeks ? infoUsia.umurTeks : '-',
    statusUsia,
    infoUsia && infoUsia.umurAcuanTeks ? infoUsia.umurAcuanTeks : '-'
  ]);

  // 5. Bila syarat usia AKTIF dan tidak memenuhi: data sudah tersimpan, kembalikan status error
  if (ditolak) {
    return {
      status: 'error',
      code: 'USIA',
      message: infoUsia.pesan,
      tersimpan: true,
      sheet: namaSheet,
      fileUrl: fileUrl,
      usia: infoUsia
    };
  }

  // Pilih link grup WhatsApp sesuai jenis kelamin pada data KTP
  const jk = String(dataKTP.jenis_kelamin || '').trim().toUpperCase();
  const grup = /PEREMPUAN/.test(jk) ? 'PEREMPUAN' : (/LAKI/.test(jk) ? 'LAKI-LAKI' : '');
  const linkGrup = grup === 'PEREMPUAN' ? pengaturan.linkWAPerempuan
    : (grup === 'LAKI-LAKI' ? pengaturan.linkWALakiLaki : '');
  const lanjutanAktif = pengaturan.lanjutanWA && grup !== '' && linkGrup !== '';

  return {
    status: 'success',
    message: 'Data KTP berhasil dibaca dan tersimpan otomatis ke Spreadsheet & Drive.',
    data: dataKTP,
    fileUrl: fileUrl,
    tersimpan: true,
    sheet: namaSheet,
    usia: infoUsia,
    lanjutan: {
      aktif: lanjutanAktif,
      link: lanjutanAktif ? linkGrup : '',
      grup: grup,
      jenisKelamin: dataKTP.jenis_kelamin || ''
    }
  };
}

/* ============================ ATURAN BATAS USIA ============================ */

/**
 * Tanggal acuan 1 Juli:
 *  - scan 1 Januari – 30 Juni tahun Y  → acuan 1 Juli Y
 *  - scan 1 Juli – 31 Desember tahun Y → acuan 1 Juli (Y + 1)
 * Contoh: scan 1 Agustus 2026 – 30 Juni 2027 → acuan 1 Juli 2027 (maksimal 22 tahun).
 */
function hitungAcuanUsia_(tanggal) {
  const t = tanggal || new Date();
  const tahun = Number(Utilities.formatDate(t, TZ, 'yyyy'));
  const bulan = Number(Utilities.formatDate(t, TZ, 'M')); // 1..12
  const acuanTahun = bulan <= 6 ? tahun : tahun + 1;
  return new Date(acuanTahun, 6, 1); // 1 Juli acuanTahun
}

function parseTanggalLahir_(teks) {
  if (!teks) return null;
  const s = String(teks).trim();
  let m = s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})$/);
  if (m) {
    const d = Number(m[1]), bl = Number(m[2]), th = Number(m[3]);
    const dt = new Date(th, bl - 1, d);
    if (dt.getFullYear() === th && dt.getMonth() === bl - 1 && dt.getDate() === d) return dt;
    return null;
  }
  m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) {
    const th = Number(m[1]), bl = Number(m[2]), d = Number(m[3]);
    const dt = new Date(th, bl - 1, d);
    if (dt.getFullYear() === th && dt.getMonth() === bl - 1 && dt.getDate() === d) return dt;
    return null;
  }
  return null;
}

function namaBulanIndo_(m) {
  return ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
          'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'][m - 1];
}

function formatTanggalIndo_(dt) {
  const p = function (f) { return Utilities.formatDate(dt, TZ, f); };
  return ('0' + Number(p('d'))).slice(-2) + ' ' + namaBulanIndo_(Number(p('M'))) + ' ' + p('yyyy');
}

function teksAcuanUsia_() {
  const acuan = hitungAcuanUsia_();
  return '1 Juli ' + acuan.getFullYear();
}

/** Tambah n bulan dengan tanggal di-clamp ke akhir bulan (mis. 31 Jan + 1 bulan = 28/29 Feb). */
function tambahBulan_(d, n) {
  const target = new Date(d.getFullYear(), d.getMonth() + n, 1);
  const akhir = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(d.getDate(), akhir));
  return target;
}

/** Selisih usia lengkap: tahun, bulan, hari. */
function formatUmurLengkap_(lahir, sampai) {
  let th = sampai.getFullYear() - lahir.getFullYear();
  let acuan = new Date(lahir.getFullYear() + th, lahir.getMonth(), lahir.getDate());
  if (acuan.getTime() > sampai.getTime()) {
    th -= 1;
    acuan = new Date(lahir.getFullYear() + th, lahir.getMonth(), lahir.getDate());
  }
  let bl = 0;
  let berikut = tambahBulan_(acuan, 1);
  while (berikut.getTime() <= sampai.getTime() && bl < 12) {
    bl += 1;
    acuan = berikut;
    berikut = tambahBulan_(acuan, 1);
  }
  const hr = Math.max(0, Math.round((sampai.getTime() - acuan.getTime()) / 86400000));
  return { tahun: th, bulan: bl, hari: hr, teks: th + ' tahun ' + bl + ' bulan ' + hr + ' hari' };
}

function hariIniWIB_() {
  const s = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd').split('-');
  return new Date(Number(s[0]), Number(s[1]) - 1, Number(s[2]));
}

function periksaBatasUsia_(tanggalLahirTeks) {
  const acuan = hitungAcuanUsia_();
  const acuanTahun = acuan.getFullYear();
  const lahir = parseTanggalLahir_(tanggalLahirTeks);
  if (!lahir) {
    return {
      lolos: false,
      umurSaatIni: null,
      umurTeks: '-',
      umurAcuan: null,
      umurAcuanTeks: '-',
      acuanUsia: '1 Juli ' + acuanTahun,
      pesan: 'Tanggal lahir tidak terbaca.'
    };
  }
  const umurSaatIni = formatUmurLengkap_(lahir, hariIniWIB_());
  const umurAcuan = formatUmurLengkap_(lahir, new Date(acuanTahun, 6, 1));

  // Lolos bila usia (tahun genap) pada 1 Juli acuan tidak lebih dari 22 tahun
  if (umurAcuan.tahun > BATAS_UMUR_TAHUN) {
    return {
      lolos: false,
      umurSaatIni: umurSaatIni.tahun,
      umurAcuan: umurAcuan.tahun,
      umurTeks: umurSaatIni.teks,
      umurAcuanTeks: umurAcuan.teks,
      acuanUsia: '1 Juli ' + acuanTahun,
      pesan: 'Usia saat ini ' + umurSaatIni.teks
    };
  }
  return {
    lolos: true,
    umurSaatIni: umurSaatIni.tahun,
    umurAcuan: umurAcuan.tahun,
    umurTeks: umurSaatIni.teks,
    umurAcuanTeks: umurAcuan.teks,
    acuanUsia: '1 Juli ' + acuanTahun
  };
}

/* ============================ OCR KTP (Drive OCR) ============================ */

function ekstrakKTPdenganDriveOCR(base64Data, mimeType) {
  if (typeof Drive === 'undefined') {
    throw new Error('Layanan Drive API belum diaktifkan. Klik tanda + pada menu Services di Apps Script lalu tambahkan Drive API.');
  }

  const decodedBytes = Utilities.base64Decode(base64Data);
  const blob = Utilities.newBlob(decodedBytes, mimeType || 'image/jpeg', 'TEMP_SCAN_KTP.jpg');

  let tempDoc;
  if (typeof Drive.Files.create === 'function') {
    tempDoc = Drive.Files.create(
      { name: 'TEMP_OCR_' + Date.now(), mimeType: 'application/vnd.google-apps.document' },
      blob
    );
  } else {
    tempDoc = Drive.Files.insert(
      { title: 'TEMP_OCR_' + Date.now(), mimeType: 'application/vnd.google-apps.document' },
      blob,
      { ocr: true, ocrLanguage: 'id' }
    );
  }

  const exportRes = UrlFetchApp.fetch(
    'https://docs.google.com/document/d/' + tempDoc.id + '/export?format=txt',
    {
      headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
      muteHttpExceptions: true
    }
  );
  const rawText = exportRes.getContentText();

  DriveApp.getFileById(tempDoc.id).setTrashed(true);

  return parseTeksKTP(rawText);
}

function parseInfoDariNIK(nik) {
  if (!/^\d{16}$/.test(nik)) return null;
  let dd = parseInt(nik.substring(6, 8), 10);
  const mm = parseInt(nik.substring(8, 10), 10);
  const yy = parseInt(nik.substring(10, 12), 10);

  let jenisKelamin = 'LAKI-LAKI';
  if (dd > 40) {
    jenisKelamin = 'PEREMPUAN';
    dd -= 40;
  }

  if (dd < 1 || dd > 31 || mm < 1 || mm > 12) return null;

  const currentTwoDigitYear = new Date().getFullYear() % 100;
  const fullYear = (yy <= currentTwoDigitYear) ? (2000 + yy) : (1900 + yy);

  const ddStr = String(dd).padStart(2, '0');
  const mmStr = String(mm).padStart(2, '0');

  return {
    tanggal_lahir: `${ddStr}-${mmStr}-${fullYear}`,
    jenis_kelamin: jenisKelamin
  };
}

function parseTeksKTP(text) {
  const hasil = {
    nik: '',
    nama: '',
    tempat_lahir: '',
    tanggal_lahir: '',
    jenis_kelamin: '',
    alamat: '',
    rt_rw: '',
    kel_desa: '',
    kecamatan: '',
    agama: '',
    status_perkawinan: '',
    pekerjaan: '',
    kewarganegaraan: 'WNI',
    berlaku_hingga: 'SEUMUR HIDUP'
  };

  const fullUpper = text.toUpperCase();

  const rawLines = text
    .split(/\r?\n/)
    .map(l => l.trim().toUpperCase()
      .replace(/\bNARNA\b/g, 'NAMA')
      .replace(/\bKELARNIN\b/g, 'KELAMIN')
      .replace(/\bPERKAWTNAN\b/g, 'PERKAWINAN')
      .replace(/\bALAMAI\b/g, 'ALAMAT')
      .replace(/\bKECARNATAN\b/g, 'KECAMATAN')
    )
    .filter(l => l.length > 0);

  const labelOnlyRegex = /^(NIK|NAMA|TEMPAT\s*\/?\s*T[GCOI]L\.?\s*LAHIR|JENIS\s*KELAMIN|GOL\.?\s*DARAH|ALAMAT|RT\s*\/?\s*RW|KEL\s*\/?\s*DESA|KELURAHAN\s*\/?\s*DESA|KELURAHAN|DESA|KECAMATAN|AGAMA|STATUS\s*PERKAWINAN|PEKERJAAN|KEWARGANEGARAAN|BERLAKU\s*HINGGA)$/;
  const prefixLabelRegex = /^(NIK|NAMA|TEMPAT\s*\/?\s*T[GCOI]L\.?\s*LAHIR|JENIS\s*KELAMIN|ALAMAT|RT\s*\/?\s*RW|KEL\s*\/?\s*DESA|KELURAHAN\s*\/?\s*DESA|KELURAHAN|DESA|KECAMATAN|AGAMA|STATUS\s*PERKAWINAN|PEKERJAAN|KEWARGANEGARAAN|BERLAKU\s*HINGGA)\s*:?\s*/;

  for (const line of rawLines) {
    if (!hasil.nama && /^NAMA\s*:?\s+/.test(line)) {
      let val = line.replace(/^NAMA\s*:?\s+/, '').trim();
      val = val.split(/TEMPAT\s*\/?\s*T[GCOI]L/)[0].trim();
      if (val && !labelOnlyRegex.test(val)) hasil.nama = val;
    }
    if (!hasil.alamat && /^ALAMAT\s*:?\s+/.test(line)) {
      let val = line.replace(/^ALAMAT\s*:?\s+/, '').trim();
      val = val.split(/RT\s*\/?\s*RW/)[0].trim();
      if (val && !labelOnlyRegex.test(val)) hasil.alamat = val;
    }
    if (!hasil.kel_desa && /^(?:KEL\s*\/?\s*DESA|KELURAHAN|DESA)\s*:?\s+/.test(line)) {
      let val = line.replace(/^(?:KEL\s*\/?\s*DESA|KELURAHAN|DESA)\s*:?\s+/, '').trim();
      if (val && !labelOnlyRegex.test(val)) hasil.kel_desa = val;
    }
    if (!hasil.kecamatan && /^KECAMATAN\s*:?\s+/.test(line)) {
      let val = line.replace(/^KECAMATAN\s*:?\s+/, '').trim();
      if (val && !labelOnlyRegex.test(val)) hasil.kecamatan = val;
    }
    if (!hasil.pekerjaan && /^PEKERJAAN\s*:?\s+/.test(line)) {
      let val = line.replace(/^PEKERJAAN\s*:?\s+/, '').trim();
      if (val && !labelOnlyRegex.test(val)) hasil.pekerjaan = val;
    }
  }

  const cleanValues = [];
  for (let line of rawLines) {
    // Tetap bersihkan sisa teks Gol. Darah agar tidak mengotori baris Jenis Kelamin / Alamat
    line = line.replace(/GOL\.?\s*DARAH\s*:?\s*(AB|A|B|O|-)?/g, '').trim();
    line = line.replace(/^[:\-\s]+/, '').trim();
    if (!line || labelOnlyRegex.test(line)) continue;

    line = line.replace(prefixLabelRegex, '').replace(/^[:\-\s]+/, '').trim();
    if (!line || labelOnlyRegex.test(line)) continue;

    cleanValues.push(line);
  }

  let idxNik = -1;
  let idxTtl = -1;
  let idxJk = -1;
  let idxRtRw = -1;
  let idxAgama = -1;
  let idxStatus = -1;
  let idxWni = -1;

  for (let i = 0; i < cleanValues.length; i++) {
    const val = cleanValues[i];

    if (idxNik === -1) {
      const nikDigits = val.replace(/[^0-9OIlBS]/g, '')
        .replace(/O/g, '0').replace(/[Il]/g, '1').replace(/B/g, '8').replace(/S/g, '5');
      const mNik = nikDigits.match(/\d{16}/);
      if (mNik) {
        hasil.nik = mNik[0];
        idxNik = i;
        continue;
      }
    }

    if (idxTtl === -1 && idxNik !== -1 && /\d{2}[-\/\.]\d{2}[-\/\.]\d{4}/.test(val)) {
      const mDate = val.match(/(\d{2}[-\/\.]\d{2}[-\/\.]\d{4})/);
      hasil.tanggal_lahir = mDate[1].replace(/[\/\.]/g, '-');
      let beforeDate = val.replace(mDate[0], '').replace(/[,:\-]+/g, ' ').trim();

      if (/TEMPAT\s*\/?\s*T[GCOI]L/.test(beforeDate)) {
        const parts = beforeDate.split(/TEMPAT\s*\/?\s*T[GCOI]L\.?\s*LAHIR\s*:?\s*/);
        if (!hasil.nama && parts[0].trim()) hasil.nama = parts[0].trim();
        beforeDate = (parts[1] || '').trim();
      } else if (!hasil.nama && i === idxNik + 1) {
        const words = beforeDate.split(/\s+/).filter(Boolean);
        if (words.length >= 3) {
          const twoWordPrefixes = ['KAB', 'KAB.', 'KOTA', 'LOMBOK', 'SUMBAWA', 'BANDUNG', 'JAKARTA', 'LAMPUNG', 'ACEH', 'TANGERANG', 'BEKASI', 'BOGOR', 'BENGKULU', 'JAMBI', 'RIAU', 'BANGKA', 'BELITUNG', 'MALUKU', 'PAPUA', 'SULAWESI', 'KALIMANTAN', 'JAWA', 'NUSA', 'TIMOR', 'FLORES', 'SUMBA', 'BIMA', 'DOMPU'];
          const secondLast = words[words.length - 2];
          if (twoWordPrefixes.indexOf(secondLast) !== -1 && words.length >= 4) {
            hasil.tempat_lahir = words.slice(-2).join(' ');
            hasil.nama = words.slice(0, -2).join(' ');
          } else {
            hasil.tempat_lahir = words[words.length - 1];
            hasil.nama = words.slice(0, -1).join(' ');
          }
          idxTtl = i;
          continue;
        }
      }

      hasil.tempat_lahir = beforeDate;
      idxTtl = i;
      continue;
    }

    if (idxJk === -1 && /(LAKI-LAKI|LAKI LAKI|PEREMPUAN)/.test(val)) {
      const mJk = val.match(/(LAKI-LAKI|LAKI LAKI|PEREMPUAN)/);
      hasil.jenis_kelamin = mJk[1].replace('LAKI LAKI', 'LAKI-LAKI');
      idxJk = i;
      continue;
    }

    if (idxRtRw === -1 && /\b\d{3}\s*\/\s*\d{3}\b/.test(val)) {
      const mRt = val.match(/\b(\d{3})\s*\/\s*(\d{3})\b/);
      hasil.rt_rw = `${mRt[1]}/${mRt[2]}`;
      idxRtRw = i;
      continue;
    }

    if (idxAgama === -1 && /\b(ISLAM|KRISTEN|KATOLIK|HINDU|BUDDHA|KHONGHUCU|KONGHUCU)\b/.test(val)) {
      const mAg = val.match(/\b(ISLAM|KRISTEN|KATOLIK|HINDU|BUDDHA|KHONGHUCU|KONGHUCU)\b/);
      hasil.agama = mAg[1];
      idxAgama = i;
      continue;
    }

    if (idxStatus === -1 && /\b(BELUM\s*KAWIN|KAWIN|CERAI\s*HIDUP|CERAI\s*MATI)\b/.test(val)) {
      const mSt = val.match(/\b(BELUM\s*KAWIN|KAWIN|CERAI\s*HIDUP|CERAI\s*MATI)\b/);
      hasil.status_perkawinan = mSt[1].replace(/\s+/g, ' ');
      idxStatus = i;
      continue;
    }

    if (idxWni === -1 && /\b(WNI|WNA)\b/.test(val)) {
      const mWn = val.match(/\b(WNI|WNA)\b/);
      hasil.kewarganegaraan = mWn[1];
      idxWni = i;
      continue;
    }
  }

  if (!hasil.nama && idxNik !== -1 && idxTtl > idxNik + 1) {
    hasil.nama = cleanValues.slice(idxNik + 1, idxTtl).join(' ');
  }

  if (!hasil.alamat && idxRtRw !== -1) {
    const startIdx = (idxJk !== -1 && idxJk < idxRtRw) ? (idxJk + 1) : ((idxTtl !== -1 && idxTtl < idxRtRw) ? (idxTtl + 1) : -1);
    if (startIdx !== -1 && idxRtRw > startIdx) {
      const alamatLines = cleanValues
        .slice(startIdx, idxRtRw)
        .filter(v => !/^(AB|A|B|O|-|LAKI-LAKI|PEREMPUAN)$/.test(v));
      hasil.alamat = alamatLines.join(' ');
    }
  }

  if (idxRtRw !== -1 && idxAgama > idxRtRw + 1) {
    const wilLines = cleanValues.slice(idxRtRw + 1, idxAgama);
    if (!hasil.kel_desa && wilLines.length >= 1) hasil.kel_desa = wilLines[0];
    if (!hasil.kecamatan && wilLines.length >= 2) hasil.kecamatan = wilLines.slice(1).join(' ');
  }

  if (!hasil.pekerjaan) {
    if (idxStatus !== -1 && idxWni > idxStatus + 1) {
      hasil.pekerjaan = cleanValues.slice(idxStatus + 1, idxWni).join(' ');
    } else {
      const jobMatch = fullUpper.match(/\b(PELAJAR\/MAHASISWA|BELUM\/TIDAK BEKERJA|MENGURUS RUMAH TANGGA|KARYAWAN SWASTA|WIRASWASTA|PEGAWAI NEGERI SIPIL|PETANI\/PEKEBUN|BURUH HARIAN LEPAS|GURU|DOSEN)\b/);
      if (jobMatch) hasil.pekerjaan = jobMatch[1];
    }
  }

  if (idxWni !== -1 && idxWni + 1 < cleanValues.length) {
    const nextVal = cleanValues[idxWni + 1];
    if (/SEUMUR\s*HIDUP/.test(nextVal) || /\d{2}[-\/\.]\d{2}[-\/\.]\d{4}/.test(nextVal)) {
      hasil.berlaku_hingga = nextVal;
    }
  }

  const nikInfo = parseInfoDariNIK(hasil.nik);
  if (nikInfo) {
    if (!hasil.tanggal_lahir) hasil.tanggal_lahir = nikInfo.tanggal_lahir;
    if (!hasil.jenis_kelamin) hasil.jenis_kelamin = nikInfo.jenis_kelamin;
  }

  return hasil;
}

function responseJSON(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
