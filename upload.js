const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');
const multer = require('multer');
const config = require('./config');
const { GalatHttp } = require('./util');

const MAKS_BYTE = 5 * 1024 * 1024;

/** Menerima berkas di memori; isinya diperiksa (magic bytes) sebelum ditulis ke disk. */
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
 * Simpan satu berkas gambar. Publik -> uploads/<acak>.<ext>, dikembalikan '/uploads/...'.
 * Privat -> uploads/privat/<acak>.<ext>, dikembalikan nama berkasnya saja.
 */
async function simpanGambar(berkas, { privat = false } = {}) {
  const ext = jenisGambar(berkas.buffer);
  if (!ext) throw new GalatHttp(400, 'Berkas harus berupa gambar JPG, PNG, atau WebP.');
  const nama = `${crypto.randomBytes(16).toString('hex')}.${ext}`;
  await fs.writeFile(path.join(privat ? config.uploadPrivatDir : config.uploadDir, nama), berkas.buffer, { flag: 'wx' });
  return privat ? nama : `/uploads/${nama}`;
}

/** Hapus berkas hasil simpanGambar (abaikan bila sudah tidak ada). */
async function hapusBerkas(daftar, { privat = false } = {}) {
  for (const f of [].concat(daftar || [])) {
    if (!f) continue;
    const nama = path.basename(f);
    await fs.unlink(path.join(privat ? config.uploadPrivatDir : config.uploadDir, nama)).catch(() => {});
  }
}

module.exports = { unggah, simpanGambar, hapusBerkas, MAKS_BYTE };
