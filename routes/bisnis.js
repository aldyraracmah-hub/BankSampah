// Pemilik: daftar harga sampah & histori nasabah.
const router = require('express').Router();
const db = require('../db');
const config = require('../config');
const { wajibPeran } = require('../auth');
const {
  GalatHttp, bungkus, teks, tanggalValid, idParam, tampilWa, JENIS_SAMPAH, namaBarang,
} = require('../util');

const TZ = config.zonaWaktu;
router.use('/pemilik', wajibPeran('pemilik'));

const hargaValid = (v) => {
  if (v === '' || v == null) return null; // kosong = tidak laku
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > 100_000_000) throw new GalatHttp(400, 'Harga harus berupa bilangan bulat Rupiah (0 atau lebih).');
  return n;
};

// ── Daftar harga ────────────────────────────────────────────────────────
// Ubah massal: { periode?, harga: [{ id, harga }] } — dipakai tombol "Simpan harga" di halaman Harga Sampah.
router.put('/pemilik/harga', bungkus(async (req, res) => {
  const b = req.body || {};
  const daftar = Array.isArray(b.harga) ? b.harga : [];
  if (daftar.length > 500) throw new GalatHttp(400, 'Terlalu banyak perubahan sekaligus.');
  const periode = b.periode === undefined ? undefined : teks(b.periode, { maks: 60, label: 'Periode' });
  await db.transaksi(async (c) => {
    for (const d of daftar) {
      const { rowCount } = await c.query('UPDATE harga_sampah SET harga = $2 WHERE id = $1', [idParam(d.id), hargaValid(d.harga)]);
      if (!rowCount) throw new GalatHttp(404, 'Ada baris harga yang tidak ditemukan.');
    }
    if (periode !== undefined) {
      if (periode) await c.query(`INSERT INTO pengaturan (kunci, nilai) VALUES ('harga_periode', $1) ON CONFLICT (kunci) DO UPDATE SET nilai = EXCLUDED.nilai`, [periode]);
      else await c.query(`DELETE FROM pengaturan WHERE kunci = 'harga_periode'`);
    }
  });
  res.json({ ok: true, diubah: daftar.length });
}));

// Catatan di bawah tabel harga (satu catatan per baris)
router.put('/pemilik/harga-catatan', bungkus(async (req, res) => {
  const daftar = Array.isArray(req.body?.catatan) ? req.body.catatan.map((x) => teks(x, { maks: 500 })).filter(Boolean) : [];
  if (daftar.length > 40) throw new GalatHttp(400, 'Terlalu banyak catatan.');
  if (daftar.length) {
    await db.query(`INSERT INTO pengaturan (kunci, nilai) VALUES ('harga_catatan', $1) ON CONFLICT (kunci) DO UPDATE SET nilai = EXCLUDED.nilai`, [daftar.join('\n')]);
  } else await db.query(`DELETE FROM pengaturan WHERE kunci = 'harga_catatan'`);
  res.json({ ok: true });
}));

const kolomHarga = (b, { wajib }) => {
  const kat = teks(b.kategori, { maks: 60, wajib, label: 'Kategori' });
  const jenis = teks(b.jenis, { maks: 100, wajib, label: 'Jenis sampah' });
  const satuan = b.satuan === undefined && !wajib ? undefined : (b.satuan || 'Kg');
  if (satuan !== undefined && !['Kg', 'Buah', 'Unit'].includes(satuan)) throw new GalatHttp(400, 'Satuan harus Kg, Buah, atau Unit.');
  return { kategori: kat, no: teks(b.no, { maks: 10 }), jenis, deskripsi: teks(b.deskripsi, { maks: 300 }), satuan, harga: hargaValid(b.harga), keterangan: teks(b.keterangan, { maks: 300 }) };
};

router.post('/pemilik/harga', bungkus(async (req, res) => {
  const v = kolomHarga(req.body || {}, { wajib: true });
  const { rows: [r] } = await db.query(
    `INSERT INTO harga_sampah (kategori, no, jenis, deskripsi, satuan, harga, keterangan, urutan)
     VALUES ($1, $2, $3, $4, $5, $6, $7, COALESCE((SELECT MAX(urutan) FROM harga_sampah), 0) + 1) RETURNING id`,
    [v.kategori, v.no, v.jenis, v.deskripsi, v.satuan, v.harga, v.keterangan]);
  res.status(201).json({ id: r.id });
}));

router.put('/pemilik/harga/:id', bungkus(async (req, res) => {
  const b = req.body || {};
  const v = kolomHarga(b, { wajib: false });
  const nilai = {};
  for (const k of ['kategori', 'no', 'jenis', 'deskripsi', 'satuan', 'harga', 'keterangan']) if (Object.hasOwn(b, k) && v[k] !== undefined) nilai[k] = v[k];
  const kunci = Object.keys(nilai);
  if (!kunci.length) throw new GalatHttp(400, 'Tidak ada data yang diubah.');
  const { rowCount } = await db.query(`UPDATE harga_sampah SET ${kunci.map((k, i) => `${k} = $${i + 2}`).join(', ')} WHERE id = $1`, [idParam(req.params.id), ...kunci.map((k) => nilai[k])]);
  if (!rowCount) throw new GalatHttp(404, 'Data tidak ditemukan.');
  res.json({ ok: true });
}));

router.delete('/pemilik/harga/:id', bungkus(async (req, res) => {
  const { rowCount } = await db.query('DELETE FROM harga_sampah WHERE id = $1', [idParam(req.params.id)]);
  if (!rowCount) throw new GalatHttp(404, 'Data tidak ditemukan.');
  res.json({ ok: true });
}));

// ── Histori nasabah ─────────────────────────────────────────────────────
const DITERIMA = 'round(s.nilai_uang * (100 - s.potongan_persen) / 100)';

router.get('/pemilik/nasabah', bungkus(async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : '';
  const nama = q ? `%${q.replace(/[\\%_]/g, '\\$&')}%` : null;
  const digit = q.replace(/\D/g, '').replace(/^0/, '');
  const { rows } = await db.query(
    `SELECT p.id, p.nama, p.jenis, p.wa, to_char(p.dibuat_pada AT TIME ZONE '${TZ}', 'YYYY-MM-DD') AS bergabung,
            COUNT(s.id) AS jumlah_setoran,
            COALESCE(SUM(t.kg) FILTER (WHERE s.status = 'selesai'), 0) AS total_kg,
            COALESCE(SUM(${DITERIMA}) FILTER (WHERE s.status = 'selesai'), 0)::bigint AS total_uang,
            to_char(MAX(s.diajukan_pada) AT TIME ZONE '${TZ}', 'YYYY-MM-DD') AS terakhir
       FROM pengguna p
       LEFT JOIN setoran s ON s.pengguna_id = p.id
       LEFT JOIN LATERAL (SELECT SUM(berat_kg) AS kg FROM setoran_item WHERE setoran_id = s.id) t ON true
      WHERE p.peran = 'pengguna'
        AND ($1::text IS NULL OR p.nama ILIKE $1 OR ($2 <> '' AND p.wa LIKE '%' || $2 || '%'))
      GROUP BY p.id
      ORDER BY MAX(s.diajukan_pada) DESC NULLS LAST, p.nama
      LIMIT 200`, [nama, digit]);
  res.json(rows.map((r) => ({ ...r, wa: tampilWa(r.wa) })));
}));

router.get('/pemilik/nasabah/:id', bungkus(async (req, res) => {
  const id = idParam(req.params.id);
  const { rows: [p] } = await db.query(
    `SELECT id, nama, jenis, penanggung_jawab, wa, email, alamat, kelurahan_kecamatan, kota, patokan,
            to_char(dibuat_pada AT TIME ZONE '${TZ}', 'YYYY-MM-DD') AS bergabung
       FROM pengguna WHERE id = $1 AND peran = 'pengguna'`, [id]);
  if (!p) throw new GalatHttp(404, 'Nasabah tidak ditemukan.');
  const { rows } = await db.query(
    `SELECT s.id, s.tanggal, s.status, s.cara_setor,
            (SELECT SUM(berat_kg) FROM setoran_item WHERE setoran_id = s.id) AS total,
            (SELECT string_agg(initcap(jenis), ', ' ORDER BY array_position($2::text[], jenis)) FROM setoran_item WHERE setoran_id = s.id) AS jenis_sampah,
            ${DITERIMA}::bigint AS diterima
       FROM setoran s WHERE s.pengguna_id = $1 ORDER BY s.diajukan_pada DESC, s.id DESC LIMIT 500`, [id, JENIS_SAMPAH]);
  const selesai = rows.filter((r) => r.status === 'selesai');
  res.json({
    nasabah: { ...p, wa: tampilWa(p.wa) },
    ringkasan: {
      jumlah_setoran: rows.length,
      total_kg: selesai.reduce((a, r) => a + r.total, 0),
      total_uang: selesai.reduce((a, r) => a + (r.diterima || 0), 0),
    },
    setoran: rows,
  });
}));

module.exports = router;
