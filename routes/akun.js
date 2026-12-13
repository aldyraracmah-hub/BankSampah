const router = require('express').Router();
const db = require('../db');
const auth = require('../auth');
const {
  GalatHttp, bungkus, teks, emailValid, normalisasiWa, JENIS_SAMPAH,
} = require('../util');

const VOLUME = ['kurang-10', '10-50', '51-100', 'lebih-100'];
const CARA = ['antar', 'dijemput', 'keduanya'];
const HASH_PALSU = 'scrypt$AAAAAAAAAAAAAAAAAAAAAA==$' + Buffer.alloc(64).toString('base64'); // meratakan waktu respons

router.get('/saya', (req, res) => {
  res.set('Cache-Control', 'no-store');
  const p = req.pengguna;
  res.json(p ? { masuk: true, nama: p.nama, peran: p.peran, jenis: p.jenis, beranda: auth.berandaPeran(p.peran) } : { masuk: false });
});

// Pendaftaran SELALU membuat akun Pengguna. Kolom "peran" dari klien diabaikan sepenuhnya.
router.post('/daftar', bungkus(async (req, res) => {
  auth.batasi(`daftar:${req.ip}`, 10, 60 * 60 * 1000);
  const b = req.body || {};

  const jenis = b.jenis;
  if (!['individu', 'kelompok'].includes(jenis)) throw new GalatHttp(400, 'Pilih daftar sebagai Individu atau Kelompok.');
  const nama = teks(b.nama, { wajib: true, maks: 150, label: 'Nama lengkap / nama lembaga' });
  const pj = teks(b.penanggung_jawab, { maks: 150, wajib: jenis === 'kelompok', label: 'Nama penanggung jawab' });
  const wa = normalisasiWa(b.wa);
  if (!wa) throw new GalatHttp(400, 'Nomor WhatsApp tidak valid. Contoh: 08123456789.');
  const email = teks(b.email, { maks: 254 })?.toLowerCase() ?? null;
  if (email && !emailValid(email)) throw new GalatHttp(400, 'Format email tidak valid.');
  const alamat = teks(b.alamat, { wajib: true, maks: 300, label: 'Alamat lengkap' });
  const kel = teks(b.kelurahan_kecamatan, { maks: 150 });
  const kota = teks(b.kota, { wajib: true, maks: 100, label: 'Kota' });
  const patokan = teks(b.patokan, { maks: 200 });
  const jenisSampah = [...new Set([].concat(b.jenis_sampah || []))].filter((j) => JENIS_SAMPAH.includes(j));
  const volume = VOLUME.includes(b.perkiraan_volume) ? b.perkiraan_volume : null;
  const cara = CARA.includes(b.cara_setor) ? b.cara_setor : null;

  const sandi = typeof b.kata_sandi === 'string' ? b.kata_sandi : '';
  if (sandi.length < 8) throw new GalatHttp(400, 'Kata sandi minimal 8 karakter.');
  if (sandi.length > 200) throw new GalatHttp(400, 'Kata sandi terlalu panjang.');
  if (sandi !== b.ulangi_kata_sandi) throw new GalatHttp(400, 'Ulangi kata sandi tidak sama.');

  let baru;
  try {
    ({ rows: [baru] } = await db.query(
      `INSERT INTO pengguna (peran, jenis, nama, penanggung_jawab, wa, email, alamat, kelurahan_kecamatan,
                             kota, patokan, jenis_sampah, perkiraan_volume, cara_setor_pref, password_hash)
       VALUES ('pengguna', $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       RETURNING id, peran`,
      [jenis, nama, pj, wa, email, alamat, kel, kota, patokan, jenisSampah, volume, cara, await auth.hashKataSandi(sandi)],
    ));
  } catch (e) {
    if (e.code === '23505') {
      throw new GalatHttp(409, e.constraint === 'pengguna_email_uq'
        ? 'Email ini sudah terdaftar. Silakan masuk.'
        : 'Nomor WhatsApp ini sudah terdaftar. Silakan masuk.');
    }
    throw e;
  }
  await auth.buatSesi(res, baru.id);
  res.status(201).json({ peran: baru.peran, tujuan: auth.berandaPeran(baru.peran) });
}));

router.post('/masuk', bungkus(async (req, res) => {
  const identitas = typeof req.body?.identitas === 'string' ? req.body.identitas.trim() : '';
  const sandi = typeof req.body?.kata_sandi === 'string' ? req.body.kata_sandi : '';
  if (!identitas || !sandi) throw new GalatHttp(400, 'Isi nomor WhatsApp atau email dan kata sandi.');
  auth.batasi(`masuk:${req.ip}:${identitas.toLowerCase()}`, 8, 15 * 60 * 1000);

  const adalahEmail = identitas.includes('@');
  const { rows } = await db.query(
    adalahEmail
      ? 'SELECT id, peran, password_hash FROM pengguna WHERE lower(email) = $1'
      : 'SELECT id, peran, password_hash FROM pengguna WHERE wa = $1',
    [adalahEmail ? identitas.toLowerCase() : normalisasiWa(identitas)],
  );
  const p = rows[0];
  const cocok = await auth.cocokKataSandi(sandi.slice(0, 200), p ? p.password_hash : HASH_PALSU);
  if (!p || !cocok) throw new GalatHttp(401, 'Nomor WhatsApp/email atau kata sandi salah.');

  await auth.buatSesi(res, p.id);
  res.json({ peran: p.peran, tujuan: auth.berandaPeran(p.peran) });
}));

router.post('/keluar', bungkus(async (req, res) => {
  await auth.akhiriSesi(req, res);
  res.json({ ok: true });
}));

module.exports = router;
