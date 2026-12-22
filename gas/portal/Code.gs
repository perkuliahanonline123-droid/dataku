// ==========================================
// FUNGSI UTAMA (API ROUTER & GLOBAL CACHE)
// ==========================================
const SANDI_ADMIN = 'hakim.92';
const SHEET_ADMIN_APLIKASI = 'Admin Aplikasi';
const ZONA_WAKTU = 'Asia/Jakarta';

function versiBaru_() {
  return String(new Date().getTime()) + '_' + Math.floor(Math.random() * 10000);
}

/** Timestamp modifikasi file Spreadsheet (0 bila gagal / tidak tersedia). */
function tsFile_(fileId) {
  if (!fileId) return 0;
  try { return DriveApp.getFileById(fileId).getLastUpdated().getTime() || 0; } catch (e) { return 0; }
}

/** Gabungan timestamp spreadsheet yang dibaca endpoint ini (bound + database akademik). */
function tsSpreadsheetGabungan_() {
  var idAktif = '';
  try { var ss = SpreadsheetApp.getActiveSpreadsheet(); if (ss) idAktif = ss.getId(); } catch (e) {}
  var ts1 = tsFile_(idAktif);
  var ts2 = tsFile_(ID_DATABASE_AKADEMIK);
  if (!ts1 && !ts2) return '';
  return ts1 + ':' + ts2;
}

function doGet(e) {
  // Mencegah error jika diakses tanpa parameter
  if (!e || !e.parameter || !e.parameter.action) {
    return ContentService.createTextOutput(JSON.stringify({
      status: "error", 
      message: "Parameter 'action' wajib diisi. Contoh: ?action=ambilDataSPMB"
    })).setMimeType(ContentService.MimeType.JSON);
  }

  var action = e.parameter.action;
  var forceRefresh = e.parameter.forceRefresh === "true"; // Gunakan parameter &forceRefresh=true dari HTML
  var response = {};

  var scriptProps = PropertiesService.getScriptProperties();
  var scriptCache = CacheService.getScriptCache();
  var DAFTAR_KEY_CACHE = [
    "CACHE_DAFTAR_SHEET",
    "CACHE_SEMUA_UJIAN",
    "CACHE_SEMUA_PENGUMUMAN",
    "CACHE_SPMB",
    "CACHE_TIMER"
  ];

  // Ambil versi cache global saat ini
  var currentVersion = scriptProps.getProperty("GLOBAL_CACHE_VERSION");
  if (!currentVersion) {
    currentVersion = versiBaru_();
    scriptProps.setProperty("GLOBAL_CACHE_VERSION", currentVersion);
  }

  // Deteksi otomatis perubahan data di Spreadsheet (tanpa perlu trigger manual):
  // bila file Spreadsheet berubah, versi global diubah sehingga SEMUA perangkat memuat data baru.
  var tsSekarang = tsSpreadsheetGabungan_();
  if (tsSekarang !== '') {
    var tsLama = scriptProps.getProperty("LAST_SPREADSHEET_TS");
    if (!tsLama) {
      scriptProps.setProperty("LAST_SPREADSHEET_TS", tsSekarang);
    } else if (tsLama !== tsSekarang) {
      scriptProps.setProperty("LAST_SPREADSHEET_TS", tsSekarang);
      currentVersion = versiBaru_();
      scriptProps.setProperty("GLOBAL_CACHE_VERSION", currentVersion);
      scriptCache.removeAll(DAFTAR_KEY_CACHE);
    }
  }

  // Endpoint versi khusus Hasil Lomba (refresh semua perangkat + ikut perubahan data portal)
  if (action === 'cek_versi_lomba') {
    var versiLomba = scriptProps.getProperty('GLOBAL_LOMBA_VERSION');
    if (!versiLomba) {
      versiLomba = versiBaru_();
      scriptProps.setProperty('GLOBAL_LOMBA_VERSION', versiLomba);
    }
    if (e.parameter.forceRefresh === 'true') {
      versiLomba = versiBaru_();
      scriptProps.setProperty('GLOBAL_LOMBA_VERSION', versiLomba);
    }
    return ContentService.createTextOutput(JSON.stringify({
      status: 'success',
      cacheVersion: versiLomba + '|' + currentVersion
    })).setMimeType(ContentService.MimeType.JSON);
  }

  // 1. ENDPOINT RINGAN UNTUK CEK VERSI DARI SEMUA PERANGKAT
  if (action === "cek_versi") {
    return ContentService.createTextOutput(JSON.stringify({
      status: "success",
      cacheVersion: currentVersion
    })).setMimeType(ContentService.MimeType.JSON);
  }

  // 2. JIKA TOMBOL PERBARUI DATA DIKLIK DI SALAH SATU PERANGKAT
  if (forceRefresh) {
    currentVersion = versiBaru_();
    scriptProps.setProperty("GLOBAL_CACHE_VERSION", currentVersion); // Perbarui versi untuk SEMUA perangkat
    scriptCache.removeAll(DAFTAR_KEY_CACHE); // Bersihkan seluruh cache lama di server
    if (tsSekarang !== '') scriptProps.setProperty("LAST_SPREADSHEET_TS", tsSekarang);
  }

  try {
    // Routing berdasarkan aksi yang diminta
    if (action === 'getDaftarSheet') {
      var dataSheet = ambilAtauSimpanCache(scriptCache, "CACHE_DAFTAR_SHEET", forceRefresh, function() {
        return getDaftarSheet();
      });
      response = { status: "success", cacheVersion: currentVersion, data: dataSheet };
    } 
    else if (action === 'ambilDataSertifikat') {
      response = { status: "success", cacheVersion: currentVersion, data: ambilDataSertifikat(e.parameter.sheet, e.parameter.keyword) };
    } 
    else if (action === 'ambilSemuaDataUjian') {
      var dataUjian = ambilAtauSimpanCache(scriptCache, "CACHE_SEMUA_UJIAN", forceRefresh, function() {
        return ambilSemuaDataUjian();
      });
      response = { status: "success", cacheVersion: currentVersion, data: dataUjian };
    } 
    else if (action === 'ambilDataPengumuman') {
      response = { status: "success", cacheVersion: currentVersion, data: ambilDataPengumuman(e.parameter.keyword) };
    } 
    else if (action === 'ambilSemuaDataPengumuman') {
      var dataPengumuman = ambilAtauSimpanCache(scriptCache, "CACHE_SEMUA_PENGUMUMAN", forceRefresh, function() {
        return ambilSemuaDataPengumuman();
      });
      response = { status: "success", cacheVersion: currentVersion, data: dataPengumuman };
    } 
    else if (action === 'ambilDataSPMB') {
      var dataSPMB = ambilAtauSimpanCache(scriptCache, "CACHE_SPMB", forceRefresh, function() {
        return ambilDataSPMB();
      });
      response = { status: "success", cacheVersion: currentVersion, data: dataSPMB };
    } 
    else if (action === 'ambilDataTimer') {
      var dataTimer = ambilAtauSimpanCache(scriptCache, "CACHE_TIMER", forceRefresh, function() {
        return ambilDataTimer();
      });
      response = { status: "success", cacheVersion: currentVersion, data: dataTimer };
    }
    else if (action === 'ubahLink') {
      response = { status: "success", cacheVersion: currentVersion, message: ubahLinkKeDirectDownload() };
    } 
    else {
      response = { status: "error", message: "Action '" + action + "' tidak dikenali." };
    }
  } catch (error) {
    response = { status: "error", message: error.toString() };
  }

  return ContentService.createTextOutput(JSON.stringify(response))
    .setMimeType(ContentService.MimeType.JSON);
}

// ==========================================
// [BARU] ADMIN — JADWAL BUKA/TUTUP PORTAL UJIAN (sheet "Admin Aplikasi")
// ==========================================
function doPost(e) {
  try {
    var body = {};
    try { body = JSON.parse((e && e.postData && e.postData.contents) || '{}'); }
    catch (err) { return teksJSON_({ status: 'error', message: 'Format data tidak valid.' }); }

    var action = String(body.action || '');
    if (action === 'adminInfo')   return teksJSON_(adminInfoJadwal_(body));
    if (action === 'adminUpdate') return teksJSON_(adminUpdateJadwal_(body));
    return teksJSON_({ status: 'error', message: 'Action tidak dikenali.' });
  } catch (error) {
    return teksJSON_({ status: 'error', message: error.toString() });
  }
}

function teksJSON_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function sheetAdminAplikasi_() {
  var ss = SpreadsheetApp.openById(ID_DATABASE_AKADEMIK);
  var sh = ss.getSheetByName(SHEET_ADMIN_APLIKASI);
  if (!sh) {
    sh = ss.insertSheet(SHEET_ADMIN_APLIKASI);
    sh.getRange(1, 1, 1, 2).setValues([['Buka', 'Tutup']]).setFontWeight('bold');
  }
  return sh;
}

var BULAN_INDO_JADWAL = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

/** Nilai sel (Date / teks Indonesia / ISO / dd/mm/yyyy) → 'yyyy-MM-dd' ('' bila kosong). */
function tanggalKeISO_(nilai) {
  if (nilai instanceof Date) {
    return isNaN(nilai.getTime()) ? '' : Utilities.formatDate(nilai, ZONA_WAKTU, 'yyyy-MM-dd');
  }
  var s = String(nilai === null || nilai === undefined ? '' : nilai).trim();
  if (s === '') return '';
  var m = s.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/);
  if (m) {
    for (var i = 0; i < BULAN_INDO_JADWAL.length; i++) {
      if (BULAN_INDO_JADWAL[i].toLowerCase() === m[2].toLowerCase()) {
        return m[3] + '-' + ('0' + (i + 1)).slice(-2) + '-' + ('0' + m[1]).slice(-2);
      }
    }
  }
  m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  var d = new Date(s);
  if (!isNaN(d.getTime())) return Utilities.formatDate(d, ZONA_WAKTU, 'yyyy-MM-dd');
  return '';
}

/** 'yyyy-MM-dd' → '14 Januari 2027' (format yang dibaca halaman exam.html). */
function tanggalISOkeIndo_(iso) {
  var m = String(iso || '').match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!m) return '';
  return Number(m[3]) + ' ' + BULAN_INDO_JADWAL[Number(m[2]) - 1] + ' ' + m[1];
}

function resetCacheGlobal_() {
  var scriptProps = PropertiesService.getScriptProperties();
  var scriptCache = CacheService.getScriptCache();
  scriptProps.setProperty("GLOBAL_CACHE_VERSION", versiBaru_());
  scriptCache.removeAll([
    "CACHE_DAFTAR_SHEET", "CACHE_SEMUA_UJIAN",
    "CACHE_SEMUA_PENGUMUMAN", "CACHE_SPMB", "CACHE_TIMER"
  ]);
  var ts = tsSpreadsheetGabungan_();
  if (ts !== '') scriptProps.setProperty("LAST_SPREADSHEET_TS", ts);
}

function adminInfoJadwal_(body) {
  if (String((body && body.sandi) || '') !== SANDI_ADMIN) {
    return { status: 'error', code: 'AKSES', message: 'Sandi admin salah.' };
  }
  var sh = sheetAdminAplikasi_();
  var vals = sh.getRange(2, 1, 1, 2).getDisplayValues()[0];
  return {
    status: 'success',
    data: {
      buka: tanggalKeISO_(vals[0]),
      tutup: tanggalKeISO_(vals[1]),
      bukaTeks: String(vals[0] || ''),
      tutupTeks: String(vals[1] || '')
    }
  };
}

function adminUpdateJadwal_(body) {
  if (String((body && body.sandi) || '') !== SANDI_ADMIN) {
    return { status: 'error', code: 'AKSES', message: 'Sandi admin salah.' };
  }
  var buka = String((body && body.buka) || '').trim();
  var tutup = String((body && body.tutup) || '').trim();
  var pola = /^\d{4}-\d{2}-\d{2}$/;
  if (!pola.test(buka) || !pola.test(tutup)) {
    return { status: 'error', code: 'VALIDASI', message: 'Tanggal buka dan tutup wajib diisi (format tanggal).' };
  }
  if (buka > tutup) {
    return { status: 'error', code: 'VALIDASI', message: 'Tanggal tutup harus sama atau setelah tanggal buka.' };
  }
  var sh = sheetAdminAplikasi_();
  sh.getRange(2, 1, 1, 2).setValues([[tanggalISOkeIndo_(buka), tanggalISOkeIndo_(tutup)]]);
  resetCacheGlobal_();
  return adminInfoJadwal_(body);
}

// ==========================================
// FUNGSI PEMBANTU CACHE & TRIGGER OTOMATIS
// ==========================================
function ambilAtauSimpanCache(scriptCache, cacheKey, forceRefresh, fetchCallback) {
  if (!forceRefresh) {
    var cached = scriptCache.get(cacheKey);
    if (cached) {
      try {
        return JSON.parse(cached);
      } catch (e) {}
    }
  }
  var freshData = fetchCallback();
  try {
    scriptCache.put(cacheKey, JSON.stringify(freshData), 21600);
  } catch (e) {}
  return freshData;
}

// [BARU] Jika Anda mengetik/mengubah data langsung di Spreadsheet, 
// fungsi ini akan mereset versi global otomatis untuk semua perangkat.
function onEdit(e) {
  resetCacheGlobal_();
}

// ==========================================
// KODE UNTUK HALAMAN SERTIFIKAT (DB INTERNAL)
// ==========================================
function getDaftarSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheets = ss.getSheets();
  var daftarNamaSheet = [];
  
  for (var i = 0; i < sheets.length; i++) {
    var namaSheet = sheets[i].getName();
    if (namaSheet !== "Database") {
      daftarNamaSheet.push(namaSheet);
    }
  }
  return daftarNamaSheet;
}

function ambilDataSertifikat(namaSheetTarget, kataKunci) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(namaSheetTarget);
  
  if (!sheet) return [];
  if (!kataKunci || kataKunci.toString().trim() === "") return []; 
  
  var data = sheet.getDataRange().getDisplayValues();
  data.shift(); 
  
  var keywordKecil = kataKunci.toString().toLowerCase().trim();
  
  return data.filter(function(row) {
    var namaPeserta = row[1] ? row[1].toString().toLowerCase() : ""; 
    return namaPeserta.indexOf(keywordKecil) !== -1;
  });
}

function ubahLinkKeDirectDownload() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("SERTIFIKAT");
  if (!sheet) return "Error: Sheet 'SERTIFIKAT' tidak ditemukan.";
  
  var data = sheet.getDataRange().getValues();
  var jumlahDiubah = 0;
  
  for (var i = 1; i < data.length; i++) {
    var linkBawaan = data[i][2]; 
    if (linkBawaan !== "" && linkBawaan.indexOf("/file/d/") !== -1) {
      var match = linkBawaan.match(/[-\w]{25,}/); 
      if (match) {
        var fileId = match[0];
        var linkDownload = "https://drive.google.com/uc?export=download&id=" + fileId;
        sheet.getRange(i + 1, 3).setValue(linkDownload);
        jumlahDiubah++;
      }
    }
  }
  return jumlahDiubah > 0 ? "Selesai! Berhasil mengubah " + jumlahDiubah + " link." : "Tidak ada link bawaan Drive yang perlu diubah.";
}

// ==========================================
// KODE UNTUK DB EKSTERNAL
// ==========================================
var ID_DATABASE_AKADEMIK = '1850L0U9iiZoXXnVPM_-07uLc-q1rZfBnMBnXTl5E8T0';

function ambilSemuaDataUjian() {
  var ss = SpreadsheetApp.openById(ID_DATABASE_AKADEMIK);
  var sheet = ss.getSheetByName("Link Ujian");
  if (!sheet) return [];
  var data = sheet.getDataRange().getDisplayValues();
  data.shift();
  return data;
}

function ambilDataPengumuman(kataKunci) {
  if (!kataKunci || kataKunci.toString().trim() === "") return []; 
  var ss = SpreadsheetApp.openById(ID_DATABASE_AKADEMIK);
  var sheet = ss.getSheetByName("Nilai Ujian"); 
  if (!sheet) return [];
  var data = sheet.getDataRange().getDisplayValues();
  data.shift(); 
  
  var keywordKecil = kataKunci.toString().toLowerCase().trim();
  return data.filter(function(row) {
    var val1 = row[1] ? row[1].toString().toLowerCase() : ""; 
    var val2 = row[2] ? row[2].toString().toLowerCase() : ""; 
    return val1.indexOf(keywordKecil) !== -1 || val2.indexOf(keywordKecil) !== -1;
  });
}

function ambilSemuaDataPengumuman() {
  var ss = SpreadsheetApp.openById(ID_DATABASE_AKADEMIK);
  var sheet = ss.getSheetByName("Pengumuman"); 
  if (!sheet) return [];
  var data = sheet.getDataRange().getDisplayValues();
  data.shift(); 
  return data;
}

function ambilDataSPMB() {
  var ss = SpreadsheetApp.openById(ID_DATABASE_AKADEMIK); 
  var sheet = ss.getSheetByName("SPMB"); 
  if (!sheet) return [];
  return sheet.getDataRange().getDisplayValues(); 
}

function ambilDataTimer() {
  var ss = SpreadsheetApp.openById(ID_DATABASE_AKADEMIK);
  var sheet = ss.getSheetByName("Admin Aplikasi"); 
  
  if (!sheet) return [];
  
  var lastRow = sheet.getLastRow();
  if (lastRow < 1) return [];
  
  var data = sheet.getRange("A1:B" + lastRow).getDisplayValues();
  return data;
}
