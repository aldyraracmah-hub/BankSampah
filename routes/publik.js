const crypto = require('crypto');
const router = require('express').Router();
const db = require('../db');
const { ambilCookie, setCookie } = require('../auth');
const config = require('../config');
const { bungkus, GalatHttp, idParam, normalisasiWa } = require('../util');
const { zonaWaktu: TZ } = require('../config');

const AWAL_BULAN = `date_trunc('month', now() AT TIME ZONE '${TZ}')`;

// Kontak footer + nomor untuk tombol "Hubungi Pemilik" (format wa.me). Bila kontak footer belum diisi,
// dipakai nomor WhatsApp akun pemilik.
router.get('/situs', bungkus(async (_req, res) => {
  const { rows } = await db.query('SELECT kunci, nilai FROM pengaturan');
  const situs = Object.fromEntries(rows.map((r) => [r.kunci, r.nilai]));
  let waChat = normalisasiWa(situs.wa);
  if (!waChat) {
    const { rows: [p] } = await db.query(`SELECT wa FROM pengguna WHERE peran = 'pemilik'`);
    waChat = p?.wa || null;
  }
  res.json({ ...situs, wa_chat: waChat });
}));

// Daftar harga sampah nasabah (publik)
router.get('/harga', bungkus(async (_req, res) => {
  const [item, info] = await Promise.all([
    db.query('SELECT id, kategori, no, jenis, deskripsi, satuan, harga, keterangan FROM harga_sampah ORDER BY urutan, id'),
    db.query(`SELECT kunci, nilai FROM pengaturan WHERE kunci IN ('harga_periode', 'harga_catatan')`),
  ]);
  const p = Object.fromEntries(info.rows.map((r) => [r.kunci, r.nilai]));
  res.json({
    periode: p.harga_periode || null,
    catatan: (p.harga_catatan || '').split('\n').filter(Boolean),
    potongan_persen: config.jemput.potonganPersen,
    item: item.rows,
  });
}));

// Aturan penjemputan (dipakai formulir setoran untuk menampilkan/menonaktifkan opsi "Dijemput")
router.get('/penjemputan', (_req, res) => {
  const { area, kataKunci, potonganPersen } = config.jemput;
  res.json({ area, kata_kunci: kataKunci, potongan_persen: potonganPersen });
});

// Hitung pengunjung unik per hari (cookie acak, tanpa data pribadi). Kunjungan pemilik tidak dihitung.
router.post('/kunjungan', bungkus(async (req, res) => {
  if (req.pengguna?.peran === 'pemilik') return res.status(204).end();
  let vid = ambilCookie(req, 'vid');
  if (!vid || !/^[\w-]{20,64}$/.test(vid)) {
    vid = crypto.randomBytes(18).toString('base64url');
    setCookie(res, 'vid', vid, { hari: 365 });
  }
  await db.query(
    `INSERT INTO kunjungan (pengunjung, hari) VALUES ($1, (now() AT TIME ZONE '${TZ}')::date)
     ON CONFLICT DO NOTHING`,
    [vid],
  );
  res.status(204).end();
}));

// Kartu "Capaian Pengumpulan Sampah" di beranda (bulan ini, hanya setoran selesai)
router.get('/ringkasan', bungkus(async (_req, res) => {
  const { rows } = await db.query(
    `SELECT i.jenis, SUM(i.berat_kg) AS kg
       FROM setoran s JOIN setoran_item i ON i.setoran_id = s.id
      WHERE s.status = 'selesai' AND (s.diproses_pada AT TIME ZONE '${TZ}') >= ${AWAL_BULAN}
      GROUP BY i.jenis`,
  );
  const per = Object.fromEntries(rows.map((r) => [r.jenis, r.kg]));
  const g = (k) => per[k] || 0;
  res.json({
    total: rows.reduce((a, r) => a + r.kg, 0),
    plastik: g('plastik'),
    kertas: g('kertas'),
    logam_kaca: g('logam') + g('kaca'),
  });
}));

// Kegiatan, dikelompokkan per bulan (terbaru dulu). ?bulan=N membatasi N bulan terbaru.
router.get('/kegiatan', bungkus(async (req, res) => {
  const { rows } = await db.query(
    `SELECT id, nama, tanggal, foto, to_char(tanggal, 'YYYY-MM') AS bulan
       FROM kegiatan ORDER BY tanggal DESC, id DESC`,
  );
  const kelompok = [];
  for (const r of rows) {
    const { bulan, ...item } = r;
    if (!kelompok.length || kelompok[kelompok.length - 1].bulan !== bulan) kelompok.push({ bulan, item: [] });
    kelompok[kelompok.length - 1].item.push(item);
  }
  const batas = parseInt(req.query.bulan, 10);
  res.json(batas > 0 ? kelompok.slice(0, batas) : kelompok);
}));

router.get('/kegiatan/:id', bungkus(async (req, res) => {
  const { rows } = await db.query('SELECT id, nama, tanggal, deskripsi, foto FROM kegiatan WHERE id = $1', [idParam(req.params.id)]);
  if (!rows[0]) throw new GalatHttp(404, 'Kegiatan tidak ditemukan.');
  res.json(rows[0]);
}));

router.get('/capaian', bungkus(async (_req, res) => {
  const { rows } = await db.query('SELECT id, nama, pemberi, tahun, foto FROM capaian ORDER BY tahun DESC NULLS LAST, id DESC');
  res.json(rows);
}));

router.get('/capaian/:id', bungkus(async (req, res) => {
  const { rows } = await db.query(
    'SELECT id, nama, pemberi, tahun, kategori, deskripsi, foto, dokumentasi FROM capaian WHERE id = $1',
    [idParam(req.params.id)],
  );
  if (!rows[0]) throw new GalatHttp(404, 'Penghargaan tidak ditemukan.');
  res.json(rows[0]);
}));

router.get('/tips', bungkus(async (_req, res) => {
  const { rows } = await db.query('SELECT id, judul, kategori, ringkasan, foto FROM tips ORDER BY urutan, id');
  res.json(rows);
}));

router.get('/tips/:id', bungkus(async (req, res) => {
  const { rows } = await db.query(
    'SELECT id, judul, kategori, ringkasan, deskripsi, bahan, langkah, pustaka, catatan, foto, urutan FROM tips WHERE id = $1',
    [idParam(req.params.id)],
  );
  if (!rows[0]) throw new GalatHttp(404, 'Tips tidak ditemukan.');
  res.json(rows[0]);
}));

// Katalog "Penjualan Barang": hanya produk yang ditampilkan (aktif); stok 0 tampil sebagai habis.
router.get('/produk', bungkus(async (_req, res) => {
  const { rows } = await db.query('SELECT id, nama, deskripsi, harga, stok, satuan, foto FROM produk WHERE aktif ORDER BY urutan, id');
  res.json(rows);
}));

router.get('/tentang', bungkus(async (_req, res) => {
  const { rows } = await db.query('SELECT paragraf, foto, visi, misi, lokasi_jam FROM tentang WHERE id = 1');
  res.json(rows[0] || null);
}));

module.exports = router;
