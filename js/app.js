(() => {
  'use strict';

  // ── Util ─────────────────────────────────────────────────────────────
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const BULAN_PENDEK = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const JENIS = ['plastik', 'kertas', 'logam', 'kaca', 'organik'];
  const NAMA_SITUS = 'Bank Sampah Induk New Normal';

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const miring = (s) => esc(s).replace(/\*(.+?)\*/g, '<i>$1</i>'); // *teks* -> huruf miring
  const angka = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
  const kg = (n) => `${angka.format(n || 0)} kg`;
  const rupiah = (n) => `Rp ${new Intl.NumberFormat('id-ID').format(n || 0)}`;
  const bulanLabel = (ym) => `${BULAN[+ym.slice(5, 7) - 1]} ${ym.slice(0, 4)}`;
  const tgl = (s) => (s ? `${s.slice(8, 10)} ${BULAN[+s.slice(5, 7) - 1]} ${s.slice(0, 4)}` : '');
  const hariIniLokal = () => new Date().toLocaleDateString('sv-SE');

  /** Isi semua elemen [data-isi="kunci"]; <input>/<textarea> lewat value, lainnya lewat textContent. */
  function isi(kunci, nilai) {
    $$(`[data-isi="${kunci}"]`).forEach((el) => {
      if (el.matches('input,textarea,select')) el.value = nilai ?? '';
      else el.textContent = nilai ?? '';
    });
  }

  /** Gambar di dalam kotak .ph; bila tak ada foto, teks placeholder bawaan dibiarkan. */
  function gambar(el, src, alt) {
    if (el && src) el.innerHTML = `<img src="${esc(src)}" alt="${esc(alt)}" loading="lazy">`;
  }
  const ph = (src, alt, label = 'Foto', gaya = '') =>
    `<div class="ph"${gaya ? ` style="${gaya}"` : ''}>${src ? `<img src="${esc(src)}" alt="${esc(alt)}" loading="lazy">` : esc(label)}</div>`;

  async function api(url, opsi = {}) {
    const o = { credentials: 'same-origin', headers: {}, ...opsi };
    if (o.json !== undefined) {
      o.body = JSON.stringify(o.json);
      o.headers['Content-Type'] = 'application/json';
      delete o.json;
    }
    const r = await fetch(url, o);
    const data = r.status === 204 ? null : await r.json().catch(() => null);
    if (!r.ok) {
      const e = new Error(data?.galat || 'Terjadi kesalahan. Coba lagi.');
      e.status = r.status;
      throw e;
    }
    return data;
  }

  const pesan = (el, teks) => { if (el) { el.textContent = teks || ''; el.hidden = !teks; } };
  const idDariUrl = () => new URLSearchParams(location.search).get('id');

  /** Zona unggah foto (.drop): klik, Enter/Spasi, atau seret-lepas. Mendukung input multiple. */
  function zonaUnggah(zona, { onError } = {}) {
    const input = $('input[type=file]', zona);
    const label = $('span', zona);
    const awal = label.textContent;
    const pilih = () => {
      const berkas = [...input.files];
      if (!berkas.length) { label.textContent = awal; return; }
      if (berkas.some((f) => !/^image\/(jpeg|png|webp)$/.test(f.type) || f.size > 5 * 1024 * 1024)) {
        input.value = '';
        label.textContent = awal;
        onError?.('Foto harus berformat JPG, PNG, atau WebP dan maksimal 5 MB per berkas.');
        return;
      }
      onError?.('');
      label.textContent = berkas.length > 1 ? `${berkas.length} foto dipilih` : `${berkas[0].name} (${angka.format(berkas[0].size / 1024 / 1024)} MB)`;
    };
    zona.addEventListener('click', (e) => { if (e.target !== input) input.click(); });
    zona.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
    input.addEventListener('change', pilih);
    ['dragenter', 'dragover'].forEach((n) => zona.addEventListener(n, (e) => { e.preventDefault(); zona.classList.add('on'); }));
    ['dragleave', 'drop'].forEach((n) => zona.addEventListener(n, (e) => { e.preventDefault(); zona.classList.remove('on'); }));
    zona.addEventListener('drop', (e) => { if (e.dataTransfer.files.length) { input.files = e.dataTransfer.files; pilih(); } });
    return { reset: () => { input.value = ''; label.textContent = awal; } };
  }

  /** Menu ringkas (hamburger) untuk layar sempit; di layar lebar tombolnya disembunyikan oleh CSS. */
  function menuRingkas() {
    const h = $('header.nav'), nav = h && $('nav', h);
    if (!nav) return;
    nav.id ||= 'nav-utama';
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'nav-toggle';
    b.setAttribute('aria-controls', nav.id);
    b.setAttribute('aria-expanded', 'false');
    b.setAttribute('aria-label', 'Menu utama');
    b.textContent = '☰ Menu';
    nav.before(b);
    b.addEventListener('click', () => {
      const buka = h.classList.toggle('open');
      b.setAttribute('aria-expanded', String(buka));
      b.textContent = buka ? '✕ Tutup' : '☰ Menu';
    });
  }

  /**
   * Kelompokkan tautan menu utama ke dalam dropdown. Markup tiap halaman tetap berupa daftar tautan biasa (satu per halaman);
   * susunan kelompoknya didefinisikan di sini, jadi menambah halaman cukup mengubah MENU. Tautan yang belum terdaftar di
   * MENU ditaruh di paling akhir sebagai tautan biasa.
   */
  const MENU = [
    { href: 'index.html' },
    { judul: 'Tentang', isi: ['tentang-kami.html', 'kegiatan.html', 'capaian.html'] },
    { judul: 'Layanan', isi: ['harga-sampah.html', 'penjualan.html', 'kerja-sama.html'] },
    { judul: 'Belajar', isi: ['tips-pengolahan.html', 'pelatihan-edukasi.html'] },
    { href: 'donasi.html', kelas: 'nav-donasi' },
  ];

  function kelompokkanMenu() {
    try {
      const ul = $('header.nav nav ul');
      if (!ul) return;
      const sisa = new Map($$(':scope > li', ul).map((li) => [$('a', li)?.getAttribute('href'), li]));
      const ambil = (href) => { const li = sisa.get(href); sisa.delete(href); return li; };
      const baru = document.createDocumentFragment();
      MENU.forEach((m) => {
        if (m.href) {
          const li = ambil(m.href);
          if (li) { if (m.kelas) li.classList.add(m.kelas); baru.append(li); }
          return;
        }
        const anak = m.isi.map(ambil).filter(Boolean);
        if (!anak.length) return;
        const id = `menu-${m.judul.toLowerCase()}`;
        const li = document.createElement('li');
        li.className = 'grup';
        if (anak.some((a) => $('a[aria-current]', a))) li.classList.add('aktif');
        const tombol = document.createElement('button');
        tombol.type = 'button';
        tombol.className = 'grup-btn';
        tombol.setAttribute('aria-expanded', 'false');
        tombol.setAttribute('aria-controls', id);
        tombol.innerHTML = `${esc(m.judul)}<span class="panah" aria-hidden="true"></span>`;
        const sub = document.createElement('ul');
        sub.className = 'submenu';
        sub.id = id;
        sub.append(...anak);
        li.append(tombol, sub);
        baru.append(li);
      });
      sisa.forEach((li) => baru.append(li));
      ul.replaceChildren(baru);

      const grup = $$('.grup', ul);
      const lebar = matchMedia('(min-width:1100px) and (hover:hover)'); // layar lebar + mouse: buka dengan hover
      const tutup = (g) => { g.classList.remove('buka'); $('.grup-btn', g).setAttribute('aria-expanded', 'false'); };
      const buka = (g) => { grup.forEach((x) => x !== g && tutup(x)); g.classList.add('buka'); $('.grup-btn', g).setAttribute('aria-expanded', 'true'); };
      grup.forEach((g) => {
        let jeda;
        $('.grup-btn', g).addEventListener('click', () => (lebar.matches || !g.classList.contains('buka') ? buka(g) : tutup(g)));
        g.addEventListener('keydown', (e) => { if (e.key === 'Escape' && g.classList.contains('buka')) { tutup(g); $('.grup-btn', g).focus(); } });
        g.addEventListener('focusout', (e) => { if (!g.contains(e.relatedTarget)) tutup(g); });
        g.addEventListener('mouseenter', () => { if (lebar.matches) { clearTimeout(jeda); buka(g); } });
        g.addEventListener('mouseleave', () => { if (lebar.matches) jeda = setTimeout(() => tutup(g), 150); });
      });
      document.addEventListener('click', (e) => { if (!e.target.closest('.grup')) grup.forEach(tutup); });
    } finally {
      root.classList.remove('nav-tunggu');
    }
  }

  /** Hubungkan <label> dengan kontrol yang langsung mengikutinya (markup asli belum memakai for/id). */
  function hubungkanLabel() {
    let n = 0;
    $$('form label').forEach((l) => {
      if (l.htmlFor || $('input,select,textarea', l)) return;
      const c = l.nextElementSibling;
      if (c && c.matches('input:not([type=checkbox]):not([type=radio]),select,textarea')) {
        if (!c.id) c.id = `f${++n}`;
        l.htmlFor = c.id;
      }
    });
  }

  // ── Navigasi, kontak footer, kunjungan ───────────────────────────────
  function navigasi(saya) {
    if (saya.masuk) {
      const masuk = $('header.nav a.btn.s[href="masuk.html"]');
      if (masuk) {
        masuk.outerHTML = `<div class="user"><span class="badge">${saya.peran === 'pemilik' ? 'Pemilik' : 'Akun'}</span><a class="btn o" href="index.html">Keluar</a></div>`;
      }
      // "Beranda" & logo membawa ke beranda sesuai peran
      $$('header.nav a[href="index.html"]').filter((a) => !a.closest('.user')).forEach((a) => { a.href = saya.beranda; });
    }
    $$('.user a.btn.o').forEach((a) => a.addEventListener('click', async (e) => {
      e.preventDefault();
      try { await api('/api/keluar', { method: 'POST' }); } catch { /* tetap keluar dari tampilan */ }
      location.href = 'index.html';
    }));
  }

  // ── Kerangka pemuatan (skeleton) ─────────────────────────────────────
  // HTML bawaan berisi teks contoh ("[000] kg", "[Nama kegiatan]") dan kartu palsu. css/boot.js menandai <html class="memuat">
  // sebelum gambar pertama, sehingga teks itu tak pernah terlihat; di sini wadah daftar diganti kerangka yang
  // bentuknya mirip hasil akhir. Setelah data tampil (atau gagal) selesaiMemuat() melepas tandanya.
  const root = document.documentElement;
  const kartuSk = (n, badge = false) => Array.from({ length: n }, () =>
    `<div class="card sk-kartu" aria-hidden="true"><div class="ph sk"></div>${badge ? '<span class="sk sk-badge"></span>' : ''}<span class="sk sk-judul"></span><span class="sk sk-teks"></span><span class="sk sk-teks"></span></div>`).join('');
  const KARTU_SK = { capaian: [6], tips: [6, true], mitra: [3], produk: [6], 'donasi-pilihan': [3], 'donasi-daftar': [4] };
  const tandai = (el) => { el.classList.add('sk-siap'); el.setAttribute('aria-busy', 'true'); };

  function siapkanKerangka() {
    if (!root.classList.contains('memuat')) return;
    $$('[data-daftar]').forEach((el) => {
      const jenis = el.dataset.daftar;
      if (el.tagName === 'TABLE') {
        const baris = $$('tr', el);
        const kolom = (baris[0] && $$('th,td', baris[0]).length) || 1;
        baris.slice(1).forEach((tr) => tr.remove()); // baris contoh & "Memuat…"
        el.insertAdjacentHTML('beforeend', Array.from({ length: 5 }, () =>
          `<tr class="sk-baris" aria-hidden="true">${'<td><span class="sk sk-sel"></span></td>'.repeat(kolom)}</tr>`).join(''));
      } else if (jenis === 'pendukung') {
        el.innerHTML = `<div aria-hidden="true"><span class="sk sk-h3"></span><ul class="logo-grid">${'<li class="logo-item sk"></li>'.repeat(6)}</ul></div>`;
      } else if (jenis === 'kegiatan') {
        el.innerHTML = `<span class="sk sk-h2"></span><div class="g3">${kartuSk(3)}</div>`;
      } else if (KARTU_SK[jenis]) {
        el.innerHTML = kartuSk(...KARTU_SK[jenis]);
      } else return;
      tandai(el);
    });
    const grafik = $('[data-grafik]'), bulan = $('[data-bulan]'), pratinjau = $('[data-pratinjau]'), legenda = $('[data-legend]');
    if (grafik) { grafik.innerHTML = [38, 52, 44, 70, 58, 82, 64, 90, 60, 76, 48, 66].map((h) => `<i class="sk" style="height:${h}%"></i>`).join(''); tandai(grafik); }
    if (bulan) { bulan.innerHTML = BULAN_PENDEK.map((b) => `<span>${b}</span>`).join(''); tandai(bulan); }
    if (pratinjau) {
      pratinjau.innerHTML = `<span class="sk sk-h3"></span><div class="g2" style="grid-template-columns:repeat(2,180px)">${'<div><div class="ph sk"></div><span class="sk sk-judul"></span><span class="sk sk-teks"></span></div>'.repeat(2)}</div>`;
      tandai(pratinjau);
    }
    if (legenda) { legenda.innerHTML = '<li><span class="sk sk-teks" style="width:70%"></span></li>'.repeat(3); tandai(legenda); }
  }

  /** Lepas status memuat. gagal=true: data tak bisa dimuat → kerangka tetap (diam) + banner "Coba lagi". */
  function selesaiMemuat(gagal = false) {
    root.classList.remove('memuat', 'memuat-nav');
    root.classList.toggle('gagal', gagal);
    $$('[aria-busy]').forEach((e) => e.removeAttribute('aria-busy'));
    const wrap = $('main .wrap');
    if (gagal && wrap && !$('.muat-gagal')) {
      wrap.insertAdjacentHTML('afterbegin', '<div class="err muat-gagal" role="alert"><span>Data belum bisa dimuat. Periksa koneksi internet, lalu coba lagi.</span><button type="button" class="btn s">Coba lagi</button></div>');
      $('.muat-gagal .btn').addEventListener('click', () => location.reload());
    } else if (!gagal) $('.muat-gagal')?.remove();
  }

  // Foto muncul perlahan setelah selesai diunduh; foto rusak dibuang supaya ikon bawaan kotak foto yang tampil.
  // Logo pendukung yang rusak diganti nama lembaganya (dari alt). Ditangani di sini (satu pendengar untuk seluruh halaman)
  // supaya tidak ada celah waktu antara gambar dibuat dan pendengar dipasang.
  document.addEventListener('load', (e) => { if (e.target.tagName === 'IMG') e.target.classList.add('dimuat'); }, true);
  document.addEventListener('error', (e) => {
    const img = e.target;
    if (img.tagName !== 'IMG') return;
    if (img.closest('.ph')) img.remove();
    else if (img.closest('.logo-item')) {
      const nama = document.createElement('span');
      nama.textContent = img.alt;
      img.replaceWith(nama);
    }
  }, true);

  // ── Kontak footer ────────────────────────────────────────────────────
  const KONTAK = { '[NOMOR WA]': 'wa', '[EMAIL]': 'email', '[ALAMAT BANK SAMPAH]': 'alamat', '[AKUN INSTAGRAM]': 'instagram' };
  const POLA_KONTAK = /(\[NOMOR WA\]|\[EMAIL\]|\[ALAMAT BANK SAMPAH\]|\[AKUN INSTAGRAM\])/;

  /** Bungkus tiap placeholder kontak dalam <span data-kontak> agar bisa jadi kerangka lalu diisi. */
  function siapkanFooter() {
    const footer = $('footer');
    if (!footer) return;
    const w = document.createTreeWalker(footer, NodeFilter.SHOW_TEXT), simpul = [];
    for (let n = w.nextNode(); n; n = w.nextNode()) if (POLA_KONTAK.test(n.nodeValue)) simpul.push(n);
    simpul.forEach((n) => {
      const frag = document.createDocumentFragment();
      n.nodeValue.split(POLA_KONTAK).forEach((bagian) => {
        if (!bagian) return;
        if (KONTAK[bagian]) { const sp = document.createElement('span'); sp.dataset.kontak = KONTAK[bagian]; sp.textContent = bagian; frag.append(sp); } else frag.append(bagian);
      });
      n.replaceWith(frag);
    });
    $$('.wrap > div', footer).forEach((d) => d.classList.add('sk-siap'));
  }

  function kontakFooter(situs) {
    $$('[data-kontak]').forEach((el) => { el.textContent = situs[el.dataset.kontak] || '–'; });
  }

  /** Tombol melayang: membuka WhatsApp pemilik dengan pesan awal tentang bank sampah. */
  function tombolWa(situs, saya) {
    if (!situs.wa_chat || saya.peran === 'pemilik') return;
    const salam = saya.masuk ? `Halo, saya ${saya.nama}. ` : 'Halo, ';
    const teks = `${salam}saya ingin bertanya tentang ${NAMA_SITUS}. Bisa dibantu informasi mengenai jenis sampah yang diterima, cara menyetor (antar sendiri atau dijemput), dan jadwal layanannya? Terima kasih.`;
    const a = document.createElement('a');
    a.className = 'btn wa-float';
    a.href = `https://wa.me/${situs.wa_chat}?text=${encodeURIComponent(teks)}`;
    a.target = '_blank';
    a.rel = 'noopener';
    a.textContent = 'Hubungi Pemilik via WhatsApp';
    document.body.appendChild(a);
  }

  function tidakDitemukan(teks, kembali) {
    $('main .wrap').innerHTML = `<a class="btn o back" href="${kembali}">← Kembali</a><h2>${esc(teks)}</h2>`;
  }

  // ── Halaman publik ───────────────────────────────────────────────────
  const KELOMPOK_PENDUKUNG = [
    ['pemerintah', 'Kementerian & Pemerintah'], ['perusahaan', 'Perusahaan & Yayasan'], ['lembaga', 'Lembaga & Organisasi'],
    ['pendidikan', 'Kampus & Sekolah'], ['media', 'Media Partner'],
  ];
  const NAMA_KELOMPOK = Object.fromEntries(KELOMPOK_PENDUKUNG);

  const logoPendukung = (p) =>
    `<li class="logo-item" title="${esc(p.nama)}">${p.foto
      ? `<img src="${esc(p.foto)}" alt="${esc(p.nama)}" loading="lazy" decoding="async">`
      : `<span>${esc(p.nama)}</span>`}</li>`;

  /**
   * Dinding logo pendukung di beranda, per kelompok (urutan kelompok tetap; urutan di dalam kelompok dari server).
   * Kelompok tanpa anggota tidak ditampilkan; kategori yang tak dikenal dikumpulkan di "Lainnya".
   * Tanpa data sama sekali, seluruh bagian disembunyikan.
   */
  function tampilkanPendukung(daftar) {
    const bagian = $('#bagian-pendukung');
    if (!bagian) return;
    const semua = Array.isArray(daftar) ? daftar : [];
    const kelompok = KELOMPOK_PENDUKUNG.map(([kunci, judul]) => [judul, semua.filter((p) => p.kategori === kunci)]);
    kelompok.push(['Lainnya', semua.filter((p) => !NAMA_KELOMPOK[p.kategori])]);
    const tampil = kelompok.filter(([, anggota]) => anggota.length);
    bagian.hidden = !tampil.length;
    $('[data-daftar="pendukung"]', bagian).innerHTML = tampil.map(([judul, anggota]) =>
      `<h3>${esc(judul)}</h3><ul class="logo-grid" aria-label="${esc(judul)}">${anggota.map(logoPendukung).join('')}</ul>`).join('');
  }

  async function beranda() {
    // Pendukung bersifat tambahan: bila gagal dimuat, statistik tetap tampil.
    const [r, pendukung] = await Promise.all([
      api('/api/ringkasan'),
      api('/api/pendukung').catch(() => []),
    ]);
    ['total', 'plastik', 'kertas', 'logam_kaca'].forEach((k) => isi(k, kg(r[k])));
    tampilkanPendukung(pendukung);
  }

  async function tentang() {
    const t = await api('/api/tentang');
    const kosong = 'Belum diisi.';
    $('[data-tentang="paragraf"]').innerHTML = t?.paragraf?.length
      ? t.paragraf.map((p) => `<p>${esc(p)}</p>`).join('')
      : '<p>Informasi tentang bank sampah ini akan segera tersedia.</p>';
    ['visi', 'misi', 'lokasi_jam'].forEach((k) => { $(`[data-tentang="${k}"]`).textContent = t?.[k] || kosong; });
    gambar($('[data-tentang="foto"]'), t?.foto, 'Foto bank sampah');
  }

  async function kegiatan() {
    const grup = await api('/api/kegiatan');
    const wadah = $('[data-daftar="kegiatan"]'), cari = $('#cari-kegiatan');
    function render() {
      const kata = cari.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      // dicocokkan ke nama dan tanggal (mis. "20 Desember 2026"), jadi nama bulan atau tahun juga bisa dicari
      const hasil = grup
        .map((g) => ({ ...g, item: g.item.filter((k) => { const t = `${k.nama} ${tgl(k.tanggal)}`.toLowerCase(); return kata.every((x) => t.includes(x)); }) }))
        .filter((g) => g.item.length);
      wadah.innerHTML = hasil.length
        ? hasil.map((g) => `<h2 class="mt" style="margin-top:28px;margin-bottom:12px">${bulanLabel(g.bulan)}</h2><div class="g3">${g.item.map((k) =>
          `<a class="card" href="detail-kegiatan.html?id=${k.id}">${ph(k.foto, k.nama)}<h3>${esc(k.nama)}</h3><small>${tgl(k.tanggal)}</small></a>`).join('')}</div>`).join('')
        : `<p>${grup.length ? 'Tidak ada kegiatan yang cocok dengan pencarian.' : 'Belum ada kegiatan.'}</p>`;
    }
    cari.addEventListener('input', render);
    render();
  }

  async function detailKegiatan() {
    const id = idDariUrl();
    if (!id) return void (location.href = 'kegiatan.html');
    try {
      const k = await api(`/api/kegiatan/${encodeURIComponent(id)}`);
      document.title = `${k.nama} · ${NAMA_SITUS}`;
      isi('nama', k.nama); isi('tanggal', tgl(k.tanggal)); isi('deskripsi', k.deskripsi || '');
      gambar($('[data-isi="foto"]'), k.foto, k.nama);
    } catch (e) { if (e.status === 404) tidakDitemukan('Kegiatan tidak ditemukan.', 'kegiatan.html'); else throw e; }
  }

  async function capaian() {
    const daftar = await api('/api/capaian');
    $('[data-daftar="capaian"]').innerHTML = daftar.length
      ? daftar.map((c) => `<a class="card" href="detail-capaian.html?id=${c.id}">${ph(c.foto, c.nama)}<h3>${esc(c.nama)}</h3><small>${esc([c.pemberi, c.tahun].filter(Boolean).join(' · '))}</small></a>`).join('')
      : '<p>Belum ada data penghargaan.</p>';
  }

  async function detailCapaian() {
    const id = idDariUrl();
    if (!id) return void (location.href = 'capaian.html');
    try {
      const c = await api(`/api/capaian/${encodeURIComponent(id)}`);
      document.title = `${c.nama} · ${NAMA_SITUS}`;
      isi('nama', c.nama); isi('tahun', c.tahun ?? ''); isi('pemberi', c.pemberi || '-'); isi('kategori', c.kategori || '-'); isi('deskripsi', c.deskripsi || '');
      $('.badge[data-isi="tahun"]').hidden = !c.tahun;
      gambar($('[data-isi="foto"]'), c.foto, c.nama);
      const dok = $('[data-isi="dokumentasi"]');
      if (c.dokumentasi.length) $('.g3', dok).innerHTML = c.dokumentasi.map((f) => ph(f, `Dokumentasi ${c.nama}`, 'Foto penyerahan', 'aspect-ratio:16/9')).join('');
      else dok.hidden = true;
    } catch (e) { if (e.status === 404) tidakDitemukan('Penghargaan tidak ditemukan.', 'capaian.html'); else throw e; }
  }

  async function tips() {
    const daftar = await api('/api/tips');
    $('[data-daftar="tips"]').innerHTML = daftar.length
      ? daftar.map((t) => `<a class="card" href="detail-tips.html?id=${t.id}">${ph(t.foto, t.judul)}<span class="badge">${esc(t.kategori)}</span><h3 style="margin-top:6px;font-size:1rem">${esc(t.judul)}</h3>${t.ringkasan ? `<small>${esc(t.ringkasan)}</small>` : ''}</a>`).join('')
      : '<p>Belum ada tips.</p>';
  }

  async function detailTips() {
    const id = idDariUrl();
    if (!id) return void (location.href = 'tips-pengolahan.html');
    try {
      const t = await api(`/api/tips/${encodeURIComponent(id)}`);
      document.title = `${t.judul} · ${NAMA_SITUS}`;
      isi('judul', t.judul); isi('kategori', t.kategori); isi('deskripsi', t.deskripsi || t.ringkasan || '');
      gambar($('[data-isi="foto"]'), t.foto, t.judul);
      for (const [k, arr, fmt] of [['bahan', t.bahan, esc], ['langkah', t.langkah, esc], ['pustaka', t.pustaka, miring]]) {
        const el = $(`[data-isi="${k}"]`);
        el.innerHTML = arr.map((x) => `<li>${fmt(x)}</li>`).join('');
        el.hidden = !arr.length;
        if (el.previousElementSibling?.tagName === 'H3') el.previousElementSibling.hidden = !arr.length;
      }
      const cat = $('[data-isi="catatan"]');
      cat.textContent = t.catatan || '';
      cat.hidden = !t.catatan;
    } catch (e) { if (e.status === 404) tidakDitemukan('Tips tidak ditemukan.', 'tips-pengolahan.html'); else throw e; }
  }

  // ── Masuk / daftar ───────────────────────────────────────────────────
  function masuk() {
    const d = $('#daftar'), m = $('#masuk'), t1 = $('#t1'), t2 = $('#t2');
    const tab = (keMasuk) => {
      d.hidden = keMasuk; m.hidden = !keMasuk;
      t1.className = 'btn' + (keMasuk ? ' o' : ''); t2.className = 'btn' + (keMasuk ? '' : ' o');
      t1.setAttribute('aria-selected', String(!keMasuk)); t2.setAttribute('aria-selected', String(keMasuk));
    };
    t1.onclick = () => tab(false);
    t2.onclick = () => tab(true);
    if (location.hash === '#masuk') tab(true);

    async function kirim(form, url, ambil, cek) {
      const galat = $('.err', form), tombol = $('button:not([type=button])', form);
      pesan(galat, '');
      const data = ambil(new FormData(form));
      const salah = cek?.(data);
      if (salah) return pesan(galat, salah);
      tombol.disabled = true;
      try {
        const r = await api(url, { method: 'POST', json: data });
        location.href = r.tujuan;
      } catch (e) {
        pesan(galat, e.message);
        tombol.disabled = false;
      }
    }

    d.addEventListener('submit', (e) => {
      e.preventDefault();
      kirim(d, '/api/daftar',
        (f) => ({ ...Object.fromEntries(f), jenis_sampah: f.getAll('jenis_sampah') }),
        (x) => (x.jenis === 'kelompok' && !x.penanggung_jawab?.trim() ? 'Nama penanggung jawab wajib diisi untuk kelompok.'
          : x.kata_sandi !== x.ulangi_kata_sandi ? 'Ulangi kata sandi tidak sama.' : ''));
    });
    m.addEventListener('submit', (e) => { e.preventDefault(); kirim(m, '/api/masuk', (f) => Object.fromEntries(f)); });
  }

  // ── Beranda pengguna ─────────────────────────────────────────────────
  const namaJenis = (j) => j[0].toUpperCase() + j.slice(1);
  const namaJenisKondisi = (k) => (k === 'tercampur' ? 'Tercampur' : 'Terpilah');

  function renderRiwayatNasabah(tabel, rows, { linkDetail = false } = {}) {
    $$('tr', tabel).slice(1).forEach((tr) => tr.remove());
    const status = { selesai: ['', 'Selesai'], menunggu: ['w', 'Menunggu konfirmasi'], dibatalkan: ['x', 'Dibatalkan'] };
    tabel.insertAdjacentHTML('beforeend', rows.length
      ? rows.map((r, idx) => {
        const selesai = r.status === 'selesai';
        const tanggalSel = linkDetail ? `<a class="lnk" href="detail-setoran.html?id=${r.id}">${tgl(r.tanggal)}</a>` : tgl(r.tanggal);
        const debit = selesai ? rupiah(0) : '—';
        const kredit = !selesai || r.diterima == null ? '—'
          : `${rupiah(r.diterima)}${r.potongan_persen > 0 ? `<br><small>setelah potongan ${angka.format(r.potongan_persen)}%</small>` : ''}`;
        const saldo = rupiah(r.saldo ?? 0);
        const jenisHtml = (r.items || []).map((it) => {
          const rinci = [it.isi, it.kondisi && namaJenisKondisi(it.kondisi)].filter(Boolean).join(' · ') + (it.keterangan ? ` (${it.keterangan})` : '');
          return `<div><b>${esc(namaJenis(it.jenis))}</b> (${kg(it.berat_kg)})${rinci ? `<br><small>${esc(rinci)}</small>` : ''}</div>`;
        }).join('') || '-';
        const badgeStatus = selesai ? '' : `<span class="badge ${status[r.status][0]}">${status[r.status][1]}</span>`;
        return `<tr><td>${idx + 1}</td><td>${tanggalSel}</td><td>${kg(r.total_kg)}</td><td>${jenisHtml}${badgeStatus}</td><td class="num">${debit}</td><td class="num">${kredit}</td><td class="num">${saldo}</td></tr>`;
      }).join('')
      : '<tr><td colspan="7">Belum ada riwayat nasabah.</td></tr>');
  }

  async function berandaPengguna() {
    const f = $('#ajukan-setoran');
    const galat = $('.err', f), sukses = $('.ok', f), info = $('#info-setoran'), kirimBtn = $('button.btn', f);
    const infoJemput = $('[data-info-jemput]', f);
    const jemput = await api('/api/penjemputan');
    let profil = {};

    const norm = (t) => ` ${String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;
    const dalamArea = (...t) => { const x = norm(t.filter(Boolean).join(' ')); return jemput.kata_kunci.some((k) => x.includes(norm(k))); };

    function render(d) {
      isi('nama', d.nama);
      isi('total', kg(d.total));
      isi('bulan_ini', `Bulan ini: ${kg(d.bulan_ini)}`);
      isi('uang_total', `Uang diterima: ${rupiah(d.uang_total)}`);
      ['plastik', 'kertas', 'logam', 'kaca'].forEach((j) => isi(j, kg(d.berat[j])));
      renderRiwayatNasabah($('[data-daftar="riwayat"]'), d.riwayat);
      profil = d.profil;
      const fp = $('#form-profil');
      if (fp) {
        for (const k of ['nama', 'penanggung_jawab', 'wa', 'email', 'alamat', 'kelurahan_kecamatan', 'kota', 'patokan']) {
          if (fp.elements[k]) fp.elements[k].value = profil[k] || '';
        }
        const kel = $('[data-kelompok]', fp);
        if (kel) kel.hidden = profil.jenis !== 'kelompok';
      }
      pakaiAkun();
      kirimBtn.disabled = d.ada_menunggu;
      pesan(info, d.ada_menunggu ? 'Setoran sebelumnya masih menunggu konfirmasi. Kamu bisa mengajukan lagi setelah diproses.' : '');
    }

    // 1. jenis sampah + berat + rincian (isi, terpilah/tercampur)
    const baris = $$('.rinci', f);
    const total = () => {
      const t = baris.reduce((a, r) => (($('[type=checkbox]', r).checked && parseFloat($('[type=number]', r).value)) || 0) + a, 0);
      isi('total_form', kg(t));
    };
    baris.forEach((r) => {
      const cb = $('[type=checkbox]', r), n = $('[type=number]', r), sub = $('.sub', r);
      const sinkron = () => { n.disabled = !cb.checked; sub.hidden = !cb.checked; };
      cb.addEventListener('change', () => { sinkron(); if (cb.checked) n.focus(); else { n.value = ''; $$('input,select', sub).forEach((x) => { x.value = ''; }); } total(); });
      n.addEventListener('input', () => { if (parseFloat(n.value) > 0 && !cb.checked) { cb.checked = true; sinkron(); } total(); });
    });

    total();

    // 2. cara setor: "Dijemput" hanya aktif bila alamat berada di area penjemputan
    const pakai = f.elements.pakai_akun;
    const radioJemput = $('[name=cara_setor][value=dijemput]', f), radioAntar = $('[name=cara_setor][value=antar]', f);
    function cekArea() {
      const bagian = pakai.checked ? [profil.alamat, profil.kelurahan_kecamatan, profil.patokan] : [f.elements.alamat.value, f.elements.patokan.value];
      const boleh = dalamArea(...bagian);
      radioJemput.disabled = !boleh;
      if (!boleh && radioJemput.checked) radioAntar.checked = true;
      if (!boleh) {
        infoJemput.className = 'note w';
        infoJemput.textContent = `Penjemputan hanya tersedia untuk area ${jemput.area}. Alamat di bagian 4 berada di luar area, silakan antar sendiri.`;
      } else if (radioJemput.checked) {
        infoJemput.className = 'note';
        infoJemput.textContent = `Penjemputan dikenakan potongan biaya ${angka.format(jemput.potongan_persen)}% dari nilai setoran.`;
      }
      infoJemput.hidden = boleh && !radioJemput.checked;
    }
    function pakaiAkun() {
      const dipakai = pakai.checked;
      for (const [nama, nilai] of [['alamat', profil.alamat], ['patokan', profil.patokan], ['wa', profil.wa]]) {
        const el = f.elements[nama];
        el.disabled = dipakai;
        // nomor WhatsApp tetap terisi saat alamat diganti sendiri; alamat & patokan dikosongkan
        if (dipakai || nama !== 'wa') el.value = dipakai ? nilai || '' : '';
      }
      cekArea();
    }
    pakai.addEventListener('change', pakaiAkun);
    ['alamat', 'patokan'].forEach((k) => f.elements[k].addEventListener('input', cekArea));
    $$('[name=cara_setor]', f).forEach((r) => r.addEventListener('change', cekArea));
    f.elements.tanggal.min = hariIniLokal();

    const unggah = zonaUnggah($('.drop', f), { onError: (t) => pesan(galat, t) });

    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      pesan(galat, ''); pesan(sukses, '');
      const items = {};
      for (const r of baris) {
        const cb = $('[type=checkbox]', r);
        if (!cb.checked) continue;
        const j = cb.value, v = parseFloat($('[type=number]', r).value);
        if (!(v > 0)) return pesan(galat, `Isi perkiraan berat ${namaJenis(j)}.`);
        const rinci = { berat: v, isi: f.elements[`isi_${j}`].value.trim(), kondisi: f.elements[`kondisi_${j}`].value, keterangan: f.elements[`ket_${j}`].value.trim() };
        if (!rinci.isi) return pesan(galat, `Tulis apa isi sampah ${namaJenis(j)} (contoh: botol aqua).`);
        if (!rinci.kondisi) return pesan(galat, `Pilih terpilah atau tercampur untuk ${namaJenis(j)}.`);
        items[j] = rinci;
      }
      if (!Object.keys(items).length) return pesan(galat, 'Pilih minimal satu jenis sampah dan isi perkiraan beratnya.');
      if (!f.elements.tanggal.value) return pesan(galat, 'Isi tanggal setoran.');
      if (!f.elements.jam.value) return pesan(galat, 'Pilih jam setoran.');
      const cara = f.elements.cara_setor.value;
      if (cara === 'dijemput' && !pakai.checked && !f.elements.alamat.value.trim()) return pesan(galat, 'Alamat penjemputan wajib diisi.');

      const fd = new FormData();
      fd.append('items', JSON.stringify(items));
      for (const k of ['tanggal', 'jam', 'catatan']) fd.append(k, f.elements[k].value);
      fd.append('cara_setor', cara);
      fd.append('pakai_akun', String(pakai.checked));
      if (!pakai.checked) for (const k of ['alamat', 'patokan', 'wa']) fd.append(k, f.elements[k].value);
      const foto = f.elements.foto.files[0];
      if (foto) fd.append('foto', foto);

      kirimBtn.disabled = true;
      try {
        await api('/api/pengguna/setoran', { method: 'POST', body: fd });
        f.reset(); unggah.reset(); baris.forEach((r) => { $('[type=number]', r).disabled = true; $('.sub', r).hidden = true; }); total();
        pesan(sukses, 'Setoran berhasil diajukan dan menunggu konfirmasi.');
        render(await api('/api/pengguna/beranda'));
      } catch (er) {
        pesan(galat, er.message);
        kirimBtn.disabled = false;
      }
    });

    const fp = $('#form-profil');
    if (fp) {
      const galatP = $('.err', fp), suksesP = $('.ok', fp), simpanBtn = $('button.btn', fp);
      fp.addEventListener('submit', async (e) => {
        e.preventDefault();
        pesan(galatP, ''); pesan(suksesP, '');
        const data = Object.fromEntries(new FormData(fp));
        if (data.kata_sandi_baru || data.kata_sandi_lama || data.ulangi_kata_sandi) {
          if (!data.kata_sandi_lama) return pesan(galatP, 'Isi kata sandi saat ini untuk mengganti kata sandi.');
          if (data.kata_sandi_baru.length < 8) return pesan(galatP, 'Kata sandi baru minimal 8 karakter.');
          if (data.kata_sandi_baru !== data.ulangi_kata_sandi) return pesan(galatP, 'Ulangi kata sandi baru tidak sama.');
        }
        simpanBtn.disabled = true;
        try {
          await api('/api/pengguna/profil', { method: 'PUT', json: data });
          for (const k of ['kata_sandi_lama', 'kata_sandi_baru', 'ulangi_kata_sandi']) fp.elements[k].value = '';
          pesan(suksesP, 'Pengaturan akun tersimpan.');
          render(await api('/api/pengguna/beranda'));
        } catch (er) {
          pesan(galatP, er.message);
        }
        simpanBtn.disabled = false;
      });
    }

    render(await api('/api/pengguna/beranda'));
  }

  // ── Beranda pemilik ──────────────────────────────────────────────────
  async function berandaPemilik() {
    const selTahun = $('#tahun');

    async function ringkasan() {
      const r = await api('/api/pemilik/ringkasan');
      isi('terkumpul', kg(r.terkumpul)); isi('pengguna_aktif', angka.format(r.pengguna_aktif)); isi('pengunjung', angka.format(r.pengunjung));
    }

    async function grafik(tahun) {
      const g = await api(`/api/pemilik/grafik${tahun ? `?tahun=${tahun}` : ''}`);
      selTahun.innerHTML = g.tahun_tersedia.map((t) => `<option${t === g.tahun ? ' selected' : ''}>${t}</option>`).join('');
      const maks = Math.max(...g.bulan);
      $('[data-grafik]').innerHTML = g.bulan.map((v, i) =>
        `<i style="height:${maks > 0 ? Math.max(2, Math.round((v / maks) * 100)) : 2}%" title="${BULAN[i]} ${g.tahun}: ${kg(v)}"></i>`).join('');
      $('[data-bulan]').innerHTML = BULAN_PENDEK.map((b) => `<span>${b}</span>`).join('');
    }

    async function daftar() {
      const tabel = $('[data-daftar="setoran"]');
      const rows = await api('/api/pemilik/setoran');
      $$('tr', tabel).slice(1).forEach((tr) => tr.remove());
      tabel.insertAdjacentHTML('beforeend', rows.length ? rows.map((r) => `<tr>
        <td><a class="lnk" href="detail-setoran.html?id=${r.id}">${esc(r.nama)}</a></td>
        <td>${r.jenis === 'kelompok' ? 'Kelompok' : 'Individu'}</td><td>${kg(r.bulan_ini)}</td><td>${tgl(r.terakhir)}</td>
        <td>${r.status === 'menunggu'
          ? `<button class="btn s" data-aksi="terima" data-id="${r.id}">Terima</button> <button class="btn s" data-aksi="batal" data-id="${r.id}">Batal</button>`
          : `<span class="badge ${r.status === 'selesai' ? '' : 'x'}">${r.status === 'selesai' ? 'Selesai' : 'Dibatalkan'}</span>`}</td></tr>`).join('')
        : '<tr><td colspan="5">Belum ada pengguna yang menyetor bulan ini.</td></tr>');
    }

    async function pratinjau() {
      const grup = await api('/api/kegiatan?bulan=2');
      $('[data-pratinjau]').innerHTML = grup.length
        ? grup.map((g, i) => `<h3 style="color:var(--gd);margin-top:${i ? 16 : 12}px">${bulanLabel(g.bulan)}</h3><div class="g2" style="grid-template-columns:repeat(2,180px)">${g.item.map((k) =>
          `<div>${ph(k.foto, k.nama, 'Foto kegiatan')}<b>${esc(k.nama)}</b><br><small>${tgl(k.tanggal)}</small></div>`).join('')}</div>`).join('')
        : '<p>Belum ada kegiatan.</p>';
    }

    selTahun.addEventListener('change', () => grafik(selTahun.value));

    $('[data-daftar="setoran"]').addEventListener('click', async (e) => {
      const b = e.target.closest('button[data-aksi]');
      if (!b) return;
      if (b.dataset.aksi === 'batal' && !confirm('Batalkan setoran ini?')) return;
      b.disabled = true;
      try {
        await api(`/api/pemilik/setoran/${b.dataset.id}/${b.dataset.aksi}`, { method: 'POST' });
      } catch (er) { alert(er.message); }
      await Promise.all([ringkasan(), grafik(selTahun.value), daftar()]);
    });

    // Formulir tambah kegiatan
    const f = $('#form-kegiatan'), galat = $('.err', f), sukses = $('.ok', f);
    const unggah = zonaUnggah($('.drop', f), { onError: (t) => pesan(galat, t) });
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      pesan(galat, ''); pesan(sukses, '');
      const tombol = $('button.btn', f);
      tombol.disabled = true;
      try {
        await api('/api/pemilik/kegiatan', { method: 'POST', body: new FormData(f) });
        f.reset(); unggah.reset();
        pesan(sukses, 'Kegiatan tersimpan.');
        await pratinjau();
      } catch (er) { pesan(galat, er.message); }
      tombol.disabled = false;
    });

    await Promise.all([ringkasan(), grafik(), daftar(), pratinjau()]);
  }

  // ── Detail setoran (pemilik): lihat + edit histori & uang nasabah ──
  async function detailSetoran() {
    const id = idDariUrl();
    if (!id) return void (location.href = 'beranda-pemilik.html');
    const f = $('#form-edit'), galat = $('.err', f), sukses = $('.ok', f), galatAksi = $('#galat-aksi');
    const bar = $('[data-aksi-bar]');
    const uangInput = f.elements.nilai_uang;
    let potongan = 0;
    // Daftar harga yang dipakai = bulan dari tanggal setoran (bila bulan itu punya daftar), selain itu bulan berjalan/terbaru.
    let harga;
    try {
      const awal = await api(`/api/pemilik/setoran/${encodeURIComponent(id)}`);
      harga = await api(`/api/harga?periode=${encodeURIComponent(String(awal.tanggal).slice(0, 7))}`);
      if (!harga.ada) harga = await api('/api/harga');
    } catch { harga = await api('/api/harga'); }
    const rincian = barisBarang($('[data-baris]', f), $('[data-tambah]', f), harga.item, {
      sembunyiTidakLaku: true, labelHarga: 'Harga / satuan', isiHargaOtomatis: true,
      saat: () => { const t = rincian?.total(); if (t > 0) { uangInput.value = t; hitung(); } },
    });

    const totalBerat = () => JENIS.reduce((a, j) => a + (parseFloat(f.elements[`berat_${j}`].value) || 0), 0);
    function hitung() {
      isi('total', kg(totalBerat()));
      const nilai = uangInput.value === '' ? null : Number(uangInput.value);
      isi('diterima', nilai == null ? '—' : rupiah(Math.round((nilai * (100 - potongan)) / 100)));
    }
    $$('.rinci', f).forEach((r) => {
      const n = $('[type=number]', r), sub = $('.sub', r);
      n.addEventListener('input', () => { sub.hidden = !(parseFloat(n.value) > 0); hitung(); });
    });
    uangInput.addEventListener('input', hitung);

    const statusInfo = { menunggu: ['badge w', 'Menunggu konfirmasi'], selesai: ['badge', 'Selesai'], dibatalkan: ['badge x', 'Dibatalkan'] };

    async function muat() {
      const d = await api(`/api/pemilik/setoran/${encodeURIComponent(id)}`);
      document.title = `Setoran ${d.pengguna.nama} · ${NAMA_SITUS}`;
      potongan = d.potongan_persen || 0;
      isi('nama', d.pengguna.nama);
      isi('jenis', d.pengguna.jenis === 'kelompok' ? 'Kelompok' : 'Individu');
      const badge = $('[data-isi="status"]');
      badge.className = statusInfo[d.status][0]; badge.textContent = statusInfo[d.status][1];
      isi('diajukan', `Pengajuan setoran masuk pada ${tgl(d.diajukan)}.`);
      JENIS.forEach((j) => {
        const r = d.rincian[j] || {};
        f.elements[`berat_${j}`].value = d.berat[j] || '';
        f.elements[`isi_${j}`].value = r.isi || '';
        f.elements[`kondisi_${j}`].value = r.kondisi || '';
        f.elements[`ket_${j}`].value = r.keterangan || '';
        $(`.rinci[data-jenis="${j}"] .sub`).hidden = !(d.berat[j] > 0);
      });
      rincian.kosongkan();
      d.baris_harga.forEach((x) => rincian.tambah(x));
      uangInput.value = d.nilai_uang ?? '';
      f.elements.status.value = d.status;
      isi('potongan_info', potongan > 0
        ? `Setoran ini dijemput: dikenakan potongan biaya penjemputan ${angka.format(potongan)}% dari nilai uang.`
        : 'Setoran ini diantar sendiri: tanpa potongan biaya.');
      hitung();
      isi('wa', d.wa); isi('email', d.pengguna.email || '-');
      isi('cara_setor', d.cara_setor === 'dijemput' ? 'Dijemput' : 'Antar sendiri');
      isi('tanggal', tgl(d.tanggal)); isi('jam', d.jam);
      isi('alamat', d.alamat || '-'); isi('patokan', d.patokan || '-'); isi('catatan', d.catatan || '-');
      gambar($('[data-isi="foto"]'), d.foto, 'Foto sampah dari pengguna');
      if (!d.foto) $('[data-isi="foto"]').textContent = 'Tidak ada foto';
      bar.hidden = d.status !== 'menunggu';

      const tabel = $('[data-daftar="riwayat_pengguna"]');
      $$('tr', tabel).slice(1).forEach((tr) => tr.remove());
      tabel.insertAdjacentHTML('beforeend', d.riwayat_pengguna.map((r) => `<tr><td><a class="lnk" href="detail-setoran.html?id=${r.id}">${tgl(r.tanggal)}${String(r.id) === String(id) ? ' (ini)' : ''}</a></td><td>${kg(r.total)}</td><td>${r.diterima == null ? '—' : rupiah(r.diterima)}</td><td><span class="${statusInfo[r.status][0]}">${statusInfo[r.status][1]}</span></td></tr>`).join(''));
    }

    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      pesan(galat, ''); pesan(sukses, '');
      const items = {};
      for (const j of JENIS) {
        const v = parseFloat(f.elements[`berat_${j}`].value);
        if (v > 0) items[j] = { berat: v, isi: f.elements[`isi_${j}`].value.trim(), kondisi: f.elements[`kondisi_${j}`].value, keterangan: f.elements[`ket_${j}`].value.trim() };
      }
      if (!Object.keys(items).length) return pesan(galat, 'Isi berat minimal satu jenis sampah.');
      const { data: barisHarga, galat: galatBaris } = rincian.ambil();
      if (galatBaris) return pesan(galat, galatBaris);
      const tombol = $('button.btn:not([type=button])', f);
      tombol.disabled = true;
      try {
        await api(`/api/pemilik/setoran/${encodeURIComponent(id)}`, { method: 'PUT', json: { items, nilai_uang: uangInput.value, status: f.elements.status.value, baris_harga: barisHarga } });
        await muat();
        pesan(sukses, 'Perubahan tersimpan.');
      } catch (er) { pesan(galat, er.message); }
      tombol.disabled = false;
    });

    bar.addEventListener('click', async (e) => {
      const b = e.target.closest('button[data-aksi]');
      if (!b) return;
      if (b.dataset.aksi === 'batal' && !confirm('Batalkan setoran ini?')) return;
      pesan(galatAksi, '');
      $$('button', bar).forEach((x) => { x.disabled = true; });
      try {
        await api(`/api/pemilik/setoran/${encodeURIComponent(id)}/${b.dataset.aksi}`, { method: 'POST' });
        await muat();
      } catch (er) { pesan(galatAksi, er.message); }
      $$('button', bar).forEach((x) => { x.disabled = false; });
    });

    try { await muat(); } catch (e) {
      if (e.status === 404) tidakDitemukan('Setoran tidak ditemukan.', 'beranda-pemilik.html'); else throw e;
    }
  }

  // ── Daftar harga & baris barang ──────────────────────────────────────
  const namaBarang = (h) => (h.deskripsi && h.deskripsi !== h.jenis && !/^cukup jelas$/i.test(h.deskripsi.trim()) ? `${h.jenis} – ${h.deskripsi}` : h.jenis);
  const ROMAWI = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

  /**
   * Daftar baris "pilih barang + jumlah + harga" (dipakai rincian harga setoran & penjualan).
   * Barang dipilih dari daftar harga, atau ketik nama sendiri ("Lain-lain").
   */
  function barisBarang(wadah, tombolTambah, daftarHarga, { sembunyiTidakLaku, labelHarga, isiHargaOtomatis, saat }) {
    const opsi = daftarHarga.filter((h) => !sembunyiTidakLaku || h.harga != null);
    const grup = {};
    opsi.forEach((h) => { (grup[h.kategori] ||= []).push(h); });
    const optHtml = Object.entries(grup).map(([k, arr]) => `<optgroup label="${esc(k)}">${arr.map((h) =>
      `<option value="${h.id}">${esc(namaBarang(h))} (${h.harga != null ? `${rupiah(h.harga)}/` : ''}${esc(h.satuan)})</option>`).join('')}</optgroup>`).join('');
    const byId = new Map(daftarHarga.map((h) => [String(h.id), h]));
    const baris = [];

    function ubah() { saat?.(); }
    function tambah(data = {}) {
      const el = document.createElement('div');
      el.className = 'baris';
      el.innerHTML = `<select class="pil" aria-label="Barang"><option value="">Pilih barang…</option>${optHtml}<option value="lain">Lain-lain (ketik nama)</option></select>
        <input type="number" class="jml" min="0.01" step="0.01" placeholder="Jumlah" aria-label="Jumlah" inputmode="decimal">
        <input type="number" class="hrg" min="0" step="1" placeholder="${esc(labelHarga)}" aria-label="${esc(labelHarga)}" inputmode="numeric">
        <button type="button" class="btn o s" aria-label="Hapus baris">×</button>
        <div class="lain" hidden><input class="nm" placeholder="Nama barang" maxlength="150" aria-label="Nama barang"><select class="sat" aria-label="Satuan"><option>Kg</option><option>Buah</option><option>Unit</option></select></div>
        <small class="st"></small>`;
      const q = (c) => $(c, el);
      const hitung = () => {
        const v = (parseFloat(q('.jml').value) || 0) * (parseFloat(q('.hrg').value) || 0);
        q('.st').textContent = v ? `Subtotal: ${rupiah(Math.round(v))}` : '';
        ubah();
      };
      q('.pil').addEventListener('change', () => {
        const v = q('.pil').value, h = byId.get(v);
        q('.lain').hidden = v !== 'lain';
        q('.jml').placeholder = h ? `Jumlah (${h.satuan})` : 'Jumlah';
        if (h && isiHargaOtomatis && h.harga != null) q('.hrg').value = h.harga;
        hitung();
      });
      q('.jml').addEventListener('input', hitung);
      q('.hrg').addEventListener('input', hitung);
      q('button').addEventListener('click', () => { el.remove(); baris.splice(baris.indexOf(el), 1); ubah(); });
      wadah.appendChild(el);
      baris.push(el);
      // isi awal: harga_id (dari daftar) atau nama/satuan (di luar daftar)
      if (data.harga_id && byId.has(String(data.harga_id)) && (!sembunyiTidakLaku || byId.get(String(data.harga_id)).harga != null || data.harga_satuan != null)) {
        if (!$(`option[value="${data.harga_id}"]`, q('.pil'))) q('.pil').insertAdjacentHTML('beforeend', `<option value="${data.harga_id}">${esc(namaBarang(byId.get(String(data.harga_id))))}</option>`);
        q('.pil').value = String(data.harga_id);
      } else if (data.nama) {
        q('.pil').value = 'lain'; q('.lain').hidden = false; q('.nm').value = data.nama; q('.sat').value = data.satuan || 'Kg';
      }
      if (data.jumlah != null) q('.jml').value = data.jumlah;
      if (data.harga_satuan != null) q('.hrg').value = data.harga_satuan;
      if (data.harga_id && byId.has(String(data.harga_id))) q('.jml').placeholder = `Jumlah (${byId.get(String(data.harga_id)).satuan})`;
      hitung();
      return el;
    }
    tombolTambah.addEventListener('click', () => tambah());

    return {
      tambah,
      kosongkan: () => { baris.splice(0).forEach((b) => b.remove()); ubah(); },
      total: () => baris.reduce((a, el) => a + Math.round((parseFloat($('.jml', el).value) || 0) * (parseFloat($('.hrg', el).value) || 0)), 0),
      /** -> { data: [...], galat: 'pesan' | null } ; baris tanpa barang dilewati */
      ambil() {
        const data = [];
        for (const el of baris) {
          const pil = $('.pil', el).value;
          if (!pil) continue;
          const jumlah = parseFloat($('.jml', el).value), hargaSatuan = $('.hrg', el).value;
          if (!(jumlah > 0)) return { data, galat: 'Isi jumlah untuk setiap barang yang dipilih.' };
          if (hargaSatuan === '' || Number(hargaSatuan) < 0) return { data, galat: 'Isi harga untuk setiap barang yang dipilih.' };
          if (pil === 'lain') {
            const nama = $('.nm', el).value.trim();
            if (!nama) return { data, galat: 'Isi nama barang untuk baris "Lain-lain".' };
            data.push({ nama, satuan: $('.sat', el).value, jumlah, harga_satuan: Number(hargaSatuan) });
          } else data.push({ harga_id: Number(pil), jumlah, harga_satuan: Number(hargaSatuan) });
        }
        return { data, galat: null };
      },
    };
  }

  async function hargaSampah(saya) {
    const pemilik = saya.peran === 'pemilik';
    const tabel = $('[data-daftar="harga"]');
    const cari = $('#cari');
    const galat = $('.err'), sukses = $('.ok');
    const pilihBulan = $('#pilih-bulan');
    const bulanBaru = $('#bulan-baru');
    const YM = /^\d{4}-(0[1-9]|1[0-2])$/;
    const ymBerikut = (ym) => { const t = +ym.slice(0, 4) * 12 + (+ym.slice(5, 7) - 1) + 1; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`; };
    let d = null;   // data bulan yang sedang tampil (GET /api/harga)
    let ym = '';    // bulan yang sedang tampil, 'YYYY-MM'

    const adaPerubahan = () => pemilik && $$('input[data-id]', tabel).some((i) => i.value !== i.dataset.awal);

    function gambarTabel() {
      let kategoriSaatIni = null, noKat = 0, jenisSebelumnya = null;
      const baris = d.item.map((h) => {
        let kepala = '';
        if (h.kategori !== kategoriSaatIni) {
          kategoriSaatIni = h.kategori; jenisSebelumnya = null;
          kepala = `<tr class="kat" style="background:var(--tint);font-weight:700;color:var(--gd)"><td>${ROMAWI[noKat++] || ''}</td><td colspan="5">${esc(h.kategori)}</td></tr>`;
        }
        const jenisTampil = h.jenis !== jenisSebelumnya;
        jenisSebelumnya = h.jenis;
        const harga = pemilik
          ? `<input type="number" min="0" step="100" inputmode="numeric" data-id="${h.id}" data-awal="${h.harga ?? ''}" value="${h.harga ?? ''}" placeholder="Tidak laku" aria-label="Harga ${esc(namaBarang(h))}" style="min-width:110px">`
          : (h.harga != null ? rupiah(h.harga) : '—');
        const q = [h.kategori, h.jenis, h.deskripsi, h.keterangan].join(' ').toLowerCase();
        return `${kepala}<tr data-q="${esc(q)}"><td>${esc(h.no || '')}</td><td>${jenisTampil ? `<b>${esc(h.jenis)}</b>` : ''}</td><td>${esc(h.deskripsi && !/^cukup jelas$/i.test(h.deskripsi) ? h.deskripsi : '')}</td><td>${esc(h.satuan)}</td><td>${harga}</td><td>${esc(h.keterangan || '')}</td></tr>`;
      }).join('');
      let kosong = 'Daftar harga belum tersedia.';
      if (!d.ada && ym) kosong = `Belum ada daftar harga untuk ${bulanLabel(ym)}. Pilih bulan lain pada kolom Periode${pemilik ? ', atau klik "Buat bulan baru" untuk membuatnya' : ''}.`;
      $$('tr', tabel).slice(1).forEach((tr) => tr.remove());
      tabel.insertAdjacentHTML('beforeend', baris || `<tr><td colspan="6">${esc(kosong)}</td></tr>`);
    }

    function tampilkan() {
      // pilihan bulan: semua bulan yang punya daftar, ditambah bulan yang diminta bila belum ada daftarnya
      const semua = [...new Set([...d.bulan, ...(ym ? [ym] : [])])].sort().reverse();
      pilihBulan.innerHTML = semua.length
        ? semua.map((b) => `<option value="${b}">${esc(bulanLabel(b))}${d.bulan.includes(b) ? '' : ' (belum ada)'}</option>`).join('')
        : '<option value="">Belum ada daftar harga</option>';
      pilihBulan.value = ym;
      isi('periode', ym ? bulanLabel(ym) : '—');
      document.title = `Harga Sampah${ym ? ` ${bulanLabel(ym)}` : ''} · ${NAMA_SITUS}`;

      gambarTabel();
      $('[data-isi="catatan"]').innerHTML = d.ada
        ? [`Sampah yang dijemput dipotong ${angka.format(d.potongan_persen)}% dari total keseluruhan nilai sampah.`, ...d.catatan].map((c) => `<li>${esc(c)}</li>`).join('')
        : '';
      cari.dispatchEvent(new Event('input')); // terapkan kembali pencarian yang sedang diketik

      if (pemilik) {
        $('#simpan-harga').disabled = !d.ada;
        $('#hapus-bulan').disabled = !d.ada;
        // usulan bulan baru: bulan yang diminta bila belum ada daftarnya, selain itu bulan setelah yang terbaru
        bulanBaru.value = !d.ada && ym ? ym : ymBerikut(d.bulan[0] || ym || hariIniLokal().slice(0, 7));
      }
      const url = new URL(location.href);
      if (ym) url.searchParams.set('periode', ym); else url.searchParams.delete('periode');
      history.replaceState(null, '', url);
    }

    async function muat(minta) {
      d = await api(`/api/harga${minta ? `?periode=${encodeURIComponent(minta)}` : ''}`);
      ym = d.periode || '';
      tampilkan();
    }

    cari.addEventListener('input', () => {
      const kata = cari.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      let adaTampil = false;
      const semua = $$('tr', tabel).slice(1);
      for (let i = semua.length - 1; i >= 0; i--) {
        const tr = semua[i];
        if (!tr.dataset.q && !tr.classList.contains('kat')) continue; // baris pesan kosong
        if (tr.classList.contains('kat')) { tr.hidden = kata.length > 0 && !adaTampil; adaTampil = false; continue; }
        const cocok = kata.every((k) => tr.dataset.q.includes(k));
        tr.hidden = !cocok;
        if (cocok) adaTampil = true;
      }
    });

    pilihBulan.addEventListener('change', async () => {
      pesan(galat, ''); pesan(sukses, '');
      const tujuan = pilihBulan.value;
      if (!tujuan || tujuan === ym) return;
      if (adaPerubahan() && !confirm('Ada perubahan harga yang belum disimpan. Pindah bulan dan buang perubahan?')) { pilihBulan.value = ym; return; }
      try { await muat(tujuan); } catch (er) { pesan(galat, er.message); pilihBulan.value = ym; }
    });

    const awal = new URLSearchParams(location.search).get('periode');
    try { await muat(YM.test(awal || '') ? awal : ''); } catch { await muat(''); }

    if (pemilik) {
      const bar = $('[data-pemilik-bar]');
      bar.hidden = false; bar.style.display = 'flex';

      $('#simpan-harga').addEventListener('click', async (e) => {
        pesan(galat, ''); pesan(sukses, '');
        const ubah = $$('input[data-id]', tabel).filter((i) => i.value !== i.dataset.awal).map((i) => ({ id: Number(i.dataset.id), harga: i.value }));
        e.target.disabled = true;
        try {
          await api('/api/pemilik/harga', { method: 'PUT', json: { harga: ubah } });
          $$('input[data-id]', tabel).forEach((i) => { i.dataset.awal = i.value; });
          pesan(sukses, ubah.length ? `${ubah.length} harga ${bulanLabel(ym)} diperbarui.` : 'Tidak ada perubahan harga.');
        } catch (er) { pesan(galat, er.message); }
        e.target.disabled = !d.ada;
      });

      $('#buat-bulan').addEventListener('click', async (e) => {
        pesan(galat, ''); pesan(sukses, '');
        const baru = bulanBaru.value;
        if (!YM.test(baru)) return void pesan(galat, 'Pilih bulan baru terlebih dahulu.');
        if (d.bulan.includes(baru)) return void pesan(galat, `Daftar harga ${bulanLabel(baru)} sudah ada. Pilih di kolom Periode.`);
        if (adaPerubahan() && !confirm('Ada perubahan harga yang belum disimpan dan akan dibuang. Lanjutkan?')) return;
        // bulan yang sedang dibuka dipakai sebagai titik awal; bila yang dibuka belum ada daftarnya, pakai bulan terbaru
        const sumber = d.ada ? ym : (d.bulan[0] || null);
        const ket = sumber ? `disalin dari ${bulanLabel(sumber)} (harga dapat diubah setelahnya)` : 'dimulai kosong';
        if (!confirm(`Buat daftar harga ${bulanLabel(baru)}, ${ket}?`)) return;
        e.target.disabled = true;
        try {
          const r = await api('/api/pemilik/harga-periode', { method: 'POST', json: { periode: baru, ...(sumber ? { salin_dari: sumber } : {}) } });
          await muat(baru);
          pesan(sukses, sumber ? `Daftar harga ${bulanLabel(baru)} dibuat (${r.disalin} baris disalin dari ${bulanLabel(sumber)}). Ubah harga yang berbeda lalu klik "Simpan harga".` : `Daftar harga ${bulanLabel(baru)} dibuat (kosong).`);
        } catch (er) { pesan(galat, er.message); }
        e.target.disabled = false;
      });

      $('#hapus-bulan').addEventListener('click', async (e) => {
        pesan(galat, ''); pesan(sukses, '');
        if (!d.ada) return;
        if (!confirm(`Hapus seluruh daftar harga ${bulanLabel(ym)}? Tindakan ini tidak bisa dibatalkan. Rincian harga pada setoran lama tetap tersimpan.`)) return;
        const dihapus = ym;
        e.target.disabled = true;
        try {
          await api(`/api/pemilik/harga-periode/${encodeURIComponent(dihapus)}`, { method: 'DELETE' });
          await muat('');
          pesan(sukses, `Daftar harga ${bulanLabel(dihapus)} dihapus.`);
        } catch (er) { pesan(galat, er.message); }
        e.target.disabled = !d.ada;
      });
    }
  }

  // ── Histori nasabah (pemilik) ────────────────────────────────────────
  async function nasabah() {
    const id = idDariUrl();
    const daftarEl = $('[data-tampilan="daftar"]'), detailEl = $('[data-tampilan="detail"]');
    if (!id) {
      const tabel = $('[data-daftar="nasabah"]'), cari = $('#cari');
      async function muat() {
        const rows = await api(`/api/pemilik/nasabah?q=${encodeURIComponent(cari.value.trim())}`);
        $$('tr', tabel).slice(1).forEach((tr) => tr.remove());
        tabel.insertAdjacentHTML('beforeend', rows.length ? rows.map((r) => `<tr><td><a class="lnk" href="nasabah.html?id=${r.id}">${esc(r.nama)}</a></td><td>${r.jenis === 'kelompok' ? 'Kelompok' : 'Individu'}</td><td>${esc(r.wa)}</td><td>${r.jumlah_setoran}</td><td>${kg(r.total_kg)}</td><td>${rupiah(r.total_uang)}</td><td>${r.terakhir ? tgl(r.terakhir) : '—'}</td></tr>`).join('')
          : '<tr><td colspan="7">Tidak ada nasabah yang cocok.</td></tr>');
      }
      let t;
      cari.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => muat().catch(() => {}), 250); });
      return muat();
    }
    daftarEl.hidden = true; detailEl.hidden = false;
    try {
      const d = await api(`/api/pemilik/nasabah/${encodeURIComponent(id)}`);
      const n = d.nasabah;
      document.title = `${n.nama} · Histori Nasabah · ${NAMA_SITUS}`;
      isi('nama', n.nama); isi('jenis', n.jenis === 'kelompok' ? 'Kelompok' : 'Individu'); isi('bergabung', `Bergabung pada ${tgl(n.bergabung)}.`);
      isi('n_setoran', angka.format(d.ringkasan.jumlah_setoran)); isi('total_kg', kg(d.ringkasan.total_kg)); isi('total_uang', rupiah(d.ringkasan.total_uang));
      isi('wa', n.wa); isi('email', n.email || '-'); isi('pj', n.penanggung_jawab || '-'); isi('patokan', n.patokan || '-');
      isi('alamat', [n.alamat, n.kelurahan_kecamatan, n.kota].filter(Boolean).join(', ') || '-');
      renderRiwayatNasabah($('[data-daftar="riwayat"]'), d.setoran, { linkDetail: true });
    } catch (e) { if (e.status === 404) tidakDitemukan('Nasabah tidak ditemukan.', 'nasabah.html'); else throw e; }
  }

  // ── Penjualan Barang (publik): e-commerce katalog + keranjang + WhatsApp ──
  async function produkPublik(_saya, situs) {
    const daftar = await api('/api/produk');
    const grid = $('[data-daftar="produk"]'), cari = $('#cari-produk');
    const modal = $('#keranjang-modal'), bukaBtn = $('#buka-keranjang'), tutupBtn = $('#tutup-keranjang');
    const bodyKeranjang = $('[data-isi="baris_pesanan"]', modal), footKeranjang = $('#keranjang-foot'), tombol = $('#pesan-wa');
    const KUNCI_LS = 'keranjang_produk';
    const jumlah = new Map(); // id -> jumlah dipesan

    try {
      const saved = JSON.parse(localStorage.getItem(KUNCI_LS) || '{}');
      for (const p of daftar) {
        const n = Math.max(0, Math.min(p.stok, Math.floor(Number(saved[p.id])) || 0));
        if (n > 0) jumlah.set(p.id, n);
      }
    } catch { /* abaikan */ }

    const simpan = () => {
      try { localStorage.setItem(KUNCI_LS, JSON.stringify(Object.fromEntries(jumlah))); } catch { /* abaikan */ }
    };

    function renderProduk() {
      const kata = (cari?.value || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
      const tampil = daftar.filter((p) => !kata.length || kata.every((k) => `${p.nama} ${p.deskripsi || ''}`.toLowerCase().includes(k)));
      if (!daftar.length) { grid.innerHTML = '<p>Belum ada barang yang dijual saat ini. Silakan cek kembali nanti.</p>'; return; }
      if (!tampil.length) { grid.innerHTML = '<p>Tidak ada barang yang cocok dengan pencarian.</p>'; return; }
      grid.innerHTML = tampil.map((p) => {
        const habis = p.stok <= 0;
        const n = jumlah.get(p.id) || 0;
        const kontrol = habis
          ? '<span class="badge x">Stok habis</span>'
          : n > 0
            ? `<div class="qty"><button type="button" data-d="-1" aria-label="Kurangi ${esc(p.nama)}">−</button><input type="number" min="0" max="${p.stok}" value="${n}" inputmode="numeric" aria-label="Jumlah ${esc(p.nama)}"><button type="button" data-d="1" aria-label="Tambah ${esc(p.nama)}"${n >= p.stok ? ' disabled' : ''}>+</button></div>`
            : `<button type="button" class="btn s" data-tambah="${p.id}" style="width:100%">+ Tambah ke Keranjang</button>`;
        return `<div class="card prod-card${habis ? ' stok-habis' : ''}" data-id="${p.id}">${ph(p.foto, p.nama)}<h3>${esc(p.nama)}</h3>${p.deskripsi ? `<small>${esc(p.deskripsi)}</small>` : ''}
          <p class="harga-produk" style="margin:8px 0 2px">${rupiah(p.harga)} <small style="font-weight:400">/ ${esc(p.satuan)}</small></p>
          ${habis ? '' : `<small>Stok: ${angka.format(p.stok)} ${esc(p.satuan)}</small>`}
          <div class="prod-aksi">${kontrol}</div></div>`;
      }).join('');
    }

    function perbaruiKeranjang() {
      const pilih = daftar.filter((p) => (jumlah.get(p.id) || 0) > 0).map((p) => ({ ...p, n: jumlah.get(p.id) }));
      const totalItem = pilih.reduce((a, p) => a + p.n, 0);
      isi('jumlah_keranjang', angka.format(totalItem));
      footKeranjang.hidden = !pilih.length;
      if (!pilih.length) {
        bodyKeranjang.innerHTML = '<p>Keranjang masih kosong. Yuk pilih barang terlebih dahulu.</p>';
        return;
      }
      const total = pilih.reduce((a, p) => a + p.n * p.harga, 0);
      bodyKeranjang.innerHTML = pilih.map((p) => `<div class="cart-item" data-id="${p.id}">
        <div class="cart-item-info"><b>${esc(p.nama)}</b><br><small>${rupiah(p.harga)} / ${esc(p.satuan)} · Subtotal: <b>${rupiah(p.n * p.harga)}</b></small></div>
        <div class="cart-item-ctrl">
          <div class="qty"><button type="button" data-d="-1" aria-label="Kurangi ${esc(p.nama)}">−</button><input type="number" min="1" max="${p.stok}" value="${p.n}" inputmode="numeric" aria-label="Jumlah ${esc(p.nama)}"><button type="button" data-d="1" aria-label="Tambah ${esc(p.nama)}"${p.n >= p.stok ? ' disabled' : ''}>+</button></div>
          <button type="button" class="btn o s" data-hapus="${p.id}" aria-label="Hapus ${esc(p.nama)}">×</button>
        </div>
      </div>`).join('');
      isi('total_pesanan', rupiah(total));
      const pembayaran = $('#pembayaran').value, pengambilan = $('#pengambilan').value;
      const pakaiOngkir = pengambilan !== 'Ambil langsung';
      $('#ongkir-note').hidden = !pakaiOngkir;
      const nama = $('#pemesan').value.trim(), catatan = $('#catatan-pesan').value.trim();
      const teks = `Halo ${NAMA_SITUS}, saya ingin memesan barang berikut:\n\n${pilih.map((p, i) => `${i + 1}. ${p.nama} (${rupiah(p.harga)}/${p.satuan}) × ${p.n} = ${rupiah(p.n * p.harga)}`).join('\n')}\n\nTotal: ${rupiah(total)}${pakaiOngkir ? ' + ongkir' : ''}\nJenis pembayaran: ${pembayaran}\nSistem pengambilan: ${pengambilan}\n\nNama: ${nama || '(isi nama)'}\nAlamat / catatan pengiriman: ${catatan || '(isi alamat, atau tulis "ambil sendiri")'}\n\nMohon konfirmasi ketersediaan stok${pakaiOngkir ? ', ongkir,' : ''} dan cara pembayarannya. Terima kasih.`;
      if (situs.wa_chat) { tombol.href = `https://wa.me/${situs.wa_chat}?text=${encodeURIComponent(teks)}`; tombol.removeAttribute('aria-disabled'); tombol.style.opacity = ''; }
      else { tombol.removeAttribute('href'); tombol.setAttribute('aria-disabled', 'true'); tombol.style.opacity = '.5'; tombol.textContent = 'Nomor WhatsApp belum diatur'; }
    }

    function atur(id, n) {
      const p = daftar.find((x) => x.id === Number(id));
      if (!p) return;
      n = Math.max(0, Math.min(p.stok, Math.floor(Number(n)) || 0));
      if (n > 0) jumlah.set(p.id, n); else jumlah.delete(p.id);
      simpan();
      renderProduk();
      perbaruiKeranjang();
    }

    grid.addEventListener('click', (e) => {
      const tambah = e.target.closest('button[data-tambah]');
      if (tambah) return atur(tambah.dataset.tambah, 1);
      const b = e.target.closest('button[data-d]');
      if (b) { const k = b.closest('[data-id]'); atur(k.dataset.id, (jumlah.get(Number(k.dataset.id)) || 0) + Number(b.dataset.d)); }
    });
    grid.addEventListener('input', (e) => { if (e.target.matches('.qty input')) atur(e.target.closest('[data-id]').dataset.id, e.target.value); });

    bodyKeranjang.addEventListener('click', (e) => {
      const hapus = e.target.closest('button[data-hapus]');
      if (hapus) return atur(hapus.dataset.hapus, 0);
      const b = e.target.closest('button[data-d]');
      if (b) { const k = b.closest('[data-id]'); atur(k.dataset.id, (jumlah.get(Number(k.dataset.id)) || 0) + Number(b.dataset.d)); }
    });
    bodyKeranjang.addEventListener('input', (e) => { if (e.target.matches('.qty input')) atur(e.target.closest('[data-id]').dataset.id, e.target.value); });

    cari?.addEventListener('input', renderProduk);
    bukaBtn.addEventListener('click', () => { modal.hidden = false; });
    tutupBtn.addEventListener('click', () => { modal.hidden = true; });
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.hidden = true; });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !modal.hidden) modal.hidden = true; });
    ['#pemesan', '#catatan-pesan'].forEach((q) => $(q).addEventListener('input', perbaruiKeranjang));
    ['#pembayaran', '#pengambilan'].forEach((q) => $(q).addEventListener('change', perbaruiKeranjang));

    renderProduk();
    perbaruiKeranjang();
  }

  // ── Halaman kelola (pemilik): satu mesin untuk kegiatan, capaian, tips, produk ──
  function kelola({ api: alamat, daftar, detail, baris }) {
    const f = $('#form-kelola'), galat = $('.err', f), sukses = $('.ok', f), tabel = $('[data-daftar="kelola"]');
    const judul = $('[data-judul-form]', f), kirim = $('[data-kirim]', f), batal = $('[data-batal]', f);
    const judulAwal = judul.textContent, jumlahKolom = $$('th', tabel).length;
    const zona = $$('.drop', f).map((z) => zonaUnggah(z, { onError: (t) => pesan(galat, t) }));
    let editId = null, cache = [];

    function modeTambah() {
      editId = null; f.reset(); zona.forEach((z) => z.reset());
      judul.textContent = judulAwal; kirim.textContent = 'Simpan'; batal.hidden = true;
    }
    async function muat() {
      cache = await daftar();
      $$('tr', tabel).slice(1).forEach((tr) => tr.remove());
      tabel.insertAdjacentHTML('beforeend', cache.length
        ? cache.map((r) => `<tr>${baris(r)}<td style="white-space:nowrap"><button class="btn o s" data-edit="${r.id}">Edit</button> <button class="btn o s" data-hapus="${r.id}">Hapus</button></td></tr>`).join('')
        : `<tr><td colspan="${jumlahKolom}">Belum ada data.</td></tr>`);
    }
    async function modeEdit(id) {
      const d = await detail(id, cache);
      f.reset(); zona.forEach((z) => z.reset());
      for (const el of f.elements) {
        if (!el.name || el.type === 'file') continue;
        const v = d[el.name];
        if (el.type === 'checkbox') el.checked = !!v;
        else el.value = Array.isArray(v) ? v.join('\n') : (v ?? '');
      }
      editId = id;
      judul.textContent = `Ubah: ${d.nama || d.judul}`; kirim.textContent = 'Simpan perubahan'; batal.hidden = false;
      pesan(galat, ''); pesan(sukses, '');
      f.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      pesan(galat, ''); pesan(sukses, '');
      const fd = new FormData(f);
      $$('input[type=checkbox]', f).forEach((c) => fd.set(c.name, c.checked ? 'true' : 'false'));
      kirim.disabled = true;
      try {
        await api(editId ? `${alamat}/${editId}` : alamat, { method: editId ? 'PUT' : 'POST', body: fd });
        const baru = !editId;
        modeTambah();
        await muat();
        pesan(sukses, baru ? 'Data ditambahkan.' : 'Perubahan tersimpan.');
      } catch (er) { pesan(galat, er.message); }
      kirim.disabled = false;
    });
    batal.addEventListener('click', modeTambah);
    tabel.addEventListener('click', async (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      try {
        if (b.dataset.edit) await modeEdit(b.dataset.edit);
        else if (b.dataset.hapus) {
          if (!confirm('Hapus data ini? Tindakan ini tidak bisa dibatalkan.')) return;
          await api(`${alamat}/${b.dataset.hapus}`, { method: 'DELETE' });
          if (String(editId) === b.dataset.hapus) modeTambah();
          await muat();
        } else if (b.dataset.stok) {
          await api(`${alamat}/${b.dataset.stok}/stok`, { method: 'POST', json: { delta: Number(b.dataset.delta) } });
          await muat();
        }
      } catch (er) { pesan(galat, er.message); }
    });
    return muat();
  }

  const ambil = (url) => () => api(url);
  const rinci = (url) => (id) => api(`${url}/${encodeURIComponent(id)}`);
  const kelolaKegiatan = () => kelola({
    api: '/api/pemilik/kegiatan',
    daftar: async () => (await api('/api/kegiatan')).flatMap((g) => g.item),
    detail: rinci('/api/kegiatan'),
    baris: (r) => `<td>${tgl(r.tanggal)}</td><td>${esc(r.nama)}</td>`,
  });
  const kelolaCapaian = () => kelola({
    api: '/api/pemilik/capaian', daftar: ambil('/api/capaian'), detail: rinci('/api/capaian'),
    baris: (r) => `<td>${esc(r.nama)}</td><td>${esc([r.pemberi, r.tahun].filter(Boolean).join(' · '))}</td>`,
  });
  const kelolaTips = () => kelola({
    api: '/api/pemilik/tips', daftar: ambil('/api/tips'), detail: rinci('/api/tips'),
    baris: (r) => `<td>${esc(r.id)}</td><td>${esc(r.judul)}</td><td><span class="badge">${esc(r.kategori)}</span></td>`,
  });
  const kelolaProduk = () => kelola({
    api: '/api/pemilik/produk', daftar: ambil('/api/pemilik/produk'),
    detail: async (id, cache) => cache.find((r) => String(r.id) === String(id)),
    baris: (r) => `<td>${esc(r.nama)}${r.deskripsi ? `<br><small>${esc(r.deskripsi)}</small>` : ''}</td><td>${rupiah(r.harga)}<br><small>/ ${esc(r.satuan)}</small></td>
      <td style="white-space:nowrap"><button class="btn o s" data-stok="${r.id}" data-delta="-1" aria-label="Kurangi stok">−</button> <b${r.stok === 0 ? ' style="color:#7a1d14"' : ''}>${angka.format(r.stok)}</b> <button class="btn o s" data-stok="${r.id}" data-delta="1" aria-label="Tambah stok">+</button></td>
      <td><span class="badge ${r.aktif ? '' : 'x'}">${r.aktif ? 'Tampil' : 'Disembunyikan'}</span></td>`,
  });

  async function editTentang() {
    const ft = $('#form-tentang'), fk = $('#form-kontak');
    const [t, situs] = await Promise.all([api('/api/tentang'), api('/api/situs')]);
    if (t) {
      ft.elements.paragraf.value = (t.paragraf || []).join('\n\n');
      for (const k of ['visi', 'misi', 'lokasi_jam']) ft.elements[k].value = t[k] || '';
    }
    for (const k of ['wa', 'email', 'alamat', 'instagram']) fk.elements[k].value = situs[k] || '';

    const galat = $('.err', ft), sukses = $('.ok', ft);
    const zona = zonaUnggah($('.drop', ft), { onError: (x) => pesan(galat, x) });
    ft.addEventListener('submit', async (e) => {
      e.preventDefault();
      pesan(galat, ''); pesan(sukses, '');
      const fd = new FormData();
      fd.set('paragraf', JSON.stringify(ft.elements.paragraf.value.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean)));
      for (const k of ['visi', 'misi', 'lokasi_jam']) fd.set(k, ft.elements[k].value);
      if (ft.elements.foto.files[0]) fd.set('foto', ft.elements.foto.files[0]);
      const b = $('button.btn', ft); b.disabled = true;
      try { await api('/api/pemilik/tentang', { method: 'PUT', body: fd }); zona.reset(); pesan(sukses, 'Tentang Kami tersimpan.'); } catch (er) { pesan(galat, er.message); }
      b.disabled = false;
    });

    const galatK = $('.err', fk), suksesK = $('.ok', fk);
    fk.addEventListener('submit', async (e) => {
      e.preventDefault();
      pesan(galatK, ''); pesan(suksesK, '');
      const b = $('button.btn', fk); b.disabled = true;
      try {
        await api('/api/pemilik/situs', { method: 'PUT', json: Object.fromEntries(['wa', 'email', 'alamat', 'instagram'].map((k) => [k, fk.elements[k].value])) });
        pesan(suksesK, 'Kontak tersimpan.');
      } catch (er) { pesan(galatK, er.message); }
      b.disabled = false;
    });
  }

  // ── Kerja Sama (mitra) ───────────────────────────────────────────────
  const NAMA_JENIS = { plastik: 'Plastik', kertas: 'Kertas', logam: 'Logam', kaca: 'Kaca', organik: 'Organik', lainnya: 'Lainnya (barang per unit)' };
  const jenisTampil = (j) => NAMA_JENIS[j] || j;
  const tglIso = (iso) => tgl(new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Asia/Jakarta' }));

  /** Diagram lingkaran (SVG) + legenda dari [{ jenis, berat, persen }]; irisan berwarna lewat kelas .j-<jenis>. */
  function gambarPie(wadah, legenda, data) {
    const irisan = data.filter((d) => d.berat > 0);
    const total = irisan.reduce((a, d) => a + d.berat, 0);
    const R = 95, C = 100;
    if (!total) {
      wadah.innerHTML = `<svg viewBox="0 0 200 200" aria-hidden="true"><circle class="kosong" cx="${C}" cy="${C}" r="${R}"/><text x="${C}" y="${C + 4}" text-anchor="middle" font-size="11" fill="#555">Belum ada data</text></svg>`;
      wadah.setAttribute('aria-label', 'Belum ada data sampah');
      legenda.innerHTML = '';
      return;
    }
    let sudut = -Math.PI / 2;
    const titik = (a) => `${(C + R * Math.cos(a)).toFixed(3)} ${(C + R * Math.sin(a)).toFixed(3)}`;
    const bagian = irisan.map((d) => {
      const frak = d.berat / total;
      const judul = `<title>${esc(jenisTampil(d.jenis))}: ${angka.format(d.persen)}% (${kg(d.berat)})</title>`;
      if (frak > 0.9999) return `<circle class="j-${esc(d.jenis)}" cx="${C}" cy="${C}" r="${R}">${judul}</circle>`;
      const awal = sudut;
      sudut += frak * 2 * Math.PI;
      return `<path class="j-${esc(d.jenis)}" d="M ${C} ${C} L ${titik(awal)} A ${R} ${R} 0 ${frak > 0.5 ? 1 : 0} 1 ${titik(sudut)} Z">${judul}</path>`;
    });
    wadah.innerHTML = `<svg viewBox="0 0 200 200" aria-hidden="true">${bagian.join('')}</svg>`;
    wadah.setAttribute('aria-label', `Diagram lingkaran jenis sampah: ${irisan.map((d) => `${jenisTampil(d.jenis)} ${angka.format(d.persen)}%`).join(', ')}`);
    legenda.innerHTML = irisan.map((d) => `<li class="j-${esc(d.jenis)}"><span class="sw"></span>${esc(jenisTampil(d.jenis))}<b>${angka.format(d.persen)}%</b></li>`).join('');
  }

  async function kerjaSama() {
    const pStatus = api('/api/mitra/saya').catch(() => ({ masuk: false })); // diminta bersamaan dengan daftar mitra
    const daftar = await api('/api/mitra');
    $('[data-daftar="mitra"]').innerHTML = daftar.length
      ? daftar.map((m) => `<a class="card" href="detail-kerja-sama.html?id=${m.id}">${ph(m.foto, m.nama)}${m.bidang ? `<span class="badge">${esc(m.bidang)}</span>` : ''}<h3>${esc(m.nama)}</h3><small>${m.terakhir ? `Terakhir menyetor ${tgl(m.terakhir)}` : 'Belum ada setoran'}<br>${angka.format(m.persen)}% dari seluruh sampah</small></a>`).join('')
      : '<p>Belum ada mitra kerja sama.</p>';

    // Pendaftaran mitra: hanya pengguna biasa yang masuk; status ditentukan server.
    const kotak = $('#kotak-mitra'), info = $('[data-mitra-info]', kotak), tombolMasuk = $('[data-mitra-masuk]', kotak), f = $('#form-mitra');
    const galat = $('.err', f), sukses = $('.ok', f);
    const unggah = zonaUnggah($('.drop', f), { onError: (t) => pesan(galat, t) });

    async function tampilkan(minta = api('/api/mitra/saya').catch(() => ({ masuk: false }))) {
      const s = await minta;
      f.hidden = true; tombolMasuk.hidden = true;
      if (!s.masuk) {
        info.textContent = 'Untuk mendaftar sebagai mitra, masuk atau buat akun pengguna terlebih dahulu.';
        tombolMasuk.hidden = false;
      } else if (s.peran === 'pemilik') {
        info.textContent = 'Akun pemilik tidak perlu mendaftar sebagai mitra. Tinjau pendaftar di halaman Kelola Mitra.';
        tombolMasuk.href = 'kelola-mitra.html'; tombolMasuk.textContent = 'Kelola mitra'; tombolMasuk.hidden = false;
      } else if (s.status === 'menunggu') {
        info.textContent = `Pendaftaran mitra "${s.data.nama_tampil}" sedang menunggu persetujuan pemilik.`;
      } else if (s.status === 'diterima') {
        info.textContent = `Terima kasih, "${s.data.nama_tampil}" sudah menjadi mitra kerja sama.`;
      } else {
        info.textContent = s.status === 'ditolak'
          ? 'Pendaftaran mitra sebelumnya tidak disetujui. Kamu bisa memperbarui data dan mendaftar lagi.'
          : 'Isi formulir berikut. Pemilik akan meninjau pendaftaranmu sebelum tampil di halaman ini.';
        if (s.data) { f.nama_tampil.value = s.data.nama_tampil || ''; f.bidang.value = s.data.bidang || ''; f.deskripsi.value = s.data.deskripsi || ''; }
        f.hidden = false;
      }
    }

    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      pesan(galat, ''); pesan(sukses, '');
      const tombol = $('button.btn', f);
      tombol.disabled = true;
      try {
        await api('/api/mitra/daftar', { method: 'POST', body: new FormData(f) });
        f.reset(); unggah.reset();
        await tampilkan();
        pesan($('[data-mitra-info]', kotak), 'Pendaftaran terkirim. Pemilik akan meninjau dan memberi kabar lewat WhatsApp.');
      } catch (er) { pesan(galat, er.message); }
      tombol.disabled = false;
    });
    await tampilkan(pStatus);
  }

  async function detailKerjaSama() {
    const id = idDariUrl();
    if (!id) return void (location.href = 'kerja-sama.html');
    try {
      const m = await api(`/api/mitra/${encodeURIComponent(id)}`);
      document.title = `${m.nama} · ${NAMA_SITUS}`;
      isi('nama', m.nama); isi('bidang', m.bidang || ''); isi('deskripsi', m.deskripsi || '');
      $('.badge[data-isi="bidang"]').hidden = !m.bidang;
      isi('terakhir', m.terakhir ? tgl(m.terakhir) : 'Belum ada setoran');
      isi('persen', `${angka.format(m.persen_keseluruhan)}%`);
      gambar($('[data-isi="foto"]'), m.foto, m.nama);
      gambarPie($('[data-pie]'), $('[data-legend]'), m.jenis);

      const tabel = $('[data-daftar="jenis"]');
      $$('tr', tabel).slice(1).forEach((tr) => tr.remove());
      const rp = (n) => (n > 0 ? rupiah(n) : '–');
      tabel.insertAdjacentHTML('beforeend', m.jenis.length
        ? m.jenis.map((j) => `<tr class="j-${esc(j.jenis)}"><td><span class="legend" style="display:inline"><span class="sw" style="display:inline-block;margin-right:8px;vertical-align:-1px"></span></span>${esc(jenisTampil(j.jenis))}</td>`
          + `<td class="num">${j.berat > 0 ? `${angka.format(j.persen)}%` : '–'}</td><td class="num">${j.berat > 0 ? kg(j.berat) : '–'}</td>`
          + `<td class="num">${j.harga_per_kg ? rupiah(j.harga_per_kg) : '–'}</td><td class="num">${rp(j.total_harga)}</td></tr>`).join('')
          + `<tfoot><tr><td>Total</td><td class="num">${angka.format(100)}%</td><td class="num">${kg(m.berat_total)}</td><td></td><td class="num">${rp(m.total_harga)}</td></tr></tfoot>`
        : '<tr><td colspan="5">Belum ada setoran yang selesai.</td></tr>');
    } catch (e) { if (e.status === 404) tidakDitemukan('Mitra tidak ditemukan.', 'kerja-sama.html'); else throw e; }
  }

  async function kelolaMitra() {
    const tabel = $('[data-daftar="kelola-mitra"]'), galat = $('.err', tabel.closest('.card'));
    const status = { menunggu: '<span class="badge w">Menunggu</span>', diterima: '<span class="badge">Diterima</span>', ditolak: '<span class="badge x">Ditolak</span>' };
    async function muat() {
      const rows = await api('/api/pemilik/mitra');
      $$('tr', tabel).slice(1).forEach((tr) => tr.remove());
      tabel.insertAdjacentHTML('beforeend', rows.length ? rows.map((r) => `<tr>
        <td><b>${esc(r.nama)}</b>${r.bidang ? `<br><small>${esc(r.bidang)}</small>` : ''}
          <details><summary>Deskripsi</summary><p>${esc(r.deskripsi || '-')}</p></details></td>
        <td>${esc(r.nama_akun)} · ${r.jenis === 'kelompok' ? 'Kelompok' : 'Individu'}<br><small>${esc(r.wa)}${r.email ? `<br>${esc(r.email)}` : ''}${r.kota ? `<br>${esc(r.kota)}` : ''}</small></td>
        <td>${tglIso(r.diajukan_pada)}</td><td>${status[r.status]}</td>
        <td>${r.status === 'menunggu'
          ? `<button class="btn s" data-aksi="terima" data-id="${r.id}">Terima</button> <button class="btn s" data-aksi="tolak" data-id="${r.id}">Tolak</button>`
          : r.status === 'diterima'
            ? `<a class="btn s o" href="detail-kerja-sama.html?id=${r.id}">Lihat</a> <button class="btn s o" data-aksi="cabut" data-id="${r.id}">Cabut</button>`
            : `<button class="btn s" data-aksi="terima" data-id="${r.id}">Terima</button>`}</td></tr>`).join('')
        : '<tr><td colspan="5">Belum ada yang mendaftar sebagai mitra.</td></tr>');
    }
    tabel.addEventListener('click', async (e) => {
      const b = e.target.closest('button[data-aksi]');
      if (!b) return;
      const tanya = { tolak: 'Tolak pendaftaran mitra ini?', cabut: 'Cabut status mitra? Mitra tidak lagi tampil di halaman Kerja Sama (akun penggunanya tetap ada).' }[b.dataset.aksi];
      if (tanya && !confirm(tanya)) return;
      b.disabled = true; pesan(galat, '');
      try { await api(`/api/pemilik/mitra/${b.dataset.id}/${b.dataset.aksi}`, { method: 'POST' }); } catch (er) { pesan(galat, er.message); }
      await muat();
    });
    await muat();
  }

  // ── Pelatihan dan Edukasi: formulir pengajuan, dikirim ke pemilik lewat WhatsApp ──
  function pelatihanEdukasi(_saya, situs) {
    const f = $('#form-pelatihan'), galat = $('.err', f), sukses = $('.ok', f);
    const lain = $('[data-lain]', f), lainInput = f.elements.jenis_lain;
    f.elements.jenis.addEventListener('change', () => {
      lain.hidden = f.elements.jenis.value !== 'lain';
      if (lain.hidden) lainInput.value = ''; else lainInput.focus();
    });
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      pesan(galat, ''); pesan(sukses, '');
      const orang = Math.floor(Number(f.elements.jumlah_orang.value));
      const jam = Number(f.elements.jumlah_jam.value);
      const pilihan = f.elements.jenis.value;
      const jenis = pilihan === 'lain' ? lainInput.value.trim() : pilihan;
      const konsumsi = f.elements.konsumsi.value;
      if (!(orang >= 1)) return pesan(galat, 'Isi jumlah peserta (minimal 1 orang).');
      if (!(jam > 0)) return pesan(galat, 'Isi lama pelatihan dalam jam.');
      if (!pilihan) return pesan(galat, 'Pilih jenis pelatihan.');
      if (!jenis) return pesan(galat, 'Tulis jenis pelatihan yang kamu inginkan.');
      if (!konsumsi) return pesan(galat, 'Pilih konsumsi.');
      if (!situs.wa_chat) return pesan(galat, 'Nomor WhatsApp pemilik belum diatur, pengajuan belum bisa dikirim.');
      const teks = `Halo ${NAMA_SITUS}, saya ingin mengajukan pelatihan dan edukasi:\n\nJumlah peserta: ${angka.format(orang)} orang\nLama pelatihan: ${angka.format(jam)} jam\nJenis pelatihan: ${jenis}\nKonsumsi: ${konsumsi}\n\nMohon informasi mengenai jadwal dan biayanya. Terima kasih.`;
      window.open(`https://wa.me/${situs.wa_chat}?text=${encodeURIComponent(teks)}`, '_blank', 'noopener');
      pesan(sukses, 'WhatsApp dibuka dengan pengajuanmu. Tekan kirim di WhatsApp untuk menyelesaikannya.');
    });
  }

  // ── Donasi: program yang bisa didukung (berbeda dari kegiatan) ────────────────
  const persenDonasi = (p) => (p.target ? (p.terkumpul / p.target) * 100 : null);
  const barDonasi = (p) => {
    const pr = persenDonasi(p);
    return pr == null
      ? '<div class="bar tanpa" aria-hidden="true"><i></i></div>'
      : `<div class="bar" role="progressbar" aria-label="Dana terkumpul" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.min(100, Math.round(pr))}"><i style="width:${Math.min(100, pr).toFixed(1)}%"></i></div>`;
  };
  const danaDonasi = (p) => `<div class="dana"><b>${rupiah(p.terkumpul)}</b>${p.target
    ? `<small>dari ${rupiah(p.target)} · ${angka.format(Math.floor(persenDonasi(p)))}%</small>`
    : '<span class="tak" role="img" aria-label="Tanpa target">∞</span>'}</div>`;
  const kartuDonasi = (p) => `<a class="card donasi-kartu" href="bayar-donasi.html?id=${p.id}">${ph(p.foto, p.nama, 'Foto program')}<h3>${esc(p.nama)}</h3>${barDonasi(p)}${danaDonasi(p)}</a>`;

  async function donasi() {
    const semua = await api('/api/donasi');
    const wadah = $('[data-daftar="donasi-daftar"]'), alat = $('.donasi-alat');
    const filter = $('#filter-donasi'), urut = $('#urut-donasi'), tampilan = $('#tampilan-donasi');

    const unggulan = semua.filter((p) => p.pilihan);
    $('#bagian-pilihan').hidden = !unggulan.length;
    $('[data-daftar="donasi-pilihan"]').innerHTML = unggulan.map(kartuDonasi).join('');
    alat.hidden = !semua.length;

    const FILTER = { semua: () => true, pilihan: (p) => p.pilihan, target: (p) => !!p.target, tanpa: (p) => !p.target };
    const URUT = {
      terbaru: () => 0, // urutan dari server sudah terbaru dulu (sort stabil)
      dana: (a, b) => b.terkumpul - a.terkumpul,
      progres: (a, b) => (persenDonasi(b) ?? -1) - (persenDonasi(a) ?? -1),
    };
    function render() {
      if (!semua.length) { wadah.innerHTML = '<p>Belum ada program donasi saat ini. Silakan cek kembali nanti.</p>'; return; }
      const hasil = semua.filter(FILTER[filter.value]).sort(URUT[urut.value]);
      wadah.innerHTML = hasil.length ? hasil.map(kartuDonasi).join('') : '<p>Tidak ada program yang cocok dengan filter.</p>';
    }
    [filter, urut].forEach((el) => el.addEventListener('change', render));
    tampilan.addEventListener('click', () => {
      const kotak = wadah.classList.toggle('grid');
      wadah.classList.toggle('list', !kotak);
      tampilan.textContent = kotak ? 'Tampilan daftar' : 'Tampilan kotak';
    });
    render();
  }

  // Halaman pembayaran: ringkasan program + (QR / rekening yang tertulis di HTML)
  async function bayarDonasi() {
    const id = idDariUrl();
    if (!id) return void (location.href = 'donasi.html');
    try {
      const p = await api(`/api/donasi/${encodeURIComponent(id)}`);
      document.title = `Donasi: ${p.nama} · ${NAMA_SITUS}`;
      isi('nama', p.nama); isi('deskripsi', p.deskripsi || '');
      gambar($('[data-isi="foto"]'), p.foto, p.nama);
      $('[data-dana]').innerHTML = barDonasi(p) + danaDonasi(p);
    } catch (e) { if (e.status === 404) tidakDitemukan('Program donasi tidak ditemukan.', 'donasi.html'); else throw e; }
  }

  const kelolaPendukung = () => kelola({
    api: '/api/pemilik/pendukung', daftar: ambil('/api/pemilik/pendukung'),
    detail: async (id, cache) => cache.find((r) => String(r.id) === String(id)),
    baris: (r) => `<td>${r.foto ? `<img src="${esc(r.foto)}" alt="" style="height:32px;max-width:80px;object-fit:contain;display:block">` : '–'}</td>
      <td>${esc(r.nama)}</td>
      <td>${esc(NAMA_KELOMPOK[r.kategori] || r.kategori)}</td>
      <td><span class="badge ${r.aktif ? '' : 'x'}">${r.aktif ? 'Tampil' : 'Disembunyikan'}</span></td>`,
  });

  const kelolaDonasi = () => kelola({
    api: '/api/pemilik/donasi', daftar: ambil('/api/pemilik/donasi'),
    detail: async (id, cache) => cache.find((r) => String(r.id) === String(id)),
    baris: (r) => `<td>${esc(r.nama)}${r.pilihan ? '<br><span class="badge">Pilihan</span>' : ''}</td>
      <td>${rupiah(r.terkumpul)}<br><small>${r.target ? `dari ${rupiah(r.target)}` : 'Tanpa target (∞)'}</small></td>
      <td><span class="badge ${r.aktif ? '' : 'x'}">${r.aktif ? 'Tampil' : 'Disembunyikan'}</span></td>`,
  });

  // ── Mulai ────────────────────────────────────────────────────────────
  const HALAMAN = {
    'index.html': beranda, 'tentang-kami.html': tentang, 'kegiatan.html': kegiatan, 'detail-kegiatan.html': detailKegiatan,
    'capaian.html': capaian, 'detail-capaian.html': detailCapaian, 'tips-pengolahan.html': tips, 'detail-tips.html': detailTips,
    'harga-sampah.html': hargaSampah, 'nasabah.html': nasabah, 'penjualan.html': produkPublik, 'kelola-kegiatan.html': kelolaKegiatan, 'kelola-capaian.html': kelolaCapaian,
    'kelola-tips.html': kelolaTips, 'kelola-produk.html': kelolaProduk, 'edit-tentang.html': editTentang,
    'kerja-sama.html': kerjaSama, 'detail-kerja-sama.html': detailKerjaSama, 'kelola-mitra.html': kelolaMitra,
    'pelatihan-edukasi.html': pelatihanEdukasi,
    'donasi.html': donasi, 'bayar-donasi.html': bayarDonasi, 'kelola-donasi.html': kelolaDonasi, 'kelola-pendukung.html': kelolaPendukung,
    'masuk.html': masuk, 'beranda-pengguna.html': berandaPengguna, 'beranda-pemilik.html': berandaPemilik, 'detail-setoran.html': detailSetoran,
  };
  const TERLINDUNGI = new Set(['beranda-pengguna.html', 'beranda-pemilik.html', 'detail-setoran.html', 'nasabah.html',
    'kelola-kegiatan.html', 'kelola-capaian.html', 'kelola-tips.html', 'kelola-produk.html', 'kelola-mitra.html', 'kelola-donasi.html', 'kelola-pendukung.html', 'edit-tentang.html']);

  // Halaman publik yang tidak membaca `saya`/`situs` boleh mengambil datanya bersamaan dengan /api/saya & /api/situs
  // (sebelumnya tiga permintaan berurutan: saya → situs → data halaman).
  const BUTUH_ARGUMEN = new Set(['harga-sampah.html', 'penjualan.html', 'pelatihan-edukasi.html']);

  async function mulai() {
    const nama = location.pathname.split('/').pop() || 'index.html';
    const halaman = HALAMAN[nama];
    let pindah = false, gagal = false;
    siapkanFooter();
    siapkanKerangka();
    hubungkanLabel();
    kelompokkanMenu();
    menuRingkas();
    try {
      const pSaya = api('/api/saya').catch(() => ({ masuk: false })); // tampilan publik tetap jalan
      const pSitus = api('/api/situs').catch(() => ({}));
      const jalankan = (...arg) => (async () => halaman?.(...arg))().then(() => null, (e) => e);
      const paralel = halaman && !TERLINDUNGI.has(nama) && !BUTUH_ARGUMEN.has(nama);
      const pHalaman = paralel ? jalankan() : null;

      const saya = await pSaya;
      if (TERLINDUNGI.has(nama) && !saya.masuk) { pindah = true; location.href = 'masuk.html'; return; }
      navigasi(saya);
      root.classList.remove('memuat-nav');

      const situs = await pSitus;
      kontakFooter(situs);
      tombolWa(situs, saya);
      if (!TERLINDUNGI.has(nama) && saya.peran !== 'pemilik') fetch('/api/kunjungan', { method: 'POST', credentials: 'same-origin', keepalive: true }).catch(() => {});

      const galat = paralel ? await pHalaman : await jalankan(saya, situs);
      if (galat?.status === 401) { pindah = true; location.href = 'masuk.html'; return; }
      if (galat) { console.warn('Gagal memuat data halaman:', galat.message); gagal = true; }
    } finally {
      if (!pindah) selesaiMemuat(gagal); // saat berpindah halaman, jangan perlihatkan placeholder sekilas
    }
  }
  mulai();
})();
