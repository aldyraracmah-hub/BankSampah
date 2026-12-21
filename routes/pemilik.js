const router = require('express').Router();
const db = require('../db');
const config = require('../config');
const { wajibPeran } = require('../auth');
const { unggah, simpanGambar, hapusBerkas } = require('../upload');
const {
  GalatHttp, bungkus, teks, emailValid, tanggalValid, daftarTeks, idParam, tampilWa, JENIS_SAMPAH, bacaItem, rupiah, bacaBarisHarga, namaBarang,
} = require('../util');

const TZ = config.zonaWaktu;
const AWAL_BULAN = `date_trunc('month', now() AT TIME ZONE '${TZ}')`;
const tahunIni = () => Number(new Date().toLocaleDateString('sv-SE', { timeZone: TZ }).slice(0, 4));

router.use('/pemilik', wajibPeran('pemilik'));

// ── Kartu ringkasan ─────────────────────────────────────────────────────
router.get('/pemilik/ringkasan', bungkus(async (_req, res) => {
  const [s, k] = await Promise.all([
    db.query(
      `SELECT COALESCE(SUM(i.berat_kg), 0) AS kg, COUNT(DISTINCT s.pengguna_id) AS aktif
         FROM setoran s JOIN setoran_item i ON i.setoran_id = s.id
        WHERE s.status = 'selesai' AND (s.diproses_pada AT TIME ZONE '${TZ}') >= ${AWAL_BULAN}`),
    db.query(`SELECT COUNT(DISTINCT pengunjung) AS n FROM kunjungan WHERE hari >= (${AWAL_BULAN})::date`),
  ]);
  res.json({ terkumpul: s.rows[0].kg, pengguna_aktif: s.rows[0].aktif, pengunjung: k.rows[0].n });
}));

// ── Grafik per bulan ────────────────────────────────────────────────────
router.get('/pemilik/grafik', bungkus(async (req, res) => {
  const t = parseInt(req.query.tahun, 10);
  const tahun = t >= 2000 && t <= 2200 ? t : tahunIni();
  const [data, tahunAda] = await Promise.all([
    db.query(
      `SELECT EXTRACT(MONTH FROM s.diproses_pada AT TIME ZONE '${TZ}')::int AS bulan, SUM(i.berat_kg) AS kg
         FROM setoran s JOIN setoran_item i ON i.setoran_id = s.id
        WHERE s.status = 'selesai' AND EXTRACT(YEAR FROM s.diproses_pada AT TIME ZONE '${TZ}') = $1
        GROUP BY 1`, [tahun]),
    db.query(`SELECT DISTINCT EXTRACT(YEAR FROM diproses_pada AT TIME ZONE '${TZ}')::int AS t FROM setoran WHERE status = 'selesai'`),
  ]);
  const bulan = Array(12).fill(0);
  for (const r of data.rows) bulan[r.bulan - 1] = r.kg;
  const tersedia = [...new Set([tahunIni(), ...tahunAda.rows.map((r) => r.t)])].sort((a, b) => b - a);
  res.json({ tahun, tahun_tersedia: tersedia, bulan });
}));

// ── Daftar "Pengguna aktif menyetor": satu baris per pengguna, setoran terakhirnya ──
router.get('/pemilik/setoran', bungkus(async (_req, res) => {
  const { rows } = await db.query(
    `WITH terakhir AS (
       SELECT DISTINCT ON (pengguna_id) * FROM setoran ORDER BY pengguna_id, diajukan_pada DESC, id DESC
     )
     SELECT t.id, p.nama, p.jenis, t.status,
            to_char(t.diajukan_pada AT TIME ZONE '${TZ}', 'YYYY-MM-DD') AS terakhir,
            COALESCE((SELECT SUM(i.berat_kg) FROM setoran s2 JOIN setoran_item i ON i.setoran_id = s2.id
                       WHERE s2.pengguna_id = p.id AND s2.status = 'selesai'
                         AND (s2.diproses_pada AT TIME ZONE '${TZ}') >= ${AWAL_BULAN}), 0) AS bulan_ini
       FROM terakhir t JOIN pengguna p ON p.id = t.pengguna_id
      WHERE t.status = 'menunggu'
         OR (t.diajukan_pada AT TIME ZONE '${TZ}') >= ${AWAL_BULAN}
         OR (t.diproses_pada AT TIME ZONE '${TZ}') >= ${AWAL_BULAN}
      ORDER BY (t.status = 'menunggu') DESC, t.diajukan_pada DESC
      LIMIT 50`);
  res.json(rows);
}));

const diterima = (nilai, potongan) => (nilai == null ? null : Math.round((nilai * (100 - potongan)) / 100));

router.get('/pemilik/setoran/:id', bungkus(async (req, res) => {
  const id = idParam(req.params.id);
  const { rows } = await db.query(
    `SELECT s.id, s.pengguna_id, s.status, s.cara_setor, s.tanggal, to_char(s.jam, 'HH24:MI') AS jam, s.alamat, s.patokan,
            s.wa, s.catatan, (s.foto IS NOT NULL) AS ada_foto, s.nilai_uang, s.potongan_persen,
            to_char(s.diajukan_pada AT TIME ZONE '${TZ}', 'YYYY-MM-DD') AS diajukan,
            p.nama, p.jenis, p.email
       FROM setoran s JOIN pengguna p ON p.id = s.pengguna_id WHERE s.id = $1`, [id]);
  const s = rows[0];
  if (!s) throw new GalatHttp(404, 'Setoran tidak ditemukan.');
  const [item, lain, baris] = await Promise.all([
    db.query('SELECT jenis, berat_kg, isi, kondisi, keterangan FROM setoran_item WHERE setoran_id = $1', [id]),
    db.query(
      `SELECT s.id, s.tanggal, s.status, s.nilai_uang, s.potongan_persen,
              COALESCE((SELECT SUM(berat_kg) FROM setoran_item WHERE setoran_id = s.id), 0) AS total
         FROM setoran s WHERE s.pengguna_id = $1 ORDER BY s.diajukan_pada DESC, s.id DESC LIMIT 100`, [s.pengguna_id]),
    db.query('SELECT harga_id, nama, satuan, jumlah, harga_satuan FROM setoran_harga WHERE setoran_id = $1 ORDER BY id', [id]),
  ]);
  const berat = Object.fromEntries(JENIS_SAMPAH.map((j) => [j, 0]));
  const rincian = {};
  for (const r of item.rows) { berat[r.jenis] = r.berat_kg; rincian[r.jenis] = { isi: r.isi, kondisi: r.kondisi, keterangan: r.keterangan }; }
  res.json({
    id: s.id, status: s.status, cara_setor: s.cara_setor, tanggal: s.tanggal, jam: s.jam,
    alamat: s.alamat, patokan: s.patokan, catatan: s.catatan, diajukan: s.diajukan,
    wa: tampilWa(s.wa), pengguna: { nama: s.nama, jenis: s.jenis, email: s.email },
    baris_harga: baris.rows, berat, rincian, total: Object.values(berat).reduce((a, b) => a + b, 0),
    nilai_uang: s.nilai_uang, potongan_persen: s.potongan_persen, diterima: diterima(s.nilai_uang, s.potongan_persen),
    foto: s.ada_foto ? `/api/setoran/${s.id}/foto` : null,
    riwayat_pengguna: lain.rows.map((r) => ({ id: r.id, tanggal: r.tanggal, status: r.status, total: r.total, diterima: diterima(r.nilai_uang, r.potongan_persen) })),
  });
}));

// Edit histori setoran: berat + rincian per jenis, nilai uang nasabah, dan status. Boleh untuk setoran berstatus apa pun.
router.put('/pemilik/setoran/:id', bungkus(async (req, res) => {
  const id = idParam(req.params.id);
  const b = req.body || {};
  const item = bacaItem(b.items, { ketat: false });
  const uang = rupiah(b.nilai_uang);
  const barisHarga = b.baris_harga === undefined ? null : bacaBarisHarga(b.baris_harga);
  const status = b.status;
  if (!['menunggu', 'selesai', 'dibatalkan'].includes(status)) throw new GalatHttp(400, 'Status tidak valid.');
  try {
    await db.transaksi(async (c) => {
      const { rows: [lama] } = await c.query('SELECT status, diproses_pada FROM setoran WHERE id = $1 FOR UPDATE', [id]);
      if (!lama) throw new GalatHttp(404, 'Setoran tidak ditemukan.');
      // Tanggal diproses dipertahankan bila sudah ada, agar rekap bulanan tidak bergeser saat mengedit.
      const proses = status === 'menunggu' ? null : (lama.diproses_pada || new Date());
      await c.query(
        'UPDATE setoran SET status = $2, diproses_pada = $3, nilai_uang = $4, diedit_pada = now() WHERE id = $1',
        [id, status, proses, uang]);
      await c.query('DELETE FROM setoran_item WHERE setoran_id = $1', [id]);
      for (const it of item) {
        await c.query(
          'INSERT INTO setoran_item (setoran_id, jenis, berat_kg, isi, kondisi, keterangan) VALUES ($1, $2, $3, $4, $5, $6)',
          [id, it.jenis, it.berat, it.isi, it.kondisi, it.keterangan]);
      }
      if (barisHarga) {
        await c.query('DELETE FROM setoran_harga WHERE setoran_id = $1', [id]);
        for (const bh of barisHarga) {
          if (bh.harga_id === null) {
            await c.query(
              'INSERT INTO setoran_harga (setoran_id, harga_id, nama, satuan, jumlah, harga_satuan) VALUES ($1, NULL, $2, $3, $4, $5)',
              [id, bh.nama, bh.satuan, bh.jumlah, bh.harga_satuan]);
            continue;
          }
          const { rows: [h] } = await c.query('SELECT jenis, kategori, deskripsi, satuan, harga FROM harga_sampah WHERE id = $1', [bh.harga_id]);
          if (!h) throw new GalatHttp(400, 'Barang pada rincian harga tidak ditemukan.');
          const harga = bh.harga_satuan ?? h.harga;
          if (harga == null) throw new GalatHttp(400, `Barang "${namaBarang(h)}" tidak laku; isi harga satuan secara manual.`);
          await c.query(
            'INSERT INTO setoran_harga (setoran_id, harga_id, nama, satuan, jumlah, harga_satuan, kategori) VALUES ($1, $2, $3, $4, $5, $6, $7)',
            [id, bh.harga_id, namaBarang(h), h.satuan, bh.jumlah, harga, h.kategori]);
        }
      }
    });
  } catch (e) {
    if (e.code === '23505' && e.constraint === 'setoran_satu_menunggu') {
      throw new GalatHttp(409, 'Pengguna ini sudah punya setoran lain yang menunggu konfirmasi.');
    }
    throw e;
  }
  res.json({ id });
}));

// Terima -> 'selesai' (dihitung sebagai sampah terkumpul); Batal -> 'dibatalkan'. Hanya dari 'menunggu'.
router.post('/pemilik/setoran/:id/:aksi(terima|batal)', bungkus(async (req, res) => {
  const id = idParam(req.params.id);
  const status = req.params.aksi === 'terima' ? 'selesai' : 'dibatalkan';
  const { rowCount } = await db.query(
    `UPDATE setoran SET status = $2, diproses_pada = now() WHERE id = $1 AND status = 'menunggu'`, [id, status]);
  if (!rowCount) {
    const ada = await db.query('SELECT 1 FROM setoran WHERE id = $1', [id]);
    throw new GalatHttp(ada.rowCount ? 409 : 404, ada.rowCount ? 'Setoran ini sudah diproses.' : 'Setoran tidak ditemukan.');
  }
  res.json({ status });
}));

// ── Pengelolaan konten: kegiatan, capaian, tips (CRUD generik) ──────────
const KOLOM = {
  teks:    (v, k) => teks(v, { maks: k.maks || 200, wajib: !!k.wajib, label: k.label || k.k }),
  tanggal: (v, k) => { if (!tanggalValid(v)) throw new GalatHttp(400, `${k.label || k.k} harus berupa tanggal (YYYY-MM-DD).`); return v; },
  int:     (v, k) => {
    if (v === '' || v == null) { if (k.wajib) throw new GalatHttp(400, `${k.label || k.k} wajib diisi.`); return null; }
    const n = Number(v);
    if (!Number.isInteger(n) || n < k.min || n > k.maks) throw new GalatHttp(400, `${k.label || k.k} tidak valid.`);
    return n;
  },
  daftar:  (v, k) => daftarTeks(v, { panjang: k.panjang || 1000 }),
  bool:    (v) => (v === undefined ? undefined : v === true || ['true', '1', 'on'].includes(v)),
  pilih:   (v, k) => { if (!k.nilai.includes(v)) throw new GalatHttp(400, `${k.label || k.k} tidak valid.`); return v; },
};

function bacaKolom(body, kolom, { parsial }) {
  const hasil = {};
  for (const k of kolom) {
    const ada = Object.hasOwn(body, k.k);
    if (parsial && !ada) continue;
    let nilai = KOLOM[k.tipe](ada ? body[k.k] : undefined, k);
    if ((nilai === null || nilai === undefined) && k.bawaan !== undefined) nilai = k.bawaan; // kolom NOT NULL dengan nilai bawaan
    hasil[k.k] = nilai;
  }
  return hasil;
}

const bentukUpdate = (nilai, mulai = 1) => {
  const kunci = Object.keys(nilai);
  return { set: kunci.map((k, i) => `${k} = $${i + mulai}`).join(', '), param: kunci.map((k) => nilai[k]) };
};

function sumber(jalur, { tabel, kolom, galeri = false }) {
  const berkas = unggah.fields([{ name: 'foto', maxCount: 1 }, ...(galeri ? [{ name: 'dokumentasi', maxCount: 6 }] : [])]);

  router.post(`/pemilik/${jalur}`, berkas, bungkus(async (req, res) => {
    const simpan = [];
    try {
      const nilai = bacaKolom(req.body || {}, kolom, { parsial: false });
      if (req.files?.foto?.[0]) simpan.push(nilai.foto = await simpanGambar(req.files.foto[0]));
      if (galeri && req.files?.dokumentasi) {
        nilai.dokumentasi = [];
        for (const f of req.files.dokumentasi) simpan.push(nilai.dokumentasi[nilai.dokumentasi.length] = await simpanGambar(f));
      }
      const k = Object.keys(nilai);
      const { rows: [baru] } = await db.query(
        `INSERT INTO ${tabel} (${k.join(', ')}) VALUES (${k.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
        k.map((x) => nilai[x]));
      res.status(201).json({ id: baru.id });
    } catch (e) { await hapusBerkas(simpan); throw e; }
  }));

  router.put(`/pemilik/${jalur}/:id`, berkas, bungkus(async (req, res) => {
    const id = idParam(req.params.id);
    const { rows: [lama] } = await db.query(`SELECT * FROM ${tabel} WHERE id = $1`, [id]);
    if (!lama) throw new GalatHttp(404, 'Data tidak ditemukan.');
    const simpan = [];
    try {
      const nilai = bacaKolom(req.body || {}, kolom, { parsial: true });
      const buang = [];
      if (req.files?.foto?.[0]) { simpan.push(nilai.foto = await simpanGambar(req.files.foto[0])); buang.push(lama.foto); }
      if (galeri && req.files?.dokumentasi) {
        nilai.dokumentasi = [];
        for (const f of req.files.dokumentasi) simpan.push(nilai.dokumentasi[nilai.dokumentasi.length] = await simpanGambar(f));
        buang.push(...lama.dokumentasi);
      }
      if (!Object.keys(nilai).length) throw new GalatHttp(400, 'Tidak ada data yang diubah.');
      const { set, param } = bentukUpdate(nilai);
      await db.query(`UPDATE ${tabel} SET ${set} WHERE id = $${param.length + 1}`, [...param, id]);
      await hapusBerkas(buang);
      res.json({ id });
    } catch (e) { await hapusBerkas(simpan); throw e; }
  }));

  router.delete(`/pemilik/${jalur}/:id`, bungkus(async (req, res) => {
    const { rows: [lama] } = await db.query(`DELETE FROM ${tabel} WHERE id = $1 RETURNING *`, [idParam(req.params.id)]);
    if (!lama) throw new GalatHttp(404, 'Data tidak ditemukan.');
    await hapusBerkas([lama.foto, ...(lama.dokumentasi || [])]);
    res.json({ ok: true });
  }));
}

sumber('kegiatan', { tabel: 'kegiatan', kolom: [
  { k: 'nama', tipe: 'teks', wajib: true, label: 'Nama kegiatan' },
  { k: 'tanggal', tipe: 'tanggal', label: 'Tanggal kegiatan' },
  { k: 'deskripsi', tipe: 'teks', maks: 5000 },
] });

sumber('capaian', { tabel: 'capaian', galeri: true, kolom: [
  { k: 'nama', tipe: 'teks', wajib: true, label: 'Nama penghargaan' },
  { k: 'pemberi', tipe: 'teks' },
  { k: 'tahun', tipe: 'int', min: 1900, maks: 2200, label: 'Tahun' },
  { k: 'kategori', tipe: 'teks' },
  { k: 'deskripsi', tipe: 'teks', maks: 5000 },
] });

sumber('tips', { tabel: 'tips', kolom: [
  { k: 'judul', tipe: 'teks', wajib: true, label: 'Judul' },
  { k: 'kategori', tipe: 'teks', wajib: true, maks: 50, label: 'Kategori' },
  { k: 'ringkasan', tipe: 'teks', maks: 300 },
  { k: 'deskripsi', tipe: 'teks', maks: 3000 },
  { k: 'bahan', tipe: 'daftar' },
  { k: 'langkah', tipe: 'daftar' },
  { k: 'pustaka', tipe: 'daftar' },
  { k: 'catatan', tipe: 'teks', maks: 500 },
  { k: 'urutan', tipe: 'int', min: 0, maks: 9999, label: 'Urutan', bawaan: 0 },
] });

// ── Penjualan barang: produk daur ulang (CRUD + atur stok) ──────────────
sumber('produk', { tabel: 'produk', kolom: [
  { k: 'nama', tipe: 'teks', wajib: true, label: 'Nama barang' },
  { k: 'deskripsi', tipe: 'teks', maks: 1000 },
  { k: 'harga', tipe: 'int', min: 0, maks: 1_000_000_000, wajib: true, label: 'Harga' },
  { k: 'stok', tipe: 'int', min: 0, maks: 1_000_000, label: 'Stok', bawaan: 0 },
  { k: 'satuan', tipe: 'teks', maks: 20, label: 'Satuan', bawaan: 'pcs' },
  { k: 'aktif', tipe: 'bool', bawaan: true },
  { k: 'urutan', tipe: 'int', min: 0, maks: 9999, label: 'Urutan', bawaan: 0 },
] });

// Daftar lengkap untuk pemilik (termasuk yang disembunyikan)
router.get('/pemilik/produk', bungkus(async (_req, res) => {
  const { rows } = await db.query('SELECT id, nama, deskripsi, harga, stok, satuan, foto, aktif, urutan FROM produk ORDER BY urutan, id');
  res.json(rows);
}));

// Tambah/kurangi stok secara atomik (tombol + / − di halaman kelola), tidak pernah di bawah 0.
router.post('/pemilik/produk/:id/stok', bungkus(async (req, res) => {
  const delta = Number(req.body?.delta);
  if (!Number.isInteger(delta) || Math.abs(delta) > 1_000_000) throw new GalatHttp(400, 'Perubahan stok harus berupa bilangan bulat.');
  const { rows: [r] } = await db.query(
    'UPDATE produk SET stok = stok + $2 WHERE id = $1 AND stok + $2 >= 0 RETURNING stok', [idParam(req.params.id), delta]);
  if (!r) {
    const ada = await db.query('SELECT 1 FROM produk WHERE id = $1', [idParam(req.params.id)]);
    throw new GalatHttp(ada.rowCount ? 409 : 404, ada.rowCount ? 'Stok tidak boleh kurang dari 0.' : 'Barang tidak ditemukan.');
  }
  res.json({ stok: r.stok });
}));

// ── Donasi: program yang bisa didukung (berbeda dari kegiatan) ──────────
// target kosong = tanpa target (∞); terkumpul dicatat manual oleh pemilik (situs tidak memproses pembayaran).
sumber('donasi', { tabel: 'donasi_program', kolom: [
  { k: 'nama', tipe: 'teks', wajib: true, label: 'Nama program' },
  { k: 'deskripsi', tipe: 'teks', maks: 5000 },
  { k: 'target', tipe: 'int', min: 1, maks: 1_000_000_000_000, label: 'Target dana' },
  { k: 'terkumpul', tipe: 'int', min: 0, maks: 1_000_000_000_000, label: 'Dana terkumpul', bawaan: 0 },
  { k: 'pilihan', tipe: 'bool', bawaan: false },
  { k: 'aktif', tipe: 'bool', bawaan: true },
] });

// Daftar lengkap untuk pemilik (termasuk yang disembunyikan)
router.get('/pemilik/donasi', bungkus(async (_req, res) => {
  const { rows } = await db.query(
    'SELECT id, nama, deskripsi, foto, target, terkumpul, pilihan, aktif FROM donasi_program ORDER BY dibuat_pada DESC, id DESC');
  res.json(rows);
}));

// ── Mitra & pendukung: logo di beranda (terpisah dari permohonan kerja sama) ──
sumber('pendukung', { tabel: 'pendukung', kolom: [
  { k: 'nama', tipe: 'teks', wajib: true, maks: 150, label: 'Nama mitra' },
  { k: 'kategori', tipe: 'pilih', nilai: ['pemerintah', 'perusahaan', 'lembaga', 'pendidikan', 'media'], label: 'Kelompok' },
  { k: 'urutan', tipe: 'int', min: 0, maks: 9999, label: 'Urutan', bawaan: 0 },
  { k: 'aktif', tipe: 'bool', bawaan: true },
] });

// Daftar lengkap untuk pemilik (termasuk yang disembunyikan)
router.get('/pemilik/pendukung', bungkus(async (_req, res) => {
  const { rows } = await db.query('SELECT id, nama, kategori, foto, urutan, aktif FROM pendukung ORDER BY kategori, urutan, id');
  res.json(rows);
}));

// ── Tentang Kami (satu baris) ───────────────────────────────────────────
router.put('/pemilik/tentang', unggah.single('foto'), bungkus(async (req, res) => {
  const kolom = [
    { k: 'paragraf', tipe: 'daftar', panjang: 3000 },
    { k: 'visi', tipe: 'teks', maks: 2000 },
    { k: 'misi', tipe: 'teks', maks: 2000 },
    { k: 'lokasi_jam', tipe: 'teks', maks: 500 },
  ];
  let baru = null;
  try {
    const nilai = bacaKolom(req.body || {}, kolom, { parsial: true });
    if (req.file) nilai.foto = baru = await simpanGambar(req.file);
    if (!Object.keys(nilai).length) throw new GalatHttp(400, 'Tidak ada data yang diubah.');
    await db.query('INSERT INTO tentang (id) VALUES (1) ON CONFLICT DO NOTHING');
    const { rows: [lama] } = await db.query('SELECT foto FROM tentang WHERE id = 1');
    const { set, param } = bentukUpdate(nilai);
    await db.query(`UPDATE tentang SET ${set} WHERE id = 1`, param);
    if (baru) await hapusBerkas(lama.foto);
    res.json({ ok: true });
  } catch (e) { await hapusBerkas(baru); throw e; }
}));

// ── Kontak footer ───────────────────────────────────────────────────────
router.put('/pemilik/situs', bungkus(async (req, res) => {
  const b = req.body || {};
  for (const kunci of ['wa', 'email', 'alamat', 'instagram']) {
    if (!Object.hasOwn(b, kunci)) continue;
    const nilai = teks(b[kunci], { maks: 300, label: kunci });
    if (kunci === 'email' && nilai && !emailValid(nilai)) throw new GalatHttp(400, 'Format email tidak valid.');
    if (!nilai) await db.query('DELETE FROM pengaturan WHERE kunci = $1', [kunci]);
    else await db.query(
      'INSERT INTO pengaturan (kunci, nilai) VALUES ($1, $2) ON CONFLICT (kunci) DO UPDATE SET nilai = EXCLUDED.nilai',
      [kunci, nilai]);
  }
  res.json({ ok: true });
}));

module.exports = router;
