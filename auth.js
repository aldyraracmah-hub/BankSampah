const crypto = require('crypto');
const { promisify } = require('util');
const db = require('./db');
const config = require('./config');
const { GalatHttp } = require('./util');

const scrypt = promisify(crypto.scrypt);
const NAMA_COOKIE = 'sid';

// ── Kata sandi (scrypt bawaan Node, tanpa dependensi tambahan) ──────────
async function hashKataSandi(kataSandi) {
  const garam = crypto.randomBytes(16);
  const kunci = await scrypt(kataSandi, garam, 64);
  return `scrypt$${garam.toString('base64')}$${kunci.toString('base64')}`;
}

async function cocokKataSandi(kataSandi, tersimpan) {
  const [skema, garam, kunci] = String(tersimpan).split('$');
  if (skema !== 'scrypt' || !garam || !kunci) return false;
  const harapan = Buffer.from(kunci, 'base64');
  const hasil = await scrypt(kataSandi, Buffer.from(garam, 'base64'), harapan.length);
  return crypto.timingSafeEqual(hasil, harapan);
}

// ── Cookie & sesi ───────────────────────────────────────────────────────
function ambilCookie(req, nama) {
  for (const bagian of (req.headers.cookie || '').split(';')) {
    const i = bagian.indexOf('=');
    if (i > 0 && bagian.slice(0, i).trim() === nama) return decodeURIComponent(bagian.slice(i + 1).trim());
  }
  return null;
}

function setCookie(res, nama, nilai, { hari, hapus = false } = {}) {
  const atribut = [`${nama}=${hapus ? '' : encodeURIComponent(nilai)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax'];
  if (hapus) atribut.push('Max-Age=0');
  else if (hari) atribut.push(`Max-Age=${hari * 86400}`);
  if (config.produksi) atribut.push('Secure');
  const lama = [].concat(res.getHeader('Set-Cookie') || []);
  res.setHeader('Set-Cookie', [...lama, atribut.join('; ')]);
}

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

async function buatSesi(res, penggunaId) {
  const token = crypto.randomBytes(32).toString('base64url');
  await db.query(
    `INSERT INTO sesi (token_hash, pengguna_id, kedaluwarsa)
     VALUES ($1, $2, now() + make_interval(days => $3))`,
    [sha256(token), penggunaId, config.hariSesi],
  );
  setCookie(res, NAMA_COOKIE, token, { hari: config.hariSesi });
}

async function akhiriSesi(req, res) {
  const token = ambilCookie(req, NAMA_COOKIE);
  if (token) await db.query('DELETE FROM sesi WHERE token_hash = $1', [sha256(token)]);
  setCookie(res, NAMA_COOKIE, '', { hapus: true });
}

/** Middleware: isi req.pengguna bila cookie sesi valid. */
async function muatPengguna(req, _res, next) {
  try {
    req.pengguna = null;
    const token = ambilCookie(req, NAMA_COOKIE);
    if (token) {
      const { rows } = await db.query(
        `SELECT p.id, p.peran, p.jenis, p.nama, p.wa, p.email, p.alamat, p.kelurahan_kecamatan, p.patokan
           FROM sesi s JOIN pengguna p ON p.id = s.pengguna_id
          WHERE s.token_hash = $1 AND s.kedaluwarsa > now()`,
        [sha256(token)],
      );
      req.pengguna = rows[0] || null;
    }
    next();
  } catch (e) { next(e); }
}

const wajibPeran = (peran) => (req, _res, next) => {
  if (!req.pengguna) return next(new GalatHttp(401, 'Silakan masuk terlebih dahulu.'));
  if (req.pengguna.peran !== peran) return next(new GalatHttp(403, 'Akses ditolak.'));
  next();
};

const berandaPeran = (peran) => (peran === 'pemilik' ? 'beranda-pemilik.html' : 'beranda-pengguna.html');

// ── Pembatas percobaan (in-memory, cukup untuk satu proses) ─────────────
const percobaan = new Map();
function batasi(kunci, maks, jendelaMs) {
  const sekarang = Date.now();
  let p = percobaan.get(kunci);
  if (!p || p.reset < sekarang) { p = { n: 0, reset: sekarang + jendelaMs }; percobaan.set(kunci, p); }
  p.n += 1;
  if (percobaan.size > 5000) for (const [k, v] of percobaan) if (v.reset < sekarang) percobaan.delete(k);
  if (p.n > maks) throw new GalatHttp(429, 'Terlalu banyak percobaan. Coba lagi beberapa menit lagi.');
}

module.exports = {
  hashKataSandi, cocokKataSandi, ambilCookie, setCookie,
  buatSesi, akhiriSesi, muatPengguna, wajibPeran, berandaPeran, batasi,
};
