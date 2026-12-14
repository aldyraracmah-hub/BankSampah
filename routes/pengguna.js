const path = require('path');
const router = require('express').Router();
const db = require('../db');
const config = require('../config');
const auth = require('../auth');
const { wajibPeran } = auth;
const { unggah, simpanGambar, ambilGambar, hapusBerkas } = require('../upload');
const {
  GalatHttp, bungkus, teks, emailValid, normalisasiWa, tampilWa, tanggalValid, idParam, JENIS_SAMPAH, JAM_SETOR,
  dalamAreaJemput, bacaItem,
} = require('../util');

const TZ = config.zonaWaktu;
const AWAL_BULAN = `date_trunc('month', now() AT TIME ZONE '${TZ}')`;
const hariIni = () => new Date().toLocaleDateString('sv-SE', { timeZone: TZ }); // YYYY-MM-DD

// ── Beranda pengguna ────────────────────────────────────────────────────
router.get('/pengguna/beranda', wajibPeran('pengguna'), bungkus(async (req, res) => {
  const id = req.pengguna.id;
  const DITERIMA = 'round(s.nilai_uang * (100 - s.potongan_persen) / 100)::bigint';
  const [per, bulan, riwayat, menunggu, uang] = await Promise.all([
    db.query(
      `SELECT i.jenis, SUM(i.berat_kg) AS kg FROM setoran s JOIN setoran_item i ON i.setoran_id = s.id
        WHERE s.pengguna_id = $1 AND s.status = 'selesai' GROUP BY i.jenis`, [id]),
    db.query(
      `SELECT COALESCE(SUM(i.berat_kg), 0) AS kg FROM setoran s JOIN setoran_item i ON i.setoran_id = s.id
        WHERE s.pengguna_id = $1 AND s.status = 'selesai' AND (s.diproses_pada AT TIME ZONE '${TZ}') >= ${AWAL_BULAN}`, [id]),
    db.query(
      `WITH mutasi AS (
         SELECT s.id,
                SUM(CASE WHEN s.status = 'selesai' THEN COALESCE(${DITERIMA}, 0) ELSE 0 END)
                  OVER (ORDER BY s.diajukan_pada ASC, s.id ASC)::bigint AS saldo
           FROM setoran s
          WHERE s.pengguna_id = $1
       )
       SELECT s.id, s.tanggal, s.status, s.cara_setor, s.potongan_persen, ${DITERIMA} AS diterima, m.saldo,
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
        ORDER BY s.diajukan_pada DESC, s.id DESC LIMIT 60`, [id, JENIS_SAMPAH]),
    db.query(`SELECT 1 FROM setoran WHERE pengguna_id = $1 AND status = 'menunggu'`, [id]),
    db.query(`SELECT COALESCE(SUM(${DITERIMA}), 0)::bigint AS total FROM setoran s WHERE s.pengguna_id = $1 AND s.status = 'selesai'`, [id]),
  ]);
  const berat = Object.fromEntries(JENIS_SAMPAH.map((j) => [j, 0]));
  for (const r of per.rows) berat[r.jenis] = r.kg;
  res.json({
    nama: req.pengguna.nama,
    total: Object.values(berat).reduce((a, b) => a + b, 0),
    bulan_ini: bulan.rows[0].kg,
    uang_total: uang.rows[0].total,
    berat,
    riwayat: riwayat.rows,
    ada_menunggu: menunggu.rowCount > 0,
    profil: {
      jenis: req.pengguna.jenis,
      nama: req.pengguna.nama,
      penanggung_jawab: req.pengguna.penanggung_jawab,
      email: req.pengguna.email,
      alamat: req.pengguna.alamat, kelurahan_kecamatan: req.pengguna.kelurahan_kecamatan,
      kota: req.pengguna.kota,
      patokan: req.pengguna.patokan, wa: tampilWa(req.pengguna.wa),
    },
  });
}));

// ── Ajukan setoran (satu formulir: jenis+berat, cara setor, jadwal, alamat, foto, catatan) ──
router.post('/pengguna/setoran', wajibPeran('pengguna'), unggah.single('foto'), bungkus(async (req, res) => {
  const b = req.body || {};
  let fotoTersimpan = null;
  try {
    let items;
    try { items = JSON.parse(b.items); } catch { items = null; }
    const daftarItem = bacaItem(items, { ketat: true });

    const cara = b.cara_setor;
    if (!['dijemput', 'antar'].includes(cara)) throw new GalatHttp(400, 'Pilih cara setor.');

    const tanggal = b.tanggal;
    const sekarang = hariIni();
    const maks = new Date(Date.parse(sekarang + 'T00:00:00Z') + 90 * 86400000).toISOString().slice(0, 10);
    if (!tanggalValid(tanggal)) throw new GalatHttp(400, 'Isi tanggal setoran.');
    if (tanggal < sekarang) throw new GalatHttp(400, 'Tanggal setoran tidak boleh sudah lewat.');
    if (tanggal > maks) throw new GalatHttp(400, 'Tanggal setoran maksimal 90 hari ke depan.');
    if (!JAM_SETOR.includes(b.jam)) throw new GalatHttp(400, 'Pilih jam setoran.');

    const pakaiAkun = b.pakai_akun === 'true' || b.pakai_akun === '1';
    let alamat = null, patokan = null, wa;
    if (pakaiAkun) {
      ({ alamat, patokan, wa } = req.pengguna);
    } else {
      alamat = teks(b.alamat, { maks: 300 });
      patokan = teks(b.patokan, { maks: 200 });
      wa = normalisasiWa(b.wa);
      if (!wa) throw new GalatHttp(400, 'Nomor WhatsApp tidak valid. Contoh: 08123456789.');
    }
    let potongan = 0;
    if (cara === 'dijemput') {
      if (!alamat) throw new GalatHttp(400, 'Alamat penjemputan wajib diisi.');
      const wilayah = pakaiAkun ? req.pengguna.kelurahan_kecamatan : null;
      if (!dalamAreaJemput(alamat, patokan, wilayah)) {
        throw new GalatHttp(400, `Penjemputan hanya tersedia untuk area ${config.jemput.area}. Silakan pilih antar sendiri.`);
      }
      potongan = config.jemput.potonganPersen;
    } else { alamat = null; patokan = null; }
    const catatan = teks(b.catatan, { maks: 500, label: 'Catatan' });

    if (req.file) fotoTersimpan = await simpanGambar(req.file, { privat: true });

    const id = await db.transaksi(async (c) => {
      const { rows: [s] } = await c.query(
        `INSERT INTO setoran (pengguna_id, cara_setor, tanggal, jam, alamat, patokan, wa, catatan, foto, potongan_persen)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
        [req.pengguna.id, cara, tanggal, b.jam, alamat, patokan, wa, catatan, fotoTersimpan, potongan],
      );
      for (const it of daftarItem) {
        await c.query(
          'INSERT INTO setoran_item (setoran_id, jenis, berat_kg, isi, kondisi, keterangan) VALUES ($1, $2, $3, $4, $5, $6)',
          [s.id, it.jenis, it.berat, it.isi, it.kondisi, it.keterangan]);
      }
      return s.id;
    });
    res.status(201).json({ id });
  } catch (e) {
    await hapusBerkas(fotoTersimpan, { privat: true });
    if (e.code === '23505' && e.constraint === 'setoran_satu_menunggu') {
      throw new GalatHttp(409, 'Setoran sebelumnya masih menunggu konfirmasi. Tunggu hingga diproses sebelum mengajukan lagi.');
    }
    throw e;
  }
}));

// ── Pengaturan akun pengguna ────────────────────────────────────────────
router.put('/pengguna/profil', wajibPeran('pengguna'), bungkus(async (req, res) => {
  const b = req.body || {};
  const p = req.pengguna;
  const nama = teks(b.nama, { wajib: true, maks: 150, label: 'Nama lengkap / nama lembaga' });
  const pj = teks(b.penanggung_jawab, { maks: 150, wajib: p.jenis === 'kelompok', label: 'Nama penanggung jawab' });
  const wa = normalisasiWa(b.wa);
  if (!wa) throw new GalatHttp(400, 'Nomor WhatsApp tidak valid. Contoh: 08123456789.');
  const email = teks(b.email, { maks: 254 })?.toLowerCase() ?? null;
  if (email && !emailValid(email)) throw new GalatHttp(400, 'Format email tidak valid.');
  const alamat = teks(b.alamat, { wajib: true, maks: 300, label: 'Alamat lengkap' });
  const kel = teks(b.kelurahan_kecamatan, { maks: 150 });
  const kota = teks(b.kota, { wajib: true, maks: 100, label: 'Kota' });
  const patokan = teks(b.patokan, { maks: 200 });

  const sandiBaru = typeof b.kata_sandi_baru === 'string' ? b.kata_sandi_baru : '';
  const sandiLama = typeof b.kata_sandi_lama === 'string' ? b.kata_sandi_lama : '';
  const ulangi = typeof b.ulangi_kata_sandi === 'string' ? b.ulangi_kata_sandi : '';
  let hashBaru = null;
  if (sandiBaru || sandiLama || ulangi) {
    if (!sandiLama) throw new GalatHttp(400, 'Isi kata sandi saat ini untuk mengganti kata sandi.');
    if (sandiBaru.length < 8) throw new GalatHttp(400, 'Kata sandi baru minimal 8 karakter.');
    if (sandiBaru.length > 200) throw new GalatHttp(400, 'Kata sandi baru terlalu panjang.');
    if (sandiBaru !== ulangi) throw new GalatHttp(400, 'Ulangi kata sandi baru tidak sama.');
    const { rows: [u] } = await db.query('SELECT password_hash FROM pengguna WHERE id = $1', [p.id]);
    if (!u || !(await auth.cocokKataSandi(sandiLama.slice(0, 200), u.password_hash))) {
      throw new GalatHttp(400, 'Kata sandi saat ini salah.');
    }
    hashBaru = await auth.hashKataSandi(sandiBaru);
  }

  try {
    await db.query(
      `UPDATE pengguna
          SET nama = $2, penanggung_jawab = $3, wa = $4, email = $5, alamat = $6,
              kelurahan_kecamatan = $7, kota = $8, patokan = $9,
              password_hash = COALESCE($10, password_hash)
        WHERE id = $1`,
      [p.id, nama, pj, wa, email, alamat, kel, kota, patokan, hashBaru],
    );
  } catch (e) {
    if (e.code === '23505') {
      throw new GalatHttp(409, e.constraint === 'pengguna_email_uq'
        ? 'Email ini sudah digunakan akun lain.'
        : 'Nomor WhatsApp ini sudah digunakan akun lain.');
    }
    throw e;
  }
  res.json({ ok: true });
}));

// ── Foto sampah: privat, hanya pemilik akun setoran & pemilik bank sampah ──
router.get('/setoran/:id/foto', bungkus(async (req, res) => {
  if (!req.pengguna) throw new GalatHttp(401, 'Silakan masuk terlebih dahulu.');
  const { rows } = await db.query('SELECT pengguna_id, foto FROM setoran WHERE id = $1', [idParam(req.params.id)]);
  const s = rows[0];
  if (!s || !s.foto || (req.pengguna.peran !== 'pemilik' && s.pengguna_id !== req.pengguna.id)) {
    throw new GalatHttp(404, 'Foto tidak ditemukan.');
  }
  const g = await ambilGambar(s.foto);
  if (!g) throw new GalatHttp(404, 'Foto tidak ditemukan.');
  res.set('Cache-Control', 'private, max-age=3600').type(g.mime).send(g.data);
}));

module.exports = router;
