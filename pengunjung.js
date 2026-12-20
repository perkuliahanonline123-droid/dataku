/*!
 * Penghitung pengunjung Dataku — memakai Abacus (abacus.jasoncameron.dev)
 * Dipasang di semua halaman lewat <script src="/pengunjung.js" defer></script>.
 *
 * Counter:
 *   namespace : dataku.vercel.app
 *   key       : pengunjung  → pengunjung unik (ditambah hanya saat browser baru)
 *               kunjungan   → total halaman dibuka (ditambah setiap kali)
 *
 * Ditampilkan secara inline di dalam footer, dan disembunyikan saat dicetak/PDF.
 */
(function () {
    'use strict';

    var BASE = 'https://abacus.jasoncameron.dev';
    var NS = 'dataku.vercel.app';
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

    function pastikanStyleCetak() {
        if (document.getElementById('datakuVisitorStyle')) return;
        var st = document.createElement('style');
        st.id = 'datakuVisitorStyle';
        st.textContent = '@media print{#datakuVisitorBadge{display:none !important}}';
        document.head.appendChild(st);
    }

    function ikonMata() {
        return '<svg aria-hidden="true" width="1.15em" height="1.15em" viewBox="0 0 24 24" fill="none" ' +
            'stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex:0 0 auto">' +
            '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12z"></path>' +
            '<circle cx="12" cy="12" r="3"></circle></svg>';
    }

    function buatElemen() {
        pastikanStyleCetak();
        var el = document.createElement('span');
        el.id = 'datakuVisitorBadge';
        el.setAttribute('role', 'status');
        el.setAttribute('aria-live', 'polite');
        el.innerHTML = ikonMata() + ' <span data-visitor-text>… pengunjung</span>';
        var teks = el.querySelector('[data-visitor-text]');
        teks.style.marginLeft = '0.35em';

        var footer = document.querySelector('footer');
        if (footer) {
            el.style.cssText = 'display:inline-flex;align-items:center;vertical-align:middle;white-space:nowrap;';
            var pemisah = document.createElement('span');
            pemisah.setAttribute('aria-hidden', 'true');
            pemisah.textContent = '·';
            pemisah.style.cssText = 'margin:0 6px;opacity:.55;';
            footer.appendChild(pemisah);
            footer.appendChild(el);
        } else {
            // Halaman tanpa footer (scanktp): blok kecil di akhir konten
            el.style.cssText = 'display:flex;align-items:center;justify-content:center;gap:2px;' +
                'padding:18px 12px 24px;color:#8a807c;' +
                'font:500 12.5px/1.4 Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;';
            document.body.appendChild(el);
        }
        return { el: el, teks: teks };
    }

    function ambilCounter(aksi, key) {
        // aksi: 'hit' (tambah 1) atau 'get' (baca saja)
        return fetch(BASE + '/' + aksi + '/' + NS + '/' + key, { cache: 'no-store' })
            .then(function (r) {
                // Kunci belum pernah dibuat → buat dengan hit
                if (aksi === 'get' && r.status === 404) {
                    return fetch(BASE + '/hit/' + NS + '/' + key, { cache: 'no-store' }).then(function (r2) { return r2.json(); });
                }
                return r.json();
            });
    }

    function mulai() {
        if (!document.body) return;
        var b = buatElemen();
        var gagal = false;

        // Pengunjung unik: hit hanya jika browser ini baru; selain itu cukup get
        var pPengunjung = ambilCounter(baru ? 'hit' : 'get', 'pengunjung');
        // Total kunjungan: selalu hit
        var pKunjungan = ambilCounter('hit', 'kunjungan');

        Promise.all([pPengunjung, pKunjungan])
            .then(function (hasil) {
                var d1 = hasil[0], d2 = hasil[1];
                if (d1 && typeof d1.value === 'number') {
                    b.teks.textContent = formatAngka(d1.value) + ' pengunjung';
                    if (d2 && typeof d2.value === 'number') {
                        b.el.title = 'Total kunjungan: ' + formatAngka(d2.value);
                    }
                    return;
                }
                gagal = true;
            })
            .catch(function () { gagal = true; })
            .then(function () {
                if (!gagal) return;
                var pemisah = b.el.previousElementSibling;
                if (pemisah && pemisah.getAttribute('aria-hidden') === 'true') pemisah.remove();
                b.el.remove();
            });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', mulai);
    } else {
        mulai();
    }
})();
