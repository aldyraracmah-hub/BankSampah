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

// Daftar harga sampah nasabah per bulan (publik).
//   GET /api/harga                -> bulan berjalan (atau bulan terbaru yang sudah ada sebelum/sampai bulan ini)
//   GET /api/harga?periode=YYYY-MM -> bulan itu; bila belum ada daftarnya: ada=false dan item kosong
// `bulan` = semua bulan yang punya daftar harga (terbaru dulu), dipakai untuk pilihan bulan di halaman.
const BULAN_VALID = /^\d{4}-(0[1-9]|1[0-2])$/;

router.get('/harga', bungkus(async (req, res) => {
  const minta = typeof req.query.periode === 'string' ? req.query.periode.trim() : '';
  if (minta && !BULAN_VALID.test(minta)) throw new GalatHttp(400, 'Periode harus berformat YYYY-MM, mis. 2026-12.');

  const { rows: daftar } = await db.query(`SELECT to_char(periode, 'YYYY-MM') AS ym FROM harga_periode ORDER BY periode DESC`);
  const bulan = daftar.map((r) => r.ym);
  const { rows: [{ ini }] } = await db.query(`SELECT to_char(now() AT TIME ZONE '${TZ}', 'YYYY-MM') AS ini`);

  // Tanpa ?periode: bulan berjalan; bila belum dibuat, bulan terbaru yang tidak melewati bulan ini; bila semuanya
  // di masa depan, yang paling awal. Daftar `bulan` terurut menurun, jadi cukup cari yang pertama <= ini.
  let ym = minta || bulan.find((b) => b <= ini) || bulan[bulan.length - 1] || null;
  const ada = ym !== null && bulan.includes(ym);

  let item = [], catatan = [];
  if (ada) {
    const [i, p] = await Promise.all([
      db.query(`SELECT id, kategori, no, jenis, deskripsi, satuan, harga, keterangan
                  FROM harga_sampah WHERE periode = $1::date ORDER BY urutan, id`, [`${ym}-01`]),
      db.query('SELECT catatan FROM harga_periode WHERE periode = $1::date', [`${ym}-01`]),
    ]);
    item = i.rows;
    catatan = (p.rows[0]?.catatan || '').split('\n').filter(Boolean);
  }
  res.json({ periode: ym, ada, bulan, bulan_ini: ini, catatan, potongan_persen: config.jemput.potonganPersen, item });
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

// Program donasi (berbeda dari kegiatan): hanya yang aktif. target kosong = tanpa target; terkumpul dicatat manual oleh pemilik.
router.get('/donasi', bungkus(async (_req, res) => {
  const { rows } = await db.query(
    'SELECT id, nama, foto, target, terkumpul, pilihan FROM donasi_program WHERE aktif ORDER BY dibuat_pada DESC, id DESC');
  res.json(rows);
}));

router.get('/donasi/:id', bungkus(async (req, res) => {
  const { rows } = await db.query(
    'SELECT id, nama, deskripsi, foto, target, terkumpul, pilihan FROM donasi_program WHERE id = $1 AND aktif', [idParam(req.params.id)]);
  if (!rows[0]) throw new GalatHttp(404, 'Program donasi tidak ditemukan.');
  res.json(rows[0]);
}));

// Logo mitra & pendukung untuk beranda: hanya yang aktif.
router.get('/pendukung', bungkus(async (_req, res) => {
  const { rows } = await db.query('SELECT id, nama, kategori, foto FROM pendukung WHERE aktif ORDER BY urutan, id');
  res.json(rows);
}));

router.get('/tentang', bungkus(async (_req, res) => {
  const { rows } = await db.query('SELECT paragraf, foto, visi, misi, lokasi_jam FROM tentang WHERE id = 1');
  res.json(rows[0] || null);
}));

// Logo mitra & pendukung di beranda: hanya yang ditampilkan (aktif), terurut per kelompok lalu urutan.
// Dikelola pemilik lewat /api/pemilik/pendukung (halaman Kelola Mitra & Pendukung).
router.get('/pendukung', bungkus(async (_req, res) => {
  const { rows } = await db.query('SELECT id, nama, kategori, foto FROM pendukung WHERE aktif ORDER BY kategori, urutan, id');
  res.json(rows);
}));

module.exports = router;
