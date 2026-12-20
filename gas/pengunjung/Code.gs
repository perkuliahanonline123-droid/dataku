/**
 * ============================================================
 *  PENGHITUNG PENGUNJUNG — Dataku
 *  Google Apps Script (standalone) → deploy sebagai Web App
 *
 *  Deploy: Execute as = Me, Who has access = Anyone
 *  Tidak perlu spreadsheet. Angka disimpan di Script Properties.
 *
 *  Endpoint (GET):
 *    ?action=catat&baru=1   → tambah kunjungan + pengunjung unik (browser baru), balas angka terbaru
 *    ?action=catat&baru=0   → tambah kunjungan saja (pengunjung sudah pernah ke sini)
 *    ?action=lihat          → lihat angka tanpa menambah
 *
 *  Balasan JSON: { status: "success", pengunjung: 12, kunjungan: 34 }
 * ============================================================
 */

const PROP_KUNJUNGAN  = 'KUNJUNGAN';   // total halaman dibuka
const PROP_PENGUNJUNG = 'PENGUNJUNG';  // pengunjung unik (per browser)

function doGet(e) {
  try {
    const p = (e && e.parameter) || {};
    const aksi = String(p.action || 'catat');
    if (aksi === 'lihat') return json_(baca_());
    return json_(catat_(String(p.baru || '0') === '1'));
  } catch (err) {
    return json_({ status: 'error', message: String(err) });
  }
}

function catat_(baru) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const props = PropertiesService.getScriptProperties();
    let kunjungan  = Math.max(0, Number(props.getProperty(PROP_KUNJUNGAN)) || 0);
    let pengunjung = Math.max(0, Number(props.getProperty(PROP_PENGUNJUNG)) || 0);

    kunjungan += 1;
    if (baru) pengunjung += 1;

    props.setProperty(PROP_KUNJUNGAN, String(kunjungan));
    props.setProperty(PROP_PENGUNJUNG, String(pengunjung));

    return { status: 'success', pengunjung: pengunjung, kunjungan: kunjungan };
  } finally {
    lock.releaseLock();
  }
}

function baca_() {
  const props = PropertiesService.getScriptProperties();
  return {
    status: 'success',
    pengunjung: Math.max(0, Number(props.getProperty(PROP_PENGUNJUNG)) || 0),
    kunjungan: Math.max(0, Number(props.getProperty(PROP_KUNJUNGAN)) || 0),
  };
}

/** Untuk mereset angka (jalankan manual dari editor bila perlu). */
function resetPenghitung() {
  const props = PropertiesService.getScriptProperties();
  props.deleteProperty(PROP_KUNJUNGAN);
  props.deleteProperty(PROP_PENGUNJUNG);
  Logger.log('Penghitung pengunjung direset.');
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
