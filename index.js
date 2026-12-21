const fs = require('fs');
const path = require('path');
const express = require('express');
const config = require('./config');
const db = require('./db');
const auth = require('./auth');
const { GalatHttp, bungkus } = require('./util');
const { MAKS_BYTE, ambilGambar } = require('./upload');

const app = express();
app.disable('x-powered-by');
if (config.trustProxy) app.set('trust proxy', config.trustProxy);

app.use((_req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Content-Security-Policy': [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src https://fonts.gstatic.com",
      "img-src 'self' data: blob:",
      "connect-src 'self'",
      "frame-ancestors 'none'",
      "form-action 'self'",
      "base-uri 'self'",
    ].join('; '),
  });
  next();
});

// ── Aset statis (struktur berkas asli tetap: HTML di akar, css/, js/) ───
app.use('/css', express.static(path.join(config.akar, 'css')));
app.use('/js', express.static(path.join(config.akar, 'js')));
app.use('/assets', express.static(path.join(config.akar, 'assets')));
app.use('/uploads/privat', (_req, res) => res.status(404).end()); // foto setoran hanya lewat /api/setoran/:id/foto
app.get('/uploads/:nama', bungkus(async (req, res) => {
  const g = await ambilGambar(req.params.nama);
  if (!g) return res.status(404).end();
  res.set('Cache-Control', 'public, max-age=604800, immutable').type(g.mime).send(g.data);
}));

app.use(auth.muatPengguna);

// ── Halaman HTML, dengan penjagaan peran ────────────────────────────────
const HALAMAN = new Set(fs.readdirSync(config.akar).filter((f) => f.endsWith('.html')));
const PERAN_HALAMAN = {
  'beranda-pemilik.html': 'pemilik',
  'detail-setoran.html': 'pemilik',
  'nasabah.html': 'pemilik',
  'kelola-capaian.html': 'pemilik',
  'kelola-tips.html': 'pemilik',
  'kelola-kegiatan.html': 'pemilik',
  'kelola-produk.html': 'pemilik',
  'kelola-mitra.html': 'pemilik',
  'kelola-donasi.html': 'pemilik',
  'kelola-pendukung.html': 'pemilik',
  'edit-tentang.html': 'pemilik',
  'beranda-pengguna.html': 'pengguna',
};

function halaman(nama) {
  return (req, res) => {
    const peran = PERAN_HALAMAN[nama];
    if (peran) {
      if (!req.pengguna) return res.redirect(302, '/masuk.html');
      if (req.pengguna.peran !== peran) return res.redirect(302, '/' + auth.berandaPeran(req.pengguna.peran));
      res.set('Cache-Control', 'no-store');
    } else if ((nama === 'index.html' || nama === 'masuk.html') && req.pengguna) {
      // Sudah masuk: beranda yang tampil adalah beranda sesuai peran.
      return res.redirect(302, '/' + auth.berandaPeran(req.pengguna.peran));
    }
    res.sendFile(path.join(config.akar, nama));
  };
}
app.get('/', halaman('index.html'));
app.get('/:nama', (req, res, next) => (HALAMAN.has(req.params.nama) ? halaman(req.params.nama)(req, res) : next()));

// ── API ─────────────────────────────────────────────────────────────────
app.use('/api', (req, res, next) => {
  // Pertahanan CSRF tambahan: tolak permintaan tulis lintas-origin.
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.headers.origin) {
    let host = null;
    try { host = new URL(req.headers.origin).host; } catch { /* abaikan */ }
    if (host !== req.headers.host) return res.status(403).json({ galat: 'Permintaan ditolak.' });
  }
  res.set('Cache-Control', 'no-store');
  next();
});
app.use('/api', express.json({ limit: '100kb' }));
app.use('/api', require('./routes/akun'));
app.use('/api', require('./routes/publik'));
app.use('/api', require('./routes/pengguna'));
app.use('/api', require('./routes/pemilik'));
app.use('/api', require('./routes/bisnis'));
app.use('/api', require('./routes/mitra'));
app.use('/api', (_req, res) => res.status(404).json({ galat: 'Endpoint tidak ditemukan.' }));

app.use((_req, res) => res.status(404).type('text').send('Halaman tidak ditemukan.'));

app.use((err, _req, res, next) => {
  if (res.headersSent) return next(err);
  if (err instanceof GalatHttp) return res.status(err.status).json({ galat: err.message });
  if (err.name === 'MulterError') {
    return err.code === 'LIMIT_FILE_SIZE'
      ? res.status(413).json({ galat: `Ukuran foto maksimal ${MAKS_BYTE / 1024 / 1024} MB.` })
      : res.status(400).json({ galat: 'Unggahan tidak valid.' });
  }
  if (err.type === 'entity.parse.failed') return res.status(400).json({ galat: 'Data yang dikirim tidak valid.' });
  if (err.type === 'entity.too.large') return res.status(413).json({ galat: 'Data terlalu besar.' });
  console.error(err);
  res.status(500).json({ galat: 'Terjadi kesalahan pada server.' });
});

module.exports = app;

if (require.main === module) {
  const bersihkanSesi = () => db.query('DELETE FROM sesi WHERE kedaluwarsa < now()').catch((e) => console.error(e.message));
  bersihkanSesi();
  setInterval(bersihkanSesi, 60 * 60 * 1000).unref();

  const server = app.listen(config.port, () => console.log(`Bank Sampah berjalan di http://localhost:${config.port}`));
  const tutup = () => server.close(() => db.pool.end().then(() => process.exit(0)));
  process.on('SIGTERM', tutup);
  process.on('SIGINT', tutup);
}
