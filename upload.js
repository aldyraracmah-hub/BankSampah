const crypto = require('crypto');
const multer = require('multer');
const db = require('./db');
const { GalatHttp } = require('./util');

const MAKS_BYTE = 5 * 1024 * 1024;
const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

let tabelSiap = null;
function pastikanTabel() {
  return (tabelSiap ||= db.query(
    `CREATE TABLE IF NOT EXISTS berkas_gambar (
       nama text PRIMARY KEY,
       mime text NOT NULL,
       data bytea NOT NULL,
       dibuat_pada timestamptz NOT NULL DEFAULT now()
     )`,
  ).catch((e) => { tabelSiap = null; throw e; }));
}

/** Menerima berkas di memori; isinya diperiksa (magic bytes) sebelum disimpan ke PostgreSQL. */
const unggah = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAKS_BYTE, files: 8, fields: 30, fieldSize: 100 * 1024 },
});

function jenisGambar(b) {
  if (b.length > 12 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}

/**
 * Simpan satu berkas gambar ke PostgreSQL (persisten di Vercel/serverless).
 * Publik -> dikembalikan '/uploads/<nama>'. Privat -> dikembalikan '<nama>'.
 */
async function simpanGambar(berkas, { privat = false } = {}) {
  const ext = jenisGambar(berkas.buffer);
  if (!ext) throw new GalatHttp(400, 'Berkas harus berupa gambar JPG, PNG, atau WebP.');
  await pastikanTabel();
  const nama = `${crypto.randomBytes(16).toString('hex')}.${ext}`;
  await db.query('INSERT INTO berkas_gambar (nama, mime, data) VALUES ($1, $2, $3)', [nama, MIME[ext], berkas.buffer]);
  return privat ? nama : `/uploads/${nama}`;
}

/** Ambil berkas gambar dari PostgreSQL berdasarkan nama atau path '/uploads/...'. */
async function ambilGambar(namaAtauPath) {
  const nama = String(namaAtauPath || '').split('/').pop();
  if (!/^[a-f0-9]{32}\.(jpg|png|webp)$/.test(nama)) return null;
  await pastikanTabel();
  const { rows } = await db.query('SELECT mime, data FROM berkas_gambar WHERE nama = $1', [nama]);
  return rows[0] || null;
}

/** Hapus berkas hasil simpanGambar (abaikan bila sudah tidak ada). */
async function hapusBerkas(daftar) {
  const namaList = [].concat(daftar || []).filter(Boolean).map((f) => String(f).split('/').pop());
  if (!namaList.length) return;
  await pastikanTabel();
  await db.query('DELETE FROM berkas_gambar WHERE nama = ANY($1::text[])', [namaList]).catch(() => {});
}

module.exports = { unggah, simpanGambar, ambilGambar, hapusBerkas, MAKS_BYTE };
