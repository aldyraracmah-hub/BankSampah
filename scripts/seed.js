/**
 *  npm run seed            -> akun pemilik (dari OWNER_* di .env) + Tips Pengolahan + Daftar Harga Sampah (PDF Nov 2026)
 *  npm run seed -- --demo  -> ditambah data contoh (pengguna, setoran, kegiatan, capaian) untuk mencoba semua halaman
 */
const { pool, transaksi } = require('../db');
const config = require('../config');
const { hashKataSandi } = require('../auth');
const { normalisasiWa } = require('../util');

const TIPS = [
  {
    judul: 'Eco-enzyme dari kulit buah', kategori: 'Organik', urutan: 1,
    ringkasan: 'Cairan fermentasi kulit buah, gula, dan air untuk pembersih alami dan pupuk cair.',
    deskripsi: 'Cairan hasil fermentasi sisa kulit buah, gula, dan air. Bisa dipakai sebagai pembersih alami dan pupuk cair tanaman.',
    bahan: ['Kulit buah segar (bukan sisa makanan matang atau bahan hewani)', 'Gula merah atau molase', 'Air', 'Toples atau botol plastik bertutup'],
    langkah: [
      'Perbandingan 1 bagian gula : 3 bagian kulit buah : 10 bagian air.',
      'Potong kulit buah kecil-kecil, larutkan gula dalam air, masukkan semua ke wadah.',
      'Sisakan ruang kosong di wadah, tutup rapat, simpan di tempat teduh.',
      'Fermentasi [lama: lengkapi dari pustaka]. Berhasil bila cairan cokelat, beraroma segar, dan pH di bawah 4.',
    ],
    pustaka: [
      'Marlianingrum, P. R., dkk. 2024. Pembuatan Eco Enzyme sebagai Solusi Pengolahan Limbah Rumah Tangga di Lingkungan STIE Muhammadiyah Jakarta. *Aksiologiya: Jurnal Pengabdian Kepada Masyarakat*, 8(1), 110–120. doi:10.30651/aks.v8i1.11322',
      'Firdausi, A. M. 2026. Jangan Dibuang! Kulit Buah Bisa Difermentasi Jadi Eco Enzyme, Begini Caranya. *detikHealth*, 1 November 2026. health.detik.com',
      'Setiati, dkk. [tahun]. Pembuatan Ekoenzim dari Limbah Kulit Buah Nanas pada Masyarakat Peduli Lingkungan di Desa Cigombong, Bogor. *JAMIN*, Universitas Trisakti. e-journal.trisakti.ac.id',
    ],
    catatan: 'Lengkapi tahun dan lama fermentasi dari pustaka sebelum dipublikasikan.',
  },
  { judul: 'Ampas kopi penyerap bau', kategori: 'Organik', urutan: 2 },
  { judul: 'Lilin dari minyak jelantah', kategori: 'Minyak bekas', urutan: 3 },
  { judul: 'Pot semai dari karton telur', kategori: 'Kertas', urutan: 4 },
  { judul: 'Keset dari kaos bekas', kategori: 'Tekstil', urutan: 5 },
];

async function seedPemilik() {
  const { wa: waMentah, email, kataSandi } = config.pemilik;
  if (!waMentah || !kataSandi) {
    console.warn('! OWNER_WA / OWNER_PASSWORD belum diisi di .env, akun pemilik dilewati.');
    return;
  }
  const wa = normalisasiWa(waMentah);
  if (!wa) throw new Error('OWNER_WA tidak valid.');
  if (kataSandi.length < 8) throw new Error('OWNER_PASSWORD minimal 8 karakter.');
  await pool.query(
    `INSERT INTO pengguna (peran, nama, wa, email, password_hash)
     VALUES ('pemilik', 'Pemilik', $1, $2, $3)
     ON CONFLICT ((true)) WHERE peran = 'pemilik'
     DO UPDATE SET wa = EXCLUDED.wa, email = EXCLUDED.email, password_hash = EXCLUDED.password_hash`,
    [wa, email ? email.toLowerCase() : null, await hashKataSandi(kataSandi)],
  );
  console.log(`✓ Akun pemilik siap (${email || waMentah})`);
}

async function seedTips() {
  const { rows: [{ n }] } = await pool.query('SELECT count(*)::int AS n FROM tips');
  if (n > 0) return console.log('· Tips sudah ada, dilewati.');
  for (const t of TIPS) {
    await pool.query(
      `INSERT INTO tips (judul, kategori, urutan, ringkasan, deskripsi, bahan, langkah, pustaka, catatan)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [t.judul, t.kategori, t.urutan, t.ringkasan ?? null, t.deskripsi ?? null, t.bahan ?? [], t.langkah ?? [], t.pustaka ?? [], t.catatan ?? null],
    );
  }
  console.log(`✓ ${TIPS.length} tips dimuat`);
}

async function seedHarga() {
  const { rows: [{ n }] } = await pool.query('SELECT count(*)::int AS n FROM harga_sampah');
  if (n > 0) return console.log('· Daftar harga sudah ada, dilewati.');
  const data = require('./data/harga-sampah');
  const periode = `${data.periode}-01`; // harga disimpan per bulan: date awal bulan
  let urutan = 0;
  await transaksi(async (c) => {
    await c.query('INSERT INTO harga_periode (periode, catatan) VALUES ($1, $2) ON CONFLICT (periode) DO UPDATE SET catatan = EXCLUDED.catatan',
      [periode, data.catatan.join('\n')]);
    for (const [kategori, baris] of Object.entries(data.kategori)) {
      for (const [no, jenis, deskripsi, satuan, harga, keterangan] of baris) {
        await c.query(
          `INSERT INTO harga_sampah (periode, kategori, no, jenis, deskripsi, satuan, harga, keterangan, urutan)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [periode, kategori, no || null, jenis, deskripsi, satuan, harga, keterangan, ++urutan]);
      }
    }
  });
  console.log(`✓ ${urutan} baris daftar harga (${data.periode}) dimuat`);
}

async function seedDemo() {
  const { rows: ada } = await pool.query(`SELECT 1 FROM pengguna WHERE wa = '6281234567801'`);
  if (ada.length) return console.log('· Data demo sudah ada, dilewati.');
  const sandi = await hashKataSandi('password123');

  await transaksi(async (c) => {
    const pengguna = [
      ['individu', 'Budi Santoso', null, '6281234567801', 'budi@example.com', 'Jl. Melati No. 12, RT 03/RW 02', 'Medan Baru', 'Medan', 'Dekat Masjid Al-Ikhlas'],
      ['kelompok', 'SMA Negeri 1 Medan', 'Ibu Rina', '6281234567802', 'sman1@example.com', 'Jl. Pendidikan No. 1', 'Medan Petisah', 'Medan', 'Seberang lapangan sekolah'],
      ['individu', 'Siti Aminah', null, '6281234567803', null, 'Jl. Kenanga No. 5', 'Medan Selayang', 'Medan', null],
    ];
    const id = [];
    for (const [jenis, nama, pj, wa, email, alamat, kel, kota, patokan] of pengguna) {
      const { rows: [r] } = await c.query(
        `INSERT INTO pengguna (jenis, nama, penanggung_jawab, wa, email, alamat, kelurahan_kecamatan, kota, patokan, password_hash)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
        [jenis, nama, pj, wa, email, alamat, kel, kota, patokan, sandi]);
      id.push(r.id);
    }

    // Setoran selesai tersebar di bulan-bulan sebelumnya + bulan ini (untuk grafik)
    // Harga per kategori dari daftar harga (dipakai rincian harga setoran SMA agar halaman Kerja Sama punya harga & total harga)
    const { rows: hs } = await c.query(
      `SELECT DISTINCT ON (kategori) id, kategori, jenis, satuan, harga FROM harga_sampah
        WHERE harga IS NOT NULL AND satuan = 'Kg' AND kategori IN ('Kertas', 'Logam', 'Kaca', 'Plastik') ORDER BY kategori, id`);
    const hargaPer = Object.fromEntries(hs.map((h) => [h.kategori.toLowerCase(), h]));
    const sebaran = [[40, 22], [60, 10], [45, 30], [78, 12], [65, 25], [95, 15]];
    for (let m = 0; m < 6; m++) {
      for (const [k, uid] of [[0, id[0]], [1, id[1]]]) {
        const proses = m === 0 ? `now() - interval '${k + 1} hours'` : `date_trunc('month', now()) - interval '${m} month' + interval '${9 + k} days'`;
        const { rows: [s] } = await c.query(
          `INSERT INTO setoran (pengguna_id, status, cara_setor, tanggal, jam, alamat, wa, diajukan_pada, diproses_pada)
           VALUES ($1, 'selesai', 'antar', (${proses})::date, '09:00', NULL, '6281234567801', ${proses} - interval '1 day', ${proses}) RETURNING id`, [uid]);
        const [a, b] = sebaran[m];
        const bagi = k === 0 ? [a * 0.3, b * 0.3, 2, 1] : [a * 0.2, b * 0.2, 1, 1];
        for (const [i, j] of ['plastik', 'kertas', 'logam', 'kaca'].entries()) {
          const berat = Math.max(0.5, Math.round(bagi[i] * 10) / 10);
          await c.query('INSERT INTO setoran_item VALUES ($1,$2,$3)', [s.id, j, berat]);
          const h = uid === id[1] && hargaPer[j];
          if (h) {
            await c.query(
              'INSERT INTO setoran_harga (setoran_id, harga_id, nama, satuan, jumlah, harga_satuan, kategori) VALUES ($1,$2,$3,$4,$5,$6,$7)',
              [s.id, h.id, h.jenis, h.satuan, berat, h.harga, h.kategori]);
          }
        }
      }
    }
    // Dua setoran menunggu konfirmasi (satu dijemput, satu antar sendiri)
    const menunggu = [[id[2], 'dijemput', 'Jl. Kenanga No. 5', 'Dekat warung Bu Ani', 'Tolong bawa karung.', [['plastik', 3.5], ['kertas', 2], ['organik', 4]]]];
    for (const [uid, cara, alamat, patokan, catatan, items] of menunggu) {
      const { rows: [s] } = await c.query(
        `INSERT INTO setoran (pengguna_id, cara_setor, tanggal, jam, alamat, patokan, wa, catatan)
         VALUES ($1,$2,(now() + interval '2 days')::date,'10:00',$3,$4,'6281234567803',$5) RETURNING id`, [uid, cara, alamat, patokan, catatan]);
      for (const [j, b] of items) await c.query('INSERT INTO setoran_item VALUES ($1,$2,$3)', [s.id, j, b]);
    }

    // Mitra kerja sama: SMA diterima (ada rincian harga), Budi diterima (belum ada rincian harga), Siti menunggu persetujuan
    await c.query(
      `INSERT INTO mitra (pengguna_id, status, nama_tampil, bidang, deskripsi, diproses_pada) VALUES
         ($1, 'diterima', 'SMA Negeri 1 Medan', 'Sekolah', 'Program bank sampah sekolah: siswa memilah dan menyetor sampah anorganik setiap bulan.', now() - interval '60 days'),
         ($2, 'diterima', 'Kedai Kopi Santoso', 'Usaha kuliner', 'Kedai kopi keluarga yang rutin menyetor botol plastik dan kardus bekas kemasan.', now() - interval '30 days')`,
      [id[1], id[0]]);
    await c.query(
      `INSERT INTO mitra (pengguna_id, nama_tampil, bidang, deskripsi) VALUES ($1, 'Warung Siti Aminah', 'Usaha kuliner', 'Warung makan rumahan yang ingin menyetor kardus dan botol bekas secara rutin.')`, [id[2]]);

    const keg = [
      ['Pelatihan Pemilahan Sampah', "now()", 'Pelatihan pemilahan sampah untuk warga sekitar bank sampah.'],
      ['Bersih Sungai Bersama', "now() - interval '20 days'", 'Kerja bakti membersihkan bantaran sungai bersama komunitas.'],
      ['Sosialisasi di Sekolah', "now() - interval '25 days'", 'Sosialisasi bank sampah di sekolah mitra.'],
      ['Panen Eco-enzyme', "now() - interval '45 days'", 'Warga memanen dan membagikan eco-enzyme hasil fermentasi.'],
      ['Tukar Sampah dengan Bibit', "now() - interval '50 days'", 'Setor sampah anorganik, dapat bibit tanaman.'],
    ];
    for (const [nama, tgl, desk] of keg) await c.query(`INSERT INTO kegiatan (nama, tanggal, deskripsi) VALUES ($1, ((${tgl}) AT TIME ZONE '${config.zonaWaktu}')::date, $2)`, [nama, desk]);

    for (const [i, nama] of ['Bank Sampah Terbaik', 'Kampung Bersih', 'Inovasi Daur Ulang', 'Mitra Lingkungan', 'Pengelola Sampah Teladan', 'Komunitas Hijau'].entries()) {
      await c.query(
        `INSERT INTO capaian (nama, pemberi, tahun, kategori, deskripsi) VALUES ($1, 'Dinas Lingkungan Hidup', $2, 'Pengelolaan sampah', 'Penghargaan atas peran bank sampah dalam pengelolaan sampah rumah tangga.')`,
        [nama, 2026 - (i % 3)]);
    }
    await c.query(`INSERT INTO pengaturan (kunci, nilai) VALUES ('wa','0812-0000-0000'),('email','info@example.com'),('alamat','Jl. Contoh No. 1, Medan'),('instagram','@banksampah.example') ON CONFLICT DO NOTHING`);
  });
  console.log('✓ Data demo dimuat. Pengguna demo: 081234567801 / 081234567802 / 081234567803, kata sandi: password123');
}

(async () => {
  await seedPemilik();
  await seedTips();
  await seedHarga();
  if (process.argv.includes('--demo')) await seedDemo();
})().catch((e) => { console.error('Seed gagal:', e.message); process.exitCode = 1; })
  .finally(() => pool.end());
