/*!
 * Menu pintasan bersama Dataku.
 * - Desktop (>1100px): deretan tautan .nav-links di navbar.
 * - HP (<=1100px): tombol garis tiga (hamburger) di pojok kiri atas; menu
 *   tersembunyi dan hanya tampil saat tombol diklik (drawer dari kiri).
 * Daftar halaman: pintasan memakai URL folder tanpa .html; logo tetap ke /.
 */
(function () {
    'use strict';

    var MENU = [
        { file: '/hasillomba/',  label: 'Hasil Lomba', icon: 'fa-solid fa-trophy' },
        { file: '/sertifikat/',  label: 'Sertifikat',  icon: 'fa-solid fa-certificate' },
        { file: '/pengumuman/',  label: 'Pengumuman',  icon: 'fa-solid fa-bullhorn' },
        { file: '/spmb/',        label: 'Info SPMB',   icon: 'fa-solid fa-user-graduate' },
        { file: '/ikhtibar/',    label: 'Ikhtibar',    icon: 'fa-solid fa-file-alt' },
        { file: '/insya/',       label: "Insya'",      icon: 'fa-solid fa-feather-pointed' },
        { file: '/esai/',        label: 'Esai',        icon: 'fa-solid fa-pen-nib' },
        { file: '/uts-uas/',     label: 'UTS/UAS',     icon: 'fa-solid fa-clipboard-list' },
        { file: '/inputnilai/',  label: 'Input Nilai', icon: 'fa-solid fa-pen-to-square' },
        { file: '/scanktp/',     label: 'Scan KTP',    icon: 'fa-solid fa-id-card' }
    ];

    var halaman = location.pathname.replace(/\/index\.html$/i, '/').toLowerCase();
    if (halaman.charAt(halaman.length - 1) !== '/') halaman += '/';

    function pastikanFontAwesome() {
        if (document.querySelector('link[href*="font-awesome"]')) return;
        var l = document.createElement('link');
        l.rel = 'stylesheet';
        l.href = 'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css';
        document.head.appendChild(l);
    }

    function pastikanGaya() {
        if (document.getElementById('dataku-menu-style')) return;
        var st = document.createElement('style');
        st.id = 'dataku-menu-style';
        st.textContent = [
            /* Desktop: deretan tautan di navbar */
            '.nav-links{display:none !important;}',
            /* menu bawah lama tidak dipakai lagi */
            '.bottom-nav{display:none !important;}',
            /* Tombol garis tiga: di navbar kanan (menyesuaikan logo), hanya HP */
            '.dataku-nav-right{display:flex;align-items:center;gap:10px;margin-left:auto;flex:0 0 auto;direction:ltr;}',
            '.dataku-nav-right .dataku-menu-btn{margin-left:0;}',
            '.dataku-menu-btn{display:inline-flex;width:42px;height:42px;border-radius:12px;border:1px solid #E2D8C9;background:#FFFFFF;color:#68131A;font-size:17px;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 4px 12px rgba(104,19,26,.12);margin-left:auto;flex:0 0 auto;direction:ltr;-webkit-tap-highlight-color:transparent;}',
            '.dataku-menu-btn:active{background:#F8F4EE;}',
            '.dataku-menu-btn:disabled{opacity:.65;cursor:wait;}',
            '.dataku-menu-btn.spinning i{animation:dataku-spin 1s linear infinite;}',
            '@keyframes dataku-spin{from{transform:rotate(0)}to{transform:rotate(360deg)}}',
            /* Toast singkat untuk tombol refresh */
            '.dataku-toast{position:fixed;left:50%;bottom:24px;transform:translate(-50%,16px);z-index:10005;background:#68131A;color:#FFF8EC;font-family:"Inter",sans-serif;font-size:13px;font-weight:600;line-height:1.45;padding:11px 16px;border-radius:12px;box-shadow:0 10px 30px rgba(30,26,26,.28);max-width:86vw;text-align:center;opacity:0;visibility:hidden;transition:opacity .2s ease,transform .2s ease,visibility .2s ease;pointer-events:none;direction:ltr;}',
            '.dataku-toast.show{opacity:1;visibility:visible;transform:translate(-50%,0);}',
            '.dataku-toast.error{background:#991B1B;}',
            /* Halaman tanpa navbar: tombol melayang di pojok kanan atas */
            '.dataku-menu-floating{position:fixed;top:14px;right:14px;z-index:10002;}',
            /* Backdrop & panel drawer dari kanan */
            '.dataku-menu-backdrop{position:fixed;inset:0;z-index:10000;background:rgba(30,26,26,.48);opacity:0;visibility:hidden;transition:opacity .22s ease,visibility .22s ease;direction:ltr;}',
            '.dataku-menu-backdrop.open{opacity:1;visibility:visible;}',
            '.dataku-menu-panel{position:fixed;top:0;right:0;bottom:0;z-index:10001;width:280px;max-width:82vw;background:#FFFDFB;border-left:1px solid #E2D8C9;box-shadow:-8px 0 30px rgba(30,26,26,.2);padding:14px 12px 24px;overflow-y:auto;transform:translateX(105%);visibility:hidden;transition:transform .24s ease,visibility .24s ease;direction:ltr;}',
            '.dataku-menu-panel.open{transform:translateX(0);visibility:visible;}',
            '.dataku-menu-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:4px 4px 12px;margin-bottom:8px;border-bottom:1px solid #E8DFD3;}',
            '.dataku-menu-brand{display:flex;align-items:center;gap:10px;min-width:0;flex:1 1 auto;text-decoration:none;color:inherit;}',
            '.dataku-menu-brand img{height:44px;width:auto;max-width:76px;object-fit:contain;display:block;flex:0 0 auto;}',
            '.dataku-menu-brand-text{display:flex;flex-direction:column;min-width:0;line-height:1.15;}',
            '.dataku-menu-brand-text strong{font-family:"Playfair Display","Inter",serif;font-weight:700;font-size:17px;color:#68131A;letter-spacing:.2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
            '.dataku-menu-brand-text small{font-family:"Inter",sans-serif;font-weight:700;font-size:9.5px;letter-spacing:.7px;text-transform:uppercase;color:#8A7A6B;margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
            '.dataku-menu-close{width:36px;height:36px;border-radius:50%;border:1px solid #E8DFD3;background:#F6F3EF;color:#68131A;font-size:15px;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;flex:0 0 auto;}',
            '.dataku-menu-close:active{background:#F8F4EE;}',
            '.dataku-menu-panel > a{display:flex;align-items:center;gap:11px;padding:11px 13px;border-radius:11px;text-decoration:none;color:#1E1A1A;font-family:"Inter",sans-serif;font-size:14px;font-weight:600;letter-spacing:.2px;transition:background .15s ease,color .15s ease;}',
            '.dataku-menu-panel > a i{width:20px;text-align:center;color:#9A6B21;font-size:15px;}',
            '.dataku-menu-panel > a:hover,.dataku-menu-panel > a:active{background:#F8F4EE;}',
            '.dataku-menu-panel > a.active{background:#F3ECE2;color:#68131A;font-weight:800;}',
            '.dataku-menu-panel > a.active i{color:#68131A;}',
            '@media print{.dataku-menu-btn,.dataku-menu-panel,.dataku-menu-backdrop,.nav-links{display:none !important;}}'
        ].join('\n');
        document.head.appendChild(st);
    }

    function isiNavLinks() {
        var daftar = document.querySelectorAll('.nav-links');
        for (var i = 0; i < daftar.length; i++) {
            daftar[i].innerHTML = MENU.map(function (m) {
                var aktif = m.file === halaman ? ' class="active"' : '';
                return '<a href="' + m.file + '"' + aktif + '>' + m.label + '</a>';
            }).join('');
        }
    }

    function tampilToastRefresh(pesan, error) {
        var t = document.getElementById('datakuToast');
        if (!t) {
            t = document.createElement('div');
            t.id = 'datakuToast';
            t.className = 'dataku-toast';
            t.setAttribute('role', 'status');
            document.body.appendChild(t);
        }
        t.textContent = pesan;
        t.classList.toggle('error', !!error);
        t.classList.add('show');
        clearTimeout(t._timer);
        t._timer = setTimeout(function () { t.classList.remove('show'); }, 3200);
    }

    function buatTombolRefresh() {
        if (typeof window.datakuRefreshAll !== 'function') return null;
        var b = document.createElement('button');
        b.id = 'datakuRefreshBtn';
        b.type = 'button';
        b.className = 'dataku-menu-btn dataku-refresh-btn';
        b.title = 'Perbarui data dari server untuk semua perangkat';
        b.setAttribute('aria-label', 'Perbarui data untuk semua perangkat');
        b.innerHTML = '<i class="fa-solid fa-rotate"></i>';
        b.addEventListener('click', function () {
            if (b.disabled) return;
            b.disabled = true;
            b.classList.add('spinning');
            Promise.resolve().then(function () {
                return window.datakuRefreshAll();
            }).then(function (res) {
                if (!(res && res.handled)) {
                    tampilToastRefresh((res && res.message) || 'Data berhasil diperbarui untuk semua perangkat.');
                }
            }).catch(function (err) {
                tampilToastRefresh((err && err.message) || 'Gagal memperbarui data. Periksa koneksi internet.', true);
            }).then(function () {
                b.disabled = false;
                b.classList.remove('spinning');
            });
        });
        return b;
    }

    function buatMenuHp() {
        if (document.getElementById('datakuMenuBtn')) return;

        var btn = document.createElement('button');
        btn.id = 'datakuMenuBtn';
        btn.className = 'dataku-menu-btn';
        btn.type = 'button';
        btn.setAttribute('aria-label', 'Buka menu');
        btn.setAttribute('aria-expanded', 'false');
        btn.setAttribute('aria-controls', 'datakuMenuPanel');
        btn.innerHTML = '<i class="fa-solid fa-bars"></i>';

        var refreshBtn = buatTombolRefresh();

        // Tempatkan di kanan dalam navbar (sejajar logo): tombol aksi halaman, tombol refresh
        // (kiri), lalu tombol garis tiga (kanan).
        var navbar = document.querySelector('.navbar');
        if (navbar) {
            var aksi = [];
            Array.prototype.slice.call(navbar.children).forEach(function (el) {
                if (el === btn || el.classList.contains('nav-links')) return;
                if (el.classList.contains('logo-area') || el.classList.contains('brand')) return;
                if (el.tagName === 'BUTTON' || el.classList.contains('nav-actions') ||
                    (el.querySelector && el.querySelector('button'))) {
                    aksi.push(el);
                }
            });
            var kanan = document.createElement('div');
            kanan.className = 'dataku-nav-right';
            aksi.forEach(function (a) { kanan.appendChild(a); });
            if (refreshBtn) kanan.appendChild(refreshBtn);
            kanan.appendChild(btn);
            navbar.appendChild(kanan);
        } else if (refreshBtn) {
            var grup = document.createElement('div');
            grup.className = 'dataku-nav-right dataku-menu-floating';
            grup.appendChild(refreshBtn);
            grup.appendChild(btn);
            document.body.appendChild(grup);
        } else {
            btn.classList.add('dataku-menu-floating');
            document.body.appendChild(btn);
        }

        var backdrop = document.createElement('div');
        backdrop.id = 'datakuMenuBackdrop';
        backdrop.className = 'dataku-menu-backdrop';

        var panel = document.createElement('nav');
        panel.id = 'datakuMenuPanel';
        panel.className = 'dataku-menu-panel';
        panel.setAttribute('aria-label', 'Menu pintasan');
        panel.innerHTML =
            '<div class="dataku-menu-head">' +
                '<a class="dataku-menu-brand" href="/" aria-label="Dataku — Beranda">' +
                    '<img src="/logo.webp" alt="Logo Dataku">' +
                    '<span class="dataku-menu-brand-text"><strong>Dataku</strong><small>Pusat Informasi</small></span>' +
                '</a>' +
                '<button type="button" class="dataku-menu-close" id="datakuMenuClose" aria-label="Tutup menu"><i class="fa-solid fa-xmark"></i></button>' +
            '</div>' +
            MENU.map(function (m) {
                var aktif = m.file === halaman ? ' active' : '';
                return '<a href="' + m.file + '" class="' + aktif.trim() + '">' +
                    '<i class="' + m.icon + '"></i><span>' + m.label + '</span></a>';
            }).join('');

        document.body.appendChild(backdrop);
        document.body.appendChild(panel);

        function setBuka(buka) {
            panel.classList.toggle('open', buka);
            backdrop.classList.toggle('open', buka);
            btn.setAttribute('aria-expanded', buka ? 'true' : 'false');
            btn.setAttribute('aria-label', buka ? 'Tutup menu' : 'Buka menu');
            btn.innerHTML = '<i class="fa-solid ' + (buka ? 'fa-xmark' : 'fa-bars') + '"></i>';
            document.body.style.overflow = buka ? 'hidden' : '';
        }

        btn.addEventListener('click', function () {
            setBuka(!panel.classList.contains('open'));
        });
        document.getElementById('datakuMenuClose').addEventListener('click', function () { setBuka(false); });
        backdrop.addEventListener('click', function () { setBuka(false); });
        panel.addEventListener('click', function (ev) {
            if (ev.target.closest && ev.target.closest('a')) setBuka(false);
        });
        document.addEventListener('keydown', function (ev) {
            if (ev.key === 'Escape' && panel.classList.contains('open')) setBuka(false);
        });
    }

    function mulai() {
        pastikanGaya();
        pastikanFontAwesome();
        isiNavLinks();
        buatMenuHp();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', mulai);
    } else {
        mulai();
    }
})();
