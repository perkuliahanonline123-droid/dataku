/**
 * ============================================================
 *  HASIL LOMBA — Peringkat & Hasil Lomba
 *  Google Apps Script (bound ke Spreadsheet) → deploy Web App
 *
 *  Sheet:
 *   - "Waktu Lomba"  : A2 = waktu mulai, B2 = waktu akhir (HH:mm:ss)
 *   - "Jawaban Lomba": data peserta; G2 = nama lomba
 *
 *  Endpoint:
 *    GET ?action=ambilHasilLomba                  → data peringkat + cacheVersion
 *    GET ?action=cek_versi                       → {status, cacheVersion}
 *    GET ?action=ambilHasilLomba&forceRefresh=true → perbarui versi global + bersihkan cache server
 *
 *  Cache global: perubahan Spreadsheet terdeteksi otomatis lewat timestamp file,
 *  sehingga versi berubah dan semua perangkat memuat data terbaru.
 * ============================================================
 */

const CACHE_DATA_KEYS = ['CACHE_HASIL_LOMBA_V1'];

function versiBaru_() {
  return String(new Date().getTime()) + '_' + Math.floor(Math.random() * 10000);
}

function idSpreadsheet_() {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    return ss ? ss.getId() : '';
  } catch (e) { return ''; }
}

function tsSpreadsheet_() {
  var id = idSpreadsheet_();
  if (!id) return '';
  try { return String(DriveApp.getFileById(id).getLastUpdated().getTime() || ''); }
  catch (e) { return ''; }
}

function hapusCacheData_() {
  try { CacheService.getScriptCache().removeAll(CACHE_DATA_KEYS); } catch (e) { /* abaikan */ }
}

function tandaiSheetTerbaru_() {
  try {
    var ts = tsSpreadsheet_();
    if (ts) PropertiesService.getScriptProperties().setProperty('LAST_SHEET_TS', ts);
  } catch (e) { /* abaikan */ }
}

function resetCacheGlobal_() {
  var props = PropertiesService.getScriptProperties();
  props.setProperty('GLOBAL_CACHE_VERSION', versiBaru_());
  hapusCacheData_();
  tandaiSheetTerbaru_();
}

/** Versi cache global; otomatis berubah bila Spreadsheet diedit. forceRefresh = tombol refresh. */
function versiCacheGlobal_(forceRefresh, cekSheet) {
  var props = PropertiesService.getScriptProperties();
  var versi = props.getProperty('GLOBAL_CACHE_VERSION');
  if (!versi) {
    versi = versiBaru_();
    props.setProperty('GLOBAL_CACHE_VERSION', versi);
  }
  if (forceRefresh) {
    versi = versiBaru_();
    props.setProperty('GLOBAL_CACHE_VERSION', versi);
    tandaiSheetTerbaru_();
    hapusCacheData_();
    return versi;
  }
  if (!cekSheet) return versi;
  var ts = tsSpreadsheet_();
  if (ts) {
    var tsLama = props.getProperty('LAST_SHEET_TS') || '';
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

function doGet(e) {
  try {
    var action = (e && e.parameter && e.parameter.action) || 'ambilHasilLomba';
    var forceRefresh = !!(e && e.parameter && e.parameter.forceRefresh === 'true');
    var cekSheet = (action === 'cek_versi' || action === 'ambilHasilLomba');
    var versi = versiCacheGlobal_(forceRefresh, cekSheet);

    if (action === 'cek_versi') {
      return ContentService.createTextOutput(JSON.stringify({
        status: 'success',
        cacheVersion: versi
      })).setMimeType(ContentService.MimeType.JSON);
    }

    var hasil = ambilAtauSimpanCache_(forceRefresh, function () {
      return hitungHasilLomba_();
    });
    if (hasil && hasil.status === 'success') hasil.cacheVersion = versi;
    return ContentService.createTextOutput(JSON.stringify(hasil))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (error) {
    return ContentService.createTextOutput(JSON.stringify({
      status: 'error',
      message: error.toString()
    })).setMimeType(ContentService.MimeType.JSON);
  }
}

function ambilAtauSimpanCache_(forceRefresh, fetchCallback) {
  var cache = CacheService.getScriptCache();
  if (!forceRefresh) {
    try {
      var cached = cache.get('CACHE_HASIL_LOMBA_V1');
      if (cached) return JSON.parse(cached);
    } catch (e) { /* baca ulang dari sheet */ }
  }
  var fresh = fetchCallback();
  try {
    if (fresh && fresh.status === 'success') {
      cache.put('CACHE_HASIL_LOMBA_V1', JSON.stringify(fresh), 21600);
    }
  } catch (e) { /* abaikan */ }
  return fresh;
}

function hitungHasilLomba_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var timezone = ss.getSpreadsheetTimeZone();

  // Ambil Data Waktu Lomba
  var sheetWaktu = ss.getSheetByName("Waktu Lomba");
  var waktuAwalStr = sheetWaktu.getRange("A2").getDisplayValue();
  var waktuAkhirStr = sheetWaktu.getRange("B2").getDisplayValue();

  var startSec = timeToSeconds(waktuAwalStr);
  var endSec = timeToSeconds(waktuAkhirStr);

  // Ambil Data Jawaban
  var sheetJawaban = ss.getSheetByName("Jawaban Lomba");
  var dataRange = sheetJawaban.getDataRange().getValues();

  // Ambil Nama Lomba dari Kolom G2 (Pastikan ada isinya, jika kosong beri default)
  var namaLomba = sheetJawaban.getRange("G2").getDisplayValue();
  if (!namaLomba || namaLomba === "") {
    namaLomba = "Peringkat & Hasil Lomba";
  }

  var pesertaValid = [];
  var pesertaTelat = [];

  // Mulai dari baris 2 (index 1)
  for (var i = 1; i < dataRange.length; i++) {
    var row = dataRange[i];
    if (!row[0] || !row[1]) continue;

    var timestamp = row[0];
    var waktuSubmitStr = Utilities.formatDate(new Date(timestamp), timezone, "HH:mm:ss");
    var submitSec = timeToSeconds(waktuSubmitStr);

    // Syarat 1: Tidak boleh lebih awal
    if (submitSec < startSec) {
      continue;
    }

    var skorRaw = row[2].toString();
    var skor = parseInt(skorRaw.split('/')[0].trim());
    if (isNaN(skor)) skor = 0;

    var durationSec = submitSec - startSec;
    var dH = Math.floor(durationSec / 3600);
    var dM = Math.floor((durationSec % 3600) / 60);
    var dS = durationSec % 60;
    var durasiPengerjaan = (dH > 0 ? dH + " Jam " : "") + dM + " Menit " + dS + " Detik";

    // UPDATE PREDIKAT (Sesuai Permintaan)
    var predikat = "";
    if (skor >= 90) predikat = "Mumtaz";
    else if (skor >= 80) predikat = "Jayyid Jiddan";
    else if (skor >= 70) predikat = "Jayyid";
    else if (skor >= 60) predikat = "Maqbul";
    else predikat = "-";

    var peserta = {
      nama_lengkap: row[3],
      asal: row[4],
      skor: skor,
      predikat: predikat,
      waktu_submit: waktuSubmitStr,
      durasi_text: durasiPengerjaan,
      durasi_sec: durationSec
    };

    if (submitSec > endSec) {
      pesertaTelat.push(peserta);
    } else {
      pesertaValid.push(peserta);
    }
  }

  pesertaValid.sort(function (a, b) {
    if (b.skor !== a.skor) return b.skor - a.skor;
    return a.durasi_sec - b.durasi_sec;
  });

  pesertaTelat.sort(function (a, b) {
    if (b.skor !== a.skor) return b.skor - a.skor;
    return a.durasi_sec - b.durasi_sec;
  });

  var finalData = pesertaValid.concat(pesertaTelat);

  var hasil = finalData.map(function (p, index) {
    return {
      no: index + 1,
      nama_lengkap: p.nama_lengkap,
      asal: p.asal,
      skor: p.skor,
      predikat: p.predikat,
      waktu_submit: p.waktu_submit,
      durasi_pengerjaan: p.durasi_text,
      peringkat: index + 1,
      status: (index < pesertaValid.length) ? "Tepat Waktu" : "Terlambat"
    };
  });

  return {
    status: "success",
    nama_lomba: namaLomba,
    data: hasil
  };
}

function timeToSeconds(timeStr) {
  var parts = timeStr.split(':');
  var h = parseInt(parts[0]) || 0;
  var m = parseInt(parts[1]) || 0;
  var s = parseInt(parts[2]) || 0;
  return (h * 3600) + (m * 60) + s;
}

/** Trigger (bila dipasang) untuk menginvalidasi cache saat Spreadsheet diedit manual. */
function onEdit(e) { resetCacheGlobal_(); }
function onChange(e) { resetCacheGlobal_(); }
