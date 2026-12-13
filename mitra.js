// Kerja sama: daftar mitra publik + detail (diagram jenis sampah), pendaftaran mitra oleh pengguna,
// dan persetujuan oleh pemilik. Mitra TIDAK punya peran baru: akunnya tetap 'pengguna'.
const router = require('express').Router();
const db = require('../db');
const config = require('../config');
const auth = require('../auth');
const { unggah, simpanGambar, hapusBerkas } = require('../upload');
const {
  GalatHttp, bungkus, teks, idParam, tampilWa, JENIS_SAMPAH,
} = require('../util');

const TZ = config.zonaWaktu;
const bulat1 = (n) => Math.round(n * 10) / 10;

/** Persentase satu desimal yang dijamin berjumlah tepat 100 (metode sisa terbesar), urutannya sama dengan masukan. */
function bagiPersen(nilai) {
  const total = nilai.reduce((a, n) => a + n, 0);
  if (!(total > 0)) return nilai.map(() => 0);
  const mentah = nilai.map((n) => (n / total) * 1000);
  const hasil = mentah.map(Math.floor);
  let sisa = 1000 - hasil.reduce((a, n) => a + n, 0);
  mentah.map((m, i) => [m - hasil[i], i]).sort((x, y) => y[0] - x[0]).slice(0, sisa).forEach(([, i]) => { hasil[i] += 1; });
  return hasil.map((n) => n / 10);
}

// Kategori daftar harga -> jenis sampah di setoran. Selain ini masuk "lainnya" (mis. barang per unit).
const KATEGORI_KE_JENIS = { kertas: 'kertas', logam: 'logam', 'logam mulia': 'logam', kaca: 'kaca', plastik: 'plastik' };
const jenisDariKategori = (k) => KATEGORI_KE_JENIS[String(k || '').trim().toLowerCase()] || 'lainnya';

// Berat setoran selesai per pengguna + tanggal terakhir (zona Asia/Jakarta, berdasarkan tanggal diproses).
const BERAT_PER_PENGGUNA = `
  SELECT s.pengguna_id, SUM(i.berat_kg) AS kg, MAX((s.diproses_pada AT TIME ZONE '${TZ}')::date) AS terakhir
    FROM setoran s JOIN setoran_item i ON i.setoran_id = s.id
   WHERE s.status = 'selesai'
   GROUP BY s.pengguna_id`;

// ── Publik: daftar mitra yang sudah diterima ────────────────────────────
router.get('/mitra', bungkus(async (_req, res) => {
  const [{ rows }, { rows: [tot] }] = await Promise.all([
    db.query(
      `SELECT m.pengguna_id AS id, m.nama_tampil AS nama, m.bidang, m.foto, COALESCE(b.kg, 0) AS kg, b.terakhir
         FROM mitra m LEFT JOIN (${BERAT_PER_PENGGUNA}) b ON b.pengguna_id = m.pengguna_id
        WHERE m.status = 'diterima'
        ORDER BY COALESCE(b.kg, 0) DESC, m.diproses_pada, m.pengguna_id`),
    db.query(`SELECT COALESCE(SUM(i.berat_kg), 0) AS kg FROM setoran s JOIN setoran_item i ON i.setoran_id = s.id WHERE s.status = 'selesai'`),
  ]);
  res.json(rows.map(({ kg, ...m }) => ({
    ...m, berat: kg, persen: tot.kg > 0 ? bulat1((kg / tot.kg) * 100) : 0,
  })));
}));

// ── Status pendaftaran mitra milik pengguna yang sedang masuk ───────────
router.get('/mitra/saya', (req, res, next) => {
  const p = req.pengguna;
  if (!p || p.peran !== 'pengguna') return res.json({ masuk: !!p, peran: p?.peran || null, status: null });
  db.query('SELECT status, nama_tampil, bidang, deskripsi, foto FROM mitra WHERE pengguna_id = $1', [p.id])
    .then(({ rows: [m] }) => res.json({ masuk: true, peran: p.peran, status: m?.status || null, data: m || null }))
    .catch(next);
});

// ── Publik: detail satu mitra ───────────────────────────────────────────
router.get('/mitra/:id', bungkus(async (req, res) => {
  const id = idParam(req.params.id);
  const { rows: [m] } = await db.query(
    `SELECT pengguna_id AS id, nama_tampil AS nama, bidang, deskripsi, foto, (diproses_pada AT TIME ZONE '${TZ}')::date AS sejak
       FROM mitra WHERE pengguna_id = $1 AND status = 'diterima'`, [id]);
  if (!m) throw new GalatHttp(404, 'Mitra tidak ditemukan.');

  const [berat, harga, jumlah, total] = await Promise.all([
    db.query(
      `SELECT i.jenis, SUM(i.berat_kg) AS kg FROM setoran s JOIN setoran_item i ON i.setoran_id = s.id
        WHERE s.pengguna_id = $1 AND s.status = 'selesai' GROUP BY i.jenis`, [id]),
    // Rincian harga yang diinput pemilik pada setoran selesai: total uang per kategori, dan khusus satuan Kg
    // jumlah kg + total uangnya (untuk harga rata-rata per kg).
    db.query(
      `SELECT h.kategori,
              SUM(h.jumlah * h.harga_satuan) AS total,
              SUM(h.jumlah) FILTER (WHERE h.satuan = 'Kg') AS kg_harga,
              SUM(h.jumlah * h.harga_satuan) FILTER (WHERE h.satuan = 'Kg') AS total_kg
         FROM setoran_harga h JOIN setoran s ON s.id = h.setoran_id
        WHERE s.pengguna_id = $1 AND s.status = 'selesai' GROUP BY h.kategori`, [id]),
    db.query(`SELECT COUNT(*) AS n, MAX((diproses_pada AT TIME ZONE '${TZ}')::date) AS terakhir FROM setoran WHERE pengguna_id = $1 AND status = 'selesai'`, [id]),
    db.query(`SELECT COALESCE(SUM(i.berat_kg), 0) AS kg FROM setoran s JOIN setoran_item i ON i.setoran_id = s.id WHERE s.status = 'selesai'`),
  ]);

  const baris = Object.fromEntries([...JENIS_SAMPAH, 'lainnya'].map((j) => [j, { jenis: j, berat: 0, total: 0, kg_harga: 0, total_kg: 0 }]));
  for (const r of berat.rows) baris[r.jenis].berat = r.kg;
  for (const r of harga.rows) {
    const b = baris[jenisDariKategori(r.kategori)];
    b.total += Math.round(r.total || 0); b.kg_harga += r.kg_harga || 0; b.total_kg += r.total_kg || 0;
  }
  const beratTotal = Object.values(baris).reduce((a, b) => a + b.berat, 0);
  const tampil = Object.values(baris).filter((b) => b.berat > 0 || b.total > 0);
  const persen = bagiPersen(tampil.map((b) => b.berat));
  const jenis = tampil
    .map((b, i) => ({
      jenis: b.jenis,
      berat: b.berat,
      persen: persen[i],
      harga_per_kg: b.kg_harga > 0 ? Math.round(b.total_kg / b.kg_harga) : null,
      total_harga: b.total,
    }))
    .sort((a, b) => b.berat - a.berat);

  res.json({
    ...m,
    jumlah_setoran: jumlah.rows[0].n,
    terakhir: jumlah.rows[0].terakhir,
    berat_total: beratTotal,
    persen_keseluruhan: total.rows[0].kg > 0 ? bulat1((beratTotal / total.rows[0].kg) * 100) : 0,
    total_harga: jenis.reduce((a, j) => a + j.total_harga, 0),
    jenis,
  });
}));

// ── Pengguna: mendaftar sebagai mitra (harus disetujui pemilik) ─────────
router.post('/mitra/daftar', auth.wajibPeran('pengguna'), unggah.single('foto'), bungkus(async (req, res) => {
  auth.batasi(`mitra:${req.pengguna.id}`, 5, 60 * 60 * 1000);
  const b = req.body || {};
  const nama = teks(b.nama_tampil, { wajib: true, maks: 150, label: 'Nama lembaga / usaha' });
  const bidang = teks(b.bidang, { maks: 100, label: 'Bidang' });
  const deskripsi = teks(b.deskripsi, { wajib: true, maks: 1000, label: 'Deskripsi singkat' });
  if (deskripsi.length < 20) throw new GalatHttp(400, 'Deskripsi singkat minimal 20 karakter.');

  let foto = null;
  try {
    if (req.file) foto = await simpanGambar(req.file);
    const lama = await db.transaksi(async (c) => {
      const { rows: [ada] } = await c.query('SELECT status, foto FROM mitra WHERE pengguna_id = $1 FOR UPDATE', [req.pengguna.id]);
      if (ada?.status === 'menunggu') throw new GalatHttp(409, 'Pendaftaran mitra kamu masih menunggu persetujuan pemilik.');
      if (ada?.status === 'diterima') throw new GalatHttp(409, 'Kamu sudah menjadi mitra kerja sama.');
      if (ada) {
        // Pernah ditolak: boleh mendaftar lagi (kembali ke 'menunggu'); foto lama dipertahankan bila tidak ada yang baru.
        await c.query(
          `UPDATE mitra SET status = 'menunggu', nama_tampil = $2, bidang = $3, deskripsi = $4, foto = COALESCE($5, foto),
                  diajukan_pada = now(), diproses_pada = NULL WHERE pengguna_id = $1`,
          [req.pengguna.id, nama, bidang, deskripsi, foto]);
        return foto ? ada.foto : null;
      }
      await c.query(
        'INSERT INTO mitra (pengguna_id, nama_tampil, bidang, deskripsi, foto) VALUES ($1, $2, $3, $4, $5)',
        [req.pengguna.id, nama, bidang, deskripsi, foto]);
      return null;
    });
    await hapusBerkas(lama);
  } catch (e) {
    await hapusBerkas(foto);
    throw e;
  }
  res.status(201).json({ status: 'menunggu' });
}));

// ── Pemilik: daftar pendaftar + terima / tolak / cabut ──────────────────
router.get('/pemilik/mitra', auth.wajibPeran('pemilik'), bungkus(async (_req, res) => {
  const { rows } = await db.query(
    `SELECT m.pengguna_id AS id, m.status, m.nama_tampil AS nama, m.bidang, m.deskripsi, m.foto,
            m.diajukan_pada, m.diproses_pada,
            p.nama AS nama_akun, p.jenis, p.wa, p.email, p.alamat, p.kota
       FROM mitra m JOIN pengguna p ON p.id = m.pengguna_id
      ORDER BY array_position(ARRAY['menunggu', 'diterima', 'ditolak'], m.status), m.diajukan_pada DESC`);
  res.json(rows.map((r) => ({ ...r, wa: tampilWa(r.wa) })));
}));

// terima: menunggu/ditolak -> diterima · tolak: menunggu -> ditolak · cabut: diterima -> ditolak
const ASAL = { terima: ['menunggu', 'ditolak'], tolak: ['menunggu'], cabut: ['diterima'] };
const TUJUAN = { terima: 'diterima', tolak: 'ditolak', cabut: 'ditolak' };
router.post('/pemilik/mitra/:id/:aksi(terima|tolak|cabut)', auth.wajibPeran('pemilik'), bungkus(async (req, res) => {
  const id = idParam(req.params.id);
  const { aksi } = req.params;
  const { rowCount } = await db.query(
    'UPDATE mitra SET status = $2, diproses_pada = now() WHERE pengguna_id = $1 AND status = ANY($3::text[])',
    [id, TUJUAN[aksi], ASAL[aksi]]);
  if (!rowCount) {
    const ada = await db.query('SELECT 1 FROM mitra WHERE pengguna_id = $1', [id]);
    throw new GalatHttp(ada.rowCount ? 409 : 404, ada.rowCount ? 'Status mitra ini sudah berubah. Muat ulang halaman.' : 'Mitra tidak ditemukan.');
  }
  res.json({ status: TUJUAN[aksi] });
}));

module.exports = router;
