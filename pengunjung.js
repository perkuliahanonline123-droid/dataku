/*!
 * Penghitung pengunjung Dataku
 * Dipasang di semua halaman lewat <script src="/pengunjung.js" defer></script>.
 * Mengirim 1 kunjungan ke Apps Script (gas/pengunjung/Code.gs) lalu menampilkan
 * "N pengunjung" secara inline di bagian footer (tidak melayang di atas konten,
 * dan disembunyikan saat dicetak / disimpan sebagai PDF).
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
        // spasi antara ikon dan teks
        teks.style.marginLeft = '0.35em';

        var footer = document.querySelector('footer');
        if (footer) {
            // Inline di dalam footer yang sudah ada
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

    function mulai() {
        if (!document.body) return;
        var b = buatElemen();

        var url = API + '?action=catat&baru=' + (baru ? '1' : '0') + '&t=' + Date.now();
        fetch(url, { cache: 'no-store', redirect: 'follow' })
            .then(function (r) { return r.json(); })
            .then(function (res) {
                if (res && res.status === 'success') {
                    b.teks.textContent = formatAngka(res.pengunjung) + ' pengunjung';
                    b.el.title = 'Total kunjungan: ' + formatAngka(res.kunjungan);
                } else {
                    hapus();
                }
            })
            .catch(function () {
                hapus();
            });

        function hapus() {
            var pemisah = b.el.previousElementSibling;
            if (pemisah && pemisah.getAttribute('aria-hidden') === 'true') pemisah.remove();
            b.el.remove();
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', mulai);
    } else {
        mulai();
    }
})();
