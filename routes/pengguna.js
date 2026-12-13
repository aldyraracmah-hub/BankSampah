const path = require('path');
const router = require('express').Router();
const db = require('../db');
const config = require('../config');
const { wajibPeran } = require('../auth');
const { unggah, simpanGambar, hapusBerkas } = require('../upload');
const {
  GalatHttp, bungkus, teks, normalisasiWa, tampilWa, tanggalValid, idParam, JENIS_SAMPAH, JAM_SETOR,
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
      `SELECT s.id, s.tanggal, s.status, s.cara_setor, s.potongan_persen, ${DITERIMA} AS diterima,
              i.jenis, i.berat_kg, i.isi, i.kondisi, i.keterangan
         FROM setoran s JOIN setoran_item i ON i.setoran_id = s.id
        WHERE s.pengguna_id = $1
        ORDER BY s.diajukan_pada DESC, s.id DESC, array_position($2::text[], i.jenis) LIMIT 60`, [id, JENIS_SAMPAH]),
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
      alamat: req.pengguna.alamat, kelurahan_kecamatan: req.pengguna.kelurahan_kecamatan,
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

// ── Foto sampah: privat, hanya pemilik akun setoran & pemilik bank sampah ──
router.get('/setoran/:id/foto', bungkus(async (req, res) => {
  if (!req.pengguna) throw new GalatHttp(401, 'Silakan masuk terlebih dahulu.');
  const { rows } = await db.query('SELECT pengguna_id, foto FROM setoran WHERE id = $1', [idParam(req.params.id)]);
  const s = rows[0];
  if (!s || !s.foto || (req.pengguna.peran !== 'pemilik' && s.pengguna_id !== req.pengguna.id)) {
    throw new GalatHttp(404, 'Foto tidak ditemukan.');
  }
  res.set('Cache-Control', 'private, max-age=3600');
  res.sendFile(path.join(config.uploadPrivatDir, path.basename(s.foto)));
}));

module.exports = router;
