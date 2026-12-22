/*!
 * Menu pintasan bersama Dataku.
 * Mengisi otomatis .nav-links (desktop) dan .bottom-nav (HP) di semua halaman
 * dengan daftar halaman HTML yang tersedia. Tanpa pintasan Beranda (logo sudah
 * mengarah ke index.html).
 */
(function () {
    'use strict';

    var MENU = [
        { file: 'sertifikat.html',  label: 'Sertifikat',  icon: 'fa-solid fa-certificate' },
        { file: 'hasillomba.html',  label: 'Hasil Lomba', icon: 'fa-solid fa-trophy' },
        { file: 'ujian.html',       label: 'Ujian',       icon: 'fa-solid fa-file-alt' },
        { file: 'exam.html',        label: 'Exam',        icon: 'fa-solid fa-clipboard-list' },
        { file: 'pengumuman.html',  label: 'Pengumuman',  icon: 'fa-solid fa-bullhorn' },
        { file: 'spmb.html',        label: 'INFO SPMB',   icon: 'fa-solid fa-user-graduate' },
        { file: 'insya.html',       label: "Insya'",      icon: 'fa-solid fa-feather-pointed' },
        { file: 'inputnilai.html',  label: 'Input Nilai', icon: 'fa-solid fa-pen-to-square' },
        { file: 'scanktp.html',     label: 'Scan KTP',    icon: 'fa-solid fa-id-card' }
    ];

    var halaman = (location.pathname.split('/').pop() || 'index.html').toLowerCase();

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
            /* Desktop: deretan tautan (mengalahkan aturan inline halaman karena dimuat setelahnya) */
            '.nav-links{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:6px 16px;font-family:"Inter",sans-serif;font-size:12.5px;font-weight:600;letter-spacing:.6px;text-transform:uppercase;}',
            '.nav-links a{text-decoration:none;color:#6E6460;white-space:nowrap;transition:color .2s;}',
            '.nav-links a:hover,.nav-links a.active{color:#68131A;font-weight:700;}',
            /* HP: bottom-nav bisa digeser horizontal karena jumlah pintasan banyak */
            '.bottom-nav{display:none;position:fixed;bottom:0;left:0;width:100%;direction:ltr;background:rgba(255,255,255,.96);backdrop-filter:blur(10px);border-top:1px solid #E8DFD3;box-shadow:0 -4px 20px rgba(104,19,26,.08);border-top-left-radius:22px;border-top-right-radius:22px;z-index:9999;padding:10px 6px 16px;align-items:center;justify-content:flex-start;gap:2px;overflow-x:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none;}',
            '.bottom-nav::-webkit-scrollbar{display:none;}',
            '.bottom-nav-item{display:flex;flex-direction:column;align-items:center;gap:4px;color:#7D736F;text-decoration:none;font-family:"Inter",sans-serif;font-size:9.5px;font-weight:700;text-transform:uppercase;letter-spacing:.4px;flex:0 0 auto;min-width:70px;padding:8px 6px;transition:all .25s;-webkit-tap-highlight-color:transparent;}',
            '.bottom-nav-item i{font-size:18px;width:38px;height:38px;display:flex;align-items:center;justify-content:center;border-radius:50%;transition:all .25s;}',
            '.bottom-nav-item.active,.bottom-nav-item:hover,.bottom-nav-item:active{color:#68131A;}',
            '.bottom-nav-item.active i,.bottom-nav-item:hover i,.bottom-nav-item:active i{background-color:#F3ECE2;color:#68131A;}',
            '@media screen and (max-width:1100px){',
            '  body{padding-bottom:86px;}',
            '  .nav-links{display:none !important;}',
            '  .bottom-nav{display:flex !important;}',
            '}',
            '@media print{.bottom-nav,.nav-links{display:none !important;}}'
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

    function isiBottomNav() {
        var daftar = document.querySelectorAll('.bottom-nav');
        for (var i = 0; i < daftar.length; i++) {
            daftar[i].innerHTML = MENU.map(function (m) {
                var aktif = m.file === halaman ? ' active' : '';
                return '<a href="' + m.file + '" class="bottom-nav-item' + aktif + '">' +
                    '<i class="' + m.icon + '"></i><span>' + m.label + '</span></a>';
            }).join('');
        }
    }

    function mulai() {
        pastikanGaya();
        pastikanFontAwesome();
        isiNavLinks();
        isiBottomNav();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', mulai);
    } else {
        mulai();
    }
})();
