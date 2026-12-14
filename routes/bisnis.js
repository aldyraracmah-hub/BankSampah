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

// ── Daftar harga (per bulan) ────────────────────────────────────────────
// Setiap bulan punya daftar sendiri (tabel harga_periode + harga_sampah.periode). Bulan dinyatakan 'YYYY-MM'.
const bulanValid = (v, label = 'Periode') => {
  const s = typeof v === 'string' ? v.trim() : '';
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(s);
  if (!m || +m[1] < 2000 || +m[1] > 2100) throw new GalatHttp(400, `${label} harus berformat YYYY-MM (mis. 2026-12).`);
  return s;
};
const awalBulan = (ym) => `${ym}-01`;

// Pastikan bulan itu sudah dibuat (ada di harga_periode); kembalikan awal bulan sebagai tanggal.
async function pastikanBulan(q, ym) {
  const { rowCount } = await q.query('SELECT 1 FROM harga_periode WHERE periode = $1::date', [awalBulan(ym)]);
  if (!rowCount) throw new GalatHttp(404, 'Daftar harga untuk bulan itu belum dibuat.');
  return awalBulan(ym);
}

// Buat bulan baru: { periode: 'YYYY-MM', salin_dari?: 'YYYY-MM' }. Dengan salin_dari, seluruh baris, harga, dan catatan
// bulan itu disalin sebagai titik awal (lalu harga diubah satu per satu); tanpa itu daftar dimulai kosong.
router.post('/pemilik/harga-periode', bungkus(async (req, res) => {
  const b = req.body || {};
  const ym = bulanValid(b.periode);
  const sumber = b.salin_dari ? bulanValid(b.salin_dari, 'Bulan sumber') : null;
  const salin = await db.transaksi(async (c) => {
    const { rowCount } = await c.query('SELECT 1 FROM harga_periode WHERE periode = $1::date', [awalBulan(ym)]);
    if (rowCount) throw new GalatHttp(409, 'Daftar harga bulan itu sudah ada.');
    let catatan = '';
    if (sumber) {
      const { rows: [p] } = await c.query('SELECT catatan FROM harga_periode WHERE periode = $1::date', [awalBulan(sumber)]);
      if (!p) throw new GalatHttp(404, 'Bulan sumber tidak ditemukan.');
      catatan = p.catatan;
    }
    await c.query('INSERT INTO harga_periode (periode, catatan) VALUES ($1::date, $2)', [awalBulan(ym), catatan]);
    if (!sumber) return 0;
    const { rowCount: n } = await c.query(
      `INSERT INTO harga_sampah (periode, kategori, no, jenis, deskripsi, satuan, harga, keterangan, urutan)
       SELECT $1::date, kategori, no, jenis, deskripsi, satuan, harga, keterangan, urutan
         FROM harga_sampah WHERE periode = $2::date ORDER BY urutan, id`, [awalBulan(ym), awalBulan(sumber)]);
    return n;
  });
  res.status(201).json({ periode: ym, disalin: salin });
}));

// Hapus seluruh daftar satu bulan. Rincian harga pada setoran lama tetap utuh (nama, satuan, harga disimpan sebagai snapshot).
router.delete('/pemilik/harga-periode/:periode', bungkus(async (req, res) => {
  const ym = bulanValid(req.params.periode);
  await db.transaksi(async (c) => {
    await pastikanBulan(c, ym);
    await c.query('DELETE FROM harga_sampah WHERE periode = $1::date', [awalBulan(ym)]);
    await c.query('DELETE FROM harga_periode WHERE periode = $1::date', [awalBulan(ym)]);
  });
  res.json({ ok: true });
}));

// Ubah massal: { harga: [{ id, harga }] } — dipakai tombol "Simpan harga" di halaman Harga Sampah (bulan yang sedang dibuka).
router.put('/pemilik/harga', bungkus(async (req, res) => {
  const b = req.body || {};
  const daftar = Array.isArray(b.harga) ? b.harga : [];
  if (daftar.length > 500) throw new GalatHttp(400, 'Terlalu banyak perubahan sekaligus.');
  await db.transaksi(async (c) => {
    for (const d of daftar) {
      const { rowCount } = await c.query('UPDATE harga_sampah SET harga = $2 WHERE id = $1', [idParam(d.id), hargaValid(d.harga)]);
      if (!rowCount) throw new GalatHttp(404, 'Ada baris harga yang tidak ditemukan.');
    }
  });
  res.json({ ok: true, diubah: daftar.length });
}));

// Catatan di bawah tabel harga untuk satu bulan: { periode: 'YYYY-MM', catatan: [teks, ...] }
router.put('/pemilik/harga-catatan', bungkus(async (req, res) => {
  const ym = bulanValid(req.body?.periode);
  const daftar = Array.isArray(req.body?.catatan) ? req.body.catatan.map((x) => teks(x, { maks: 500 })).filter(Boolean) : [];
  if (daftar.length > 40) throw new GalatHttp(400, 'Terlalu banyak catatan.');
  const { rowCount } = await db.query('UPDATE harga_periode SET catatan = $2 WHERE periode = $1::date', [awalBulan(ym), daftar.join('\n')]);
  if (!rowCount) throw new GalatHttp(404, 'Daftar harga untuk bulan itu belum dibuat.');
  res.json({ ok: true });
}));

const kolomHarga = (b, { wajib }) => {
  const kat = teks(b.kategori, { maks: 60, wajib, label: 'Kategori' });
  const jenis = teks(b.jenis, { maks: 100, wajib, label: 'Jenis sampah' });
  const satuan = b.satuan === undefined && !wajib ? undefined : (b.satuan || 'Kg');
  if (satuan !== undefined && !['Kg', 'Buah', 'Unit'].includes(satuan)) throw new GalatHttp(400, 'Satuan harus Kg, Buah, atau Unit.');
  return { kategori: kat, no: teks(b.no, { maks: 10 }), jenis, deskripsi: teks(b.deskripsi, { maks: 300 }), satuan, harga: hargaValid(b.harga), keterangan: teks(b.keterangan, { maks: 300 }) };
};

// Tambah satu baris ke bulan tertentu: { periode: 'YYYY-MM', kategori, jenis, ... }
router.post('/pemilik/harga', bungkus(async (req, res) => {
  const b = req.body || {};
  const ym = bulanValid(b.periode);
  const v = kolomHarga(b, { wajib: true });
  const id = await db.transaksi(async (c) => {
    const periode = await pastikanBulan(c, ym);
    const { rows: [r] } = await c.query(
      `INSERT INTO harga_sampah (periode, kategori, no, jenis, deskripsi, satuan, harga, keterangan, urutan)
       VALUES ($1::date, $2, $3, $4, $5, $6, $7, $8, COALESCE((SELECT MAX(urutan) FROM harga_sampah WHERE periode = $1::date), 0) + 1) RETURNING id`,
      [periode, v.kategori, v.no, v.jenis, v.deskripsi, v.satuan, v.harga, v.keterangan]);
    return r.id;
  });
  res.status(201).json({ id });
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
  const [{ rows: [ringkas] }, { rows }] = await Promise.all([
    db.query(
      `SELECT COUNT(*)::int AS jumlah_setoran,
              COALESCE(SUM(t.kg) FILTER (WHERE s.status = 'selesai'), 0) AS total_kg,
              COALESCE(SUM(${DITERIMA}) FILTER (WHERE s.status = 'selesai'), 0)::bigint AS total_uang
         FROM setoran s
         LEFT JOIN LATERAL (SELECT SUM(berat_kg) AS kg FROM setoran_item WHERE setoran_id = s.id) t ON true
        WHERE s.pengguna_id = $1`, [id]),
    db.query(
      `WITH mutasi AS (
         SELECT s.id,
                SUM(CASE WHEN s.status = 'selesai' THEN COALESCE(${DITERIMA}, 0) ELSE 0 END)
                  OVER (ORDER BY s.diajukan_pada ASC, s.id ASC)::bigint AS saldo
           FROM setoran s
          WHERE s.pengguna_id = $1
       )
       SELECT s.id, s.tanggal, s.status, s.potongan_persen, ${DITERIMA}::bigint AS diterima, m.saldo,
              COALESCE(SUM(i.berat_kg), 0) AS total_kg,
              COALESCE(
                json_agg(
                  json_build_object('jenis', i.jenis, 'berat_kg', i.berat_kg, 'isi', i.isi, 'kondisi', i.kondisi, 'keterangan', i.keterangan)
                  ORDER BY array_position($2::text[], i.jenis)
                ) FILTER (WHERE i.jenis IS NOT NULL),
                '[]'::json
              ) AS items
         FROM setoran s
         JOIN mutasi m ON m.id = s.id
         LEFT JOIN setoran_item i ON i.setoran_id = s.id
        WHERE s.pengguna_id = $1
        GROUP BY s.id, m.saldo
        ORDER BY s.diajukan_pada DESC, s.id DESC LIMIT 500`, [id, JENIS_SAMPAH]),
  ]);
  res.json({
    nasabah: { ...p, wa: tampilWa(p.wa) },
    ringkasan: ringkas,
    setoran: rows,
  });
}));

module.exports = router;
