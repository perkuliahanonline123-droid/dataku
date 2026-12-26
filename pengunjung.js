/*!
 * Penghitung pengunjung Dataku — memakai Abacus (abacus.jasoncameron.dev)
 * Dipasang di semua halaman lewat <script src="/pengunjung.js" defer></script>.
 *
 * Counter:
 *   namespace : dataku.vercel.app
 *   key       : pengunjung  → pengunjung unik (ditambah hanya saat browser baru)
 *               kunjungan   → total halaman dibuka (ditambah setiap kali)
 *
 * Ditampilkan di samping kanan teks footer (satu baris), dan disembunyikan saat dicetak/PDF.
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
        var num = Number(n);
        if (!isFinite(num)) return String(n);
        var abs = Math.abs(num);
        if (abs < 1000) {
            try { return num.toLocaleString('id-ID'); } catch (e) { return String(num); }
        }
        var satuan = [
            { nilai: 1e12, akhiran: 'T' },
            { nilai: 1e9,  akhiran: 'B' },
            { nilai: 1e6,  akhiran: 'M' },
            { nilai: 1e3,  akhiran: 'K' }
        ];
        function angkaRingkas(v) {
            var bulat = Math.round(v * 10) / 10;
            try {
                return bulat.toLocaleString('id-ID', { maximumFractionDigits: 1 });
            } catch (e) { return String(bulat).replace('.', ','); }
        }
        for (var i = 0; i < satuan.length; i++) {
            if (abs >= satuan[i].nilai) {
                var nilai = num / satuan[i].nilai;
                var dibulatkan = Math.round(nilai * 10) / 10;
                // Jika hasil pembulatan mencapai 1000 (mis. 999.999), naikkan ke satuan berikutnya
                if (Math.abs(dibulatkan) >= 1000 && i > 0) {
                    return angkaRingkas(num / satuan[i - 1].nilai) + satuan[i - 1].akhiran;
                }
                return angkaRingkas(nilai) + satuan[i].akhiran;
            }
        }
        return String(num);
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

        var footer = document.querySelector('footer');
        if (footer) {
            // Satu baris dengan teks footer: teks di kiri, badge di samping kanannya
            footer.classList.add('dataku-footer-visitor');
            el.style.cssText = 'display:inline-flex;align-items:center;gap:5px;line-height:1.4;' +
                'white-space:nowrap;flex:0 0 auto;';
            var pemisah = document.createElement('span');
            pemisah.setAttribute('aria-hidden', 'true');
            pemisah.className = 'dataku-visitor-sep';
            pemisah.textContent = '·';
            footer.appendChild(pemisah);
            footer.appendChild(el);
        } else {
            // Halaman tanpa footer (scanktp): blok kecil rata kanan, di akhir konten
            el.style.cssText = 'display:flex;align-items:center;justify-content:flex-end;gap:5px;' +
                'box-sizing:border-box;padding:18px 20px 24px;color:#8a807c;' +
                'font:500 12.5px/1.4 Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;' +
                'white-space:nowrap;';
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
                if (pemisah && pemisah.className === 'dataku-visitor-sep') pemisah.remove();
                b.el.remove();
            });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', mulai);
    } else {
        mulai();
    }
})();
