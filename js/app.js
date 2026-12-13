/* Bank Sampah Induk New Normal — penghubung halaman statis ke API.
 * Markup HTML tetap apa adanya (placeholder "[...]" menjadi isi awal); skrip ini hanya mengisinya
 * dengan data dari server, menangani formulir, dan mengatur status masuk di navigasi. */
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
        masuk.outerHTML = `<div class="user"><span class="badge">${saya.peran === 'pemilik' ? 'Pemilik' : 'Pengguna'}</span><a class="btn o" href="index.html">Keluar</a></div>`;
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

  function kontakFooter(situs) {
    const peta = { '[NOMOR WA]': situs.wa, '[EMAIL]': situs.email, '[ALAMAT BANK SAMPAH]': situs.alamat, '[AKUN INSTAGRAM]': situs.instagram };
    const w = document.createTreeWalker($('footer'), NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      for (const [kode, nilai] of Object.entries(peta)) {
        if (nilai && n.nodeValue.includes(kode)) n.nodeValue = n.nodeValue.replace(kode, nilai);
      }
    }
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
  async function beranda() {
    const r = await api('/api/ringkasan');
    ['total', 'plastik', 'kertas', 'logam_kaca'].forEach((k) => isi(k, kg(r[k])));
  }

  async function tentang() {
    const t = await api('/api/tentang');
    if (!t) return; // belum diisi pemilik: placeholder bawaan tetap tampil
    if (t.paragraf.length) $('[data-tentang="paragraf"]').innerHTML = t.paragraf.map((p) => `<p>${esc(p)}</p>`).join('');
    ['visi', 'misi', 'lokasi_jam'].forEach((k) => { if (t[k]) $(`[data-tentang="${k}"]`).textContent = t[k]; });
    gambar($('[data-tentang="foto"]'), t.foto, 'Foto bank sampah');
  }

  async function kegiatan() {
    const grup = await api('/api/kegiatan');
    $('[data-daftar="kegiatan"]').innerHTML = grup.length
      ? grup.map((g) => `<h2 class="mt" style="margin-top:28px;margin-bottom:12px">${bulanLabel(g.bulan)}</h2><div class="g3">${g.item.map((k) =>
        `<a class="card" href="detail-kegiatan.html?id=${k.id}">${ph(k.foto, k.nama)}<h3>${esc(k.nama)}</h3><small>${tgl(k.tanggal)}</small></a>`).join('')}</div>`).join('')
      : '<p>Belum ada kegiatan.</p>';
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
      const tabel = $('[data-daftar="riwayat"]');
      $$('tr', tabel).slice(1).forEach((tr) => tr.remove());
      const status = { selesai: ['', 'Selesai'], menunggu: ['w', 'Menunggu konfirmasi'], dibatalkan: ['x', 'Dibatalkan'] };
      let terakhir = null;
      tabel.insertAdjacentHTML('beforeend', d.riwayat.length
        ? d.riwayat.map((r) => {
          const pertama = r.id !== terakhir;
          terakhir = r.id;
          const uang = !pertama ? '' : r.diterima == null ? '—'
            : `${rupiah(r.diterima)}${r.potongan_persen > 0 ? `<br><small>setelah potongan ${angka.format(r.potongan_persen)}%</small>` : ''}`;
          const rinci = [r.isi, r.kondisi && namaJenisKondisi(r.kondisi)].filter(Boolean).join(' · ') + (r.keterangan ? ` (${r.keterangan})` : '');
          return `<tr><td>${tgl(r.tanggal)}</td><td>${esc(namaJenis(r.jenis))}${rinci ? `<br><small>${esc(rinci)}</small>` : ''}</td><td>${kg(r.berat_kg)}</td><td><span class="badge ${status[r.status][0]}">${status[r.status][1]}</span></td><td>${uang}</td></tr>`;
        }).join('')
        : '<tr><td colspan="5">Belum ada setoran.</td></tr>');
      profil = d.profil;
      pakaiAkun();
      kirimBtn.disabled = d.ada_menunggu;
      pesan(info, d.ada_menunggu ? 'Setoran sebelumnya masih menunggu konfirmasi. Kamu bisa mengajukan lagi setelah diproses.' : '');
    }
    const namaJenisKondisi = (k) => (k === 'tercampur' ? 'Tercampur' : 'Terpilah');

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
    const harga = await api('/api/harga');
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
    const d = await api('/api/harga');
    const pemilik = saya.peran === 'pemilik';
    isi('periode', d.periode || '—');
    const tabel = $('[data-daftar="harga"]');
    const cari = $('#cari');
    const galat = $('.err'), sukses = $('.ok');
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
    $$('tr', tabel).slice(1).forEach((tr) => tr.remove());
    tabel.insertAdjacentHTML('beforeend', baris || '<tr><td colspan="6">Daftar harga belum tersedia.</td></tr>');

    $('[data-isi="catatan"]').innerHTML = [`Sampah yang dijemput dipotong ${angka.format(d.potongan_persen)}% dari total keseluruhan nilai sampah.`, ...d.catatan]
      .map((c) => `<li>${esc(c)}</li>`).join('');

    cari.addEventListener('input', () => {
      const kata = cari.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      let adaTampil = false;
      const semua = $$('tr', tabel).slice(1);
      for (let i = semua.length - 1; i >= 0; i--) {
        const tr = semua[i];
        if (tr.classList.contains('kat')) { tr.hidden = kata.length > 0 && !adaTampil; adaTampil = false; continue; }
        const cocok = kata.every((k) => tr.dataset.q.includes(k));
        tr.hidden = !cocok;
        if (cocok) adaTampil = true;
      }
    });

    if (pemilik) {
      const bar = $('[data-pemilik-bar]');
      bar.hidden = false; bar.style.display = 'flex';
      $('#periode').value = d.periode || '';
      $('#simpan-harga').addEventListener('click', async (e) => {
        pesan(galat, ''); pesan(sukses, '');
        const ubah = $$('input[data-id]', tabel).filter((i) => i.value !== i.dataset.awal).map((i) => ({ id: Number(i.dataset.id), harga: i.value }));
        e.target.disabled = true;
        try {
          await api('/api/pemilik/harga', { method: 'PUT', json: { periode: $('#periode').value, harga: ubah } });
          $$('input[data-id]', tabel).forEach((i) => { i.dataset.awal = i.value; });
          isi('periode', $('#periode').value || '—');
          pesan(sukses, ubah.length ? `${ubah.length} harga diperbarui.` : 'Tidak ada perubahan harga.');
        } catch (er) { pesan(galat, er.message); }
        e.target.disabled = false;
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
      const st = { selesai: ['', 'Selesai'], menunggu: ['w', 'Menunggu konfirmasi'], dibatalkan: ['x', 'Dibatalkan'] };
      const tabel = $('[data-daftar="riwayat"]');
      $$('tr', tabel).slice(1).forEach((tr) => tr.remove());
      tabel.insertAdjacentHTML('beforeend', d.setoran.length ? d.setoran.map((r) => `<tr><td><a class="lnk" href="detail-setoran.html?id=${r.id}">${tgl(r.tanggal)}</a></td><td>${esc(r.jenis_sampah || '-')}</td><td>${kg(r.total)}</td><td>${r.cara_setor === 'dijemput' ? 'Dijemput' : 'Antar sendiri'}</td><td><span class="badge ${st[r.status][0]}">${st[r.status][1]}</span></td><td>${r.diterima == null ? '—' : rupiah(r.diterima)}</td></tr>`).join('')
        : '<tr><td colspan="6">Belum ada setoran.</td></tr>');
    } catch (e) { if (e.status === 404) tidakDitemukan('Nasabah tidak ditemukan.', 'nasabah.html'); else throw e; }
  }

  // ── Penjualan Barang (publik): katalog + pesanan lewat WhatsApp ──────
  async function produkPublik(_saya, situs) {
    const daftar = await api('/api/produk');
    const grid = $('[data-daftar="produk"]'), ringkas = $('#ringkas'), tombol = $('#pesan-wa');
    const jumlah = new Map(); // id -> jumlah dipesan

    if (!daftar.length) { grid.innerHTML = '<p>Belum ada barang yang dijual saat ini. Silakan cek kembali nanti.</p>'; return; }
    grid.innerHTML = daftar.map((p) => {
      const habis = p.stok <= 0;
      return `<div class="card${habis ? ' stok-habis' : ''}" data-id="${p.id}">${ph(p.foto, p.nama)}<h3>${esc(p.nama)}</h3>${p.deskripsi ? `<small>${esc(p.deskripsi)}</small>` : ''}
        <p class="harga-produk" style="margin:8px 0 2px">${rupiah(p.harga)} <small style="font-weight:400">/ ${esc(p.satuan)}</small></p>
        ${habis ? '<span class="badge x">Stok habis</span>' : `<small>Stok: ${angka.format(p.stok)} ${esc(p.satuan)}</small>
        <div class="qty" style="margin-top:10px"><button type="button" data-d="-1" aria-label="Kurangi ${esc(p.nama)}" disabled>−</button><input type="number" min="0" max="${p.stok}" value="0" inputmode="numeric" aria-label="Jumlah ${esc(p.nama)}"><button type="button" data-d="1" aria-label="Tambah ${esc(p.nama)}">+</button></div>`}</div>`;
    }).join('');

    function perbarui() {
      const pilih = daftar.filter((p) => jumlah.get(p.id) > 0).map((p) => ({ ...p, n: jumlah.get(p.id) }));
      ringkas.hidden = !pilih.length;
      if (!pilih.length) return;
      const total = pilih.reduce((a, p) => a + p.n * p.harga, 0);
      isi('baris_pesanan', '');
      $('[data-isi="baris_pesanan"]').innerHTML = pilih.map((p) => `<div>${esc(p.nama)} × ${p.n} ${esc(p.satuan)} <span style="float:right">${rupiah(p.n * p.harga)}</span></div>`).join('');
      isi('total_pesanan', rupiah(total));
      const nama = $('#pemesan').value.trim(), catatan = $('#catatan-pesan').value.trim();
      const teks = `Halo ${NAMA_SITUS}, saya ingin memesan barang berikut:\n\n${pilih.map((p, i) => `${i + 1}. ${p.nama} × ${p.n} ${p.satuan} = ${rupiah(p.n * p.harga)}`).join('\n')}\n\nTotal: ${rupiah(total)}\n\nNama: ${nama || '(isi nama)'}\nAlamat / catatan pengiriman: ${catatan || '(isi alamat, atau tulis "ambil sendiri")'}\n\nMohon konfirmasi ketersediaan stok dan cara pembayarannya. Terima kasih.`;
      if (situs.wa_chat) { tombol.href = `https://wa.me/${situs.wa_chat}?text=${encodeURIComponent(teks)}`; tombol.removeAttribute('aria-disabled'); tombol.style.opacity = ''; }
      else { tombol.removeAttribute('href'); tombol.setAttribute('aria-disabled', 'true'); tombol.style.opacity = '.5'; tombol.textContent = 'Nomor WhatsApp belum diatur'; }
    }
    function atur(kartu, n) {
      const p = daftar.find((x) => String(x.id) === kartu.dataset.id);
      n = Math.max(0, Math.min(p.stok, Math.floor(Number(n)) || 0));
      jumlah.set(p.id, n);
      $('input', kartu).value = n;
      $('[data-d="-1"]', kartu).disabled = n <= 0;
      $('[data-d="1"]', kartu).disabled = n >= p.stok;
      perbarui();
    }
    grid.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-d]');
      if (b) { const k = b.closest('.card'); atur(k, (jumlah.get(Number(k.dataset.id)) || 0) + Number(b.dataset.d)); }
    });
    grid.addEventListener('input', (e) => { if (e.target.matches('.qty input')) atur(e.target.closest('.card'), e.target.value); });
    ['#pemesan', '#catatan-pesan'].forEach((q) => $(q).addEventListener('input', perbarui));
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

  // ── Mulai ────────────────────────────────────────────────────────────
  const HALAMAN = {
    'index.html': beranda, 'tentang-kami.html': tentang, 'kegiatan.html': kegiatan, 'detail-kegiatan.html': detailKegiatan,
    'capaian.html': capaian, 'detail-capaian.html': detailCapaian, 'tips-pengolahan.html': tips, 'detail-tips.html': detailTips,
    'harga-sampah.html': hargaSampah, 'nasabah.html': nasabah, 'penjualan.html': produkPublik, 'kelola-kegiatan.html': kelolaKegiatan, 'kelola-capaian.html': kelolaCapaian,
    'kelola-tips.html': kelolaTips, 'kelola-produk.html': kelolaProduk, 'edit-tentang.html': editTentang,
    'masuk.html': masuk, 'beranda-pengguna.html': berandaPengguna, 'beranda-pemilik.html': berandaPemilik, 'detail-setoran.html': detailSetoran,
  };
  const TERLINDUNGI = new Set(['beranda-pengguna.html', 'beranda-pemilik.html', 'detail-setoran.html', 'nasabah.html',
    'kelola-kegiatan.html', 'kelola-capaian.html', 'kelola-tips.html', 'kelola-produk.html', 'edit-tentang.html']);

  async function mulai() {
    const nama = location.pathname.split('/').pop() || 'index.html';
    hubungkanLabel();
    menuRingkas();
    let saya = { masuk: false };
    try { saya = await api('/api/saya'); } catch { /* tampilan publik tetap jalan */ }
    if (TERLINDUNGI.has(nama) && !saya.masuk) return void (location.href = 'masuk.html');

    navigasi(saya);
    const situs = await api('/api/situs').catch(() => ({}));
    kontakFooter(situs);
    tombolWa(situs, saya);
    if (!TERLINDUNGI.has(nama) && saya.peran !== 'pemilik') fetch('/api/kunjungan', { method: 'POST', credentials: 'same-origin', keepalive: true }).catch(() => {});

    try { await HALAMAN[nama]?.(saya, situs); } catch (e) {
      if (e.status === 401) location.href = 'masuk.html';
      else console.warn('Gagal memuat data halaman:', e.message);
    }
  }
  mulai();
})();
