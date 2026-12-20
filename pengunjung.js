/*!
 * Penghitung pengunjung Dataku
 * Dipasang di semua halaman lewat <script src="/pengunjung.js" defer></script>.
 * Mengirim 1 kunjungan ke Apps Script (gas/pengunjung/Code.gs) lalu menampilkan
 * badge kecil "N pengunjung" di kanan bawah.
 */
(function () {
    'use strict';

    var API = 'https://script.google.com/macros/s/AKfycbxYugRvItKPQiYF8AOP1VRZps0sgpjavSMqbDtwILb52OmhdCXIU9lsedjW4PbQ8hS1sQ/exec';
    var KUNCI_LOKAL = 'dataku_pengunjung_v1';

    // Tentukan apakah browser ini pengunjung baru (belum punya penanda lokal)
    var baru = false;
    try {
        if (!localStorage.getItem(KUNCI_LOKAL)) {
            localStorage.setItem(KUNCI_LOKAL, String(Date.now()) + '-' + Math.random().toString(36).slice(2, 10));
            baru = true;
        }
    } catch (e) {
        // localStorage diblokir (mode privat ketat): anggap kunjungan biasa, jangan dihitung unik
        baru = false;
    }

    function formatAngka(n) {
        try { return Number(n).toLocaleString('id-ID'); } catch (e) { return String(n); }
    }

    function buatBadge() {
        var el = document.createElement('div');
        el.id = 'datakuVisitorBadge';
        el.setAttribute('role', 'status');
        el.setAttribute('aria-live', 'polite');
        el.style.cssText = [
            'position:fixed', 'right:14px', 'z-index:55',
            'display:inline-flex', 'align-items:center', 'gap:7px',
            'padding:7px 12px', 'border-radius:999px',
            'background:#FFFFFF', 'color:#68131A',
            'border:1px solid #E2D8C9',
            'box-shadow:0 6px 18px rgba(104,19,26,.10)',
            'font:600 12px/1.2 Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif',
            'letter-spacing:.01em', 'opacity:0', 'transition:opacity .3s ease',
            'pointer-events:auto', 'user-select:none', '-webkit-user-select:none'
        ].join(';');

        // Hindari menutupi bottom-nav di halaman yang punya navigasi bawah
        var adaBottomNav = !!document.querySelector('.bottom-nav');
        el.style.bottom = (adaBottomNav ? '86px' : '14px');

        el.innerHTML =
            '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#9A6B21" ' +
            'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex:0 0 auto">' +
            '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12z"></path>' +
            '<circle cx="12" cy="12" r="3"></circle></svg>' +
            '<span data-visitor-text>… pengunjung</span>';

        document.body.appendChild(el);
        return el;
    }

    function mulai() {
        if (!document.body) return;
        var badge = buatBadge();
        var teks = badge.querySelector('[data-visitor-text]');

        var url = API + '?action=catat&baru=' + (baru ? '1' : '0') + '&t=' + Date.now();
        fetch(url, { cache: 'no-store', redirect: 'follow' })
            .then(function (r) { return r.json(); })
            .then(function (res) {
                if (res && res.status === 'success') {
                    teks.textContent = formatAngka(res.pengunjung) + ' pengunjung';
                    badge.title = 'Total kunjungan: ' + formatAngka(res.kunjungan);
                    badge.style.opacity = '0.95';
                } else {
                    badge.remove();
                }
            })
            .catch(function () {
                badge.remove();
            });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', mulai);
    } else {
        mulai();
    }
})();
