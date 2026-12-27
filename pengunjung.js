/*!
 * Penghitung pengunjung Dataku — mengikuti penghitung pengunjung STAIIS.
 * Dipasang di semua halaman lewat <script src="/pengunjung.js" defer></script>.
 *
 * Sumber: Abacus (abacus.jasoncameron.dev)
 *   namespace : staiis
 *   key       : pengunjung  → ditambah (hit) setiap halaman dibuka
 *
 * Angka ditampilkan ringkas mengikuti notasi Indonesia (rb, jt, M, T),
 * memakai cache localStorage agar langsung tampil saat halaman dibuka.
 * Disembunyikan saat dicetak/PDF.
 */
(function () {
    'use strict';

    var ABACUS_URL = 'https://abacus.jasoncameron.dev/hit/staiis/pengunjung';
    var CACHE_KEY = 'staiis_visitor_count_v1';

    function formatAngka(value) {
        var n = Number(value);
        if (!isFinite(n)) return String(value);
        try {
            return new Intl.NumberFormat('id-ID', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
        } catch (e) {
            if (Math.abs(n) >= 1e12) return (n / 1e12).toFixed(1).replace(/\.0$/, '').replace('.', ',') + ' T';
            if (Math.abs(n) >= 1e9) return (n / 1e9).toFixed(1).replace(/\.0$/, '').replace('.', ',') + ' M';
            if (Math.abs(n) >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, '').replace('.', ',') + ' jt';
            if (Math.abs(n) >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, '').replace('.', ',') + ' rb';
            return n.toLocaleString('id-ID');
        }
    }

    function pastikanStyleCetak() {
        if (document.getElementById('datakuVisitorStyle')) return;
        var st = document.createElement('style');
        st.id = 'datakuVisitorStyle';
        st.textContent =
            // Aturan tata letak footer HANYA untuk layar; jangan sampai mengalahkan aturan cetak
            '@media screen{' +
                'footer.dataku-footer-visitor{display:flex !important;flex-wrap:nowrap !important;' +
                'align-items:center !important;justify-content:center !important;white-space:nowrap !important;gap:0 !important}' +
                'footer.dataku-footer-visitor .dataku-visitor-sep{margin:0 6px;opacity:.55}' +
            '}' +
            '@media screen and (max-width:480px){footer.dataku-footer-visitor{font-size:11px !important}}' +
            '@media print{' +
                '#datakuVisitorBadge,footer.dataku-footer-visitor,footer.dataku-footer-visitor .dataku-visitor-sep{display:none !important}' +
            '}';
        document.head.appendChild(st);
    }

    function ikonMata() {
        return '<svg aria-hidden="true" width="1.15em" height="1.15em" viewBox="0 0 24 24" fill="none" ' +
            'stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex:0 0 auto">' +
            '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z"></path>' +
            '<circle cx="12" cy="12" r="3"></circle></svg>';
    }

    function buatElemen() {
        pastikanStyleCetak();
        var el = document.createElement('span');
        el.id = 'datakuVisitorBadge';
        el.setAttribute('role', 'status');
        el.setAttribute('aria-live', 'polite');
        el.setAttribute('aria-label', 'Jumlah pengunjung');
        el.innerHTML = ikonMata() + ' <span data-visitor-text>… pengunjung</span>';
        var teks = el.querySelector('[data-visitor-text]');

        var footer = document.querySelector('footer');
        if (footer) {
            // Satu baris dengan teks footer: teks di kiri, badge di samping kanannya
            footer.classList.add('dataku-footer-visitor');
            el.style.cssText = 'display:inline-flex;align-items:center;gap:5px;line-height:1.4;' +
                'white-space:nowrap;flex:0 0 auto;opacity:.8;';
            var pemisah = document.createElement('span');
            pemisah.setAttribute('aria-hidden', 'true');
            pemisah.className = 'dataku-visitor-sep';
            pemisah.textContent = '·';
            footer.appendChild(pemisah);
            footer.appendChild(el);
        } else {
            // Halaman tanpa footer (scanktp): blok kecil rata kanan, di akhir konten
            el.style.cssText = 'display:flex;align-items:center;justify-content:flex-end;gap:5px;' +
                'box-sizing:border-box;padding:18px 20px 24px;color:#8a807c;opacity:.8;' +
                'font:600 11.5px/1.4 Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;' +
                'white-space:nowrap;';
            document.body.appendChild(el);
        }
        return { el: el, teks: teks };
    }

    function mulai() {
        if (!document.body) return;
        var b = buatElemen();

        // Tampilkan angka dari cache lokal lebih dulu (seperti di STAIIS)
        try {
            var cached = localStorage.getItem(CACHE_KEY);
            if (cached) b.teks.textContent = formatAngka(cached) + ' pengunjung';
        } catch (e) { /* localStorage diblokir: abaikan */ }

        fetch(ABACUS_URL, { cache: 'no-store' })
            .then(function (r) {
                if (!r.ok) throw new Error('http ' + r.status);
                return r.json();
            })
            .then(function (d) {
                if (d && typeof d.value === 'number') {
                    b.teks.textContent = formatAngka(d.value) + ' pengunjung';
                    try { localStorage.setItem(CACHE_KEY, String(d.value)); } catch (e) { /* abaikan */ }
                }
            })
            .catch(function () {
                if (!b.teks.textContent || b.teks.textContent === '… pengunjung') {
                    b.teks.textContent = '— pengunjung';
                }
            });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', mulai);
    } else {
        mulai();
    }
})();
