const path = require('path');

console.log(process.cwd())
const akar = path.join(process.cwd());
try { process.loadEnvFile('.env'); } catch { /* .env opsional */ }

module.exports = {
  akar,
  port: Number(process.env.PORT) || 3000,
  databaseUrl: process.env.DATABASE_URL || 'postgres://banksampah:banksampah@localhost:5432/banksampah',
  produksi: process.env.NODE_ENV === 'production',
  trustProxy: process.env.TRUST_PROXY ? Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY : false,
  uploadDir: path.join(akar, 'uploads'),
  uploadPrivatDir: path.join(akar, 'uploads', 'privat'),
  hariSesi: 14,
  // Penjemputan hanya untuk alamat yang memuat salah satu kata kunci area (dipisah koma di .env)
  jemput: {
    area: process.env.PICKUP_AREA_LABEL || 'Pasar 1',
    kataKunci: (process.env.PICKUP_AREA_KEYWORDS || 'pasar 1,pasar i').split(',').map((k) => k.trim()).filter(Boolean),
    potonganPersen: process.env.PICKUP_FEE_PERCENT !== undefined ? Number(process.env.PICKUP_FEE_PERCENT) : 5,
  },
  zonaWaktu: 'Asia/Jakarta',
  pemilik: {
    wa: process.env.OWNER_WA,
    email: process.env.OWNER_EMAIL,
    kataSandi: process.env.OWNER_PASSWORD,
  },
};
