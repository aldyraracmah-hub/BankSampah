-- Skema PostgreSQL · Bank Sampah Induk New Normal
-- Aman dijalankan berulang kali (idempoten): npm run migrate

-- ── Akun ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS pengguna (
  id                  bigserial PRIMARY KEY,
  peran               text NOT NULL DEFAULT 'pengguna' CHECK (peran IN ('pemilik', 'pengguna')),
  jenis               text CHECK (jenis IN ('individu', 'kelompok')),
  nama                text NOT NULL,
  penanggung_jawab    text,
  wa                  text NOT NULL,              -- dinormalisasi: 62812xxxxxxx
  email               text,                       -- disimpan huruf kecil
  alamat              text,
  kelurahan_kecamatan text,
  kota                text,
  patokan             text,
  jenis_sampah        text[] NOT NULL DEFAULT '{}',
  perkiraan_volume    text CHECK (perkiraan_volume IN ('kurang-10', '10-50', '51-100', 'lebih-100')),
  cara_setor_pref     text CHECK (cara_setor_pref IN ('antar', 'dijemput', 'keduanya')),
  password_hash       text NOT NULL,
  dibuat_pada         timestamptz NOT NULL DEFAULT now(),
  CHECK (peran = 'pemilik' OR jenis IS NOT NULL),
  CHECK (jenis IS DISTINCT FROM 'kelompok' OR penanggung_jawab IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS pengguna_wa_uq    ON pengguna (wa);
CREATE UNIQUE INDEX IF NOT EXISTS pengguna_email_uq ON pengguna (lower(email)) WHERE email IS NOT NULL;
-- Hanya boleh ada SATU akun pemilik, dijamin oleh database itu sendiri.
CREATE UNIQUE INDEX IF NOT EXISTS pengguna_satu_pemilik ON pengguna ((true)) WHERE peran = 'pemilik';

CREATE TABLE IF NOT EXISTS sesi (
  token_hash  text PRIMARY KEY,                   -- SHA-256 dari token cookie
  pengguna_id bigint NOT NULL REFERENCES pengguna (id) ON DELETE CASCADE,
  kedaluwarsa timestamptz NOT NULL,
  dibuat_pada timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sesi_kedaluwarsa_idx ON sesi (kedaluwarsa);
CREATE INDEX IF NOT EXISTS sesi_pengguna_idx    ON sesi (pengguna_id);

-- ── Setoran ─────────────────────────────────────────────────────────────
-- menunggu = "Menunggu konfirmasi", selesai = pemilik menekan "Terima",
-- dibatalkan = pemilik menekan "Batal". Hanya 'selesai' yang dihitung sebagai sampah terkumpul.
CREATE TABLE IF NOT EXISTS setoran (
  id            bigserial PRIMARY KEY,
  pengguna_id   bigint NOT NULL REFERENCES pengguna (id) ON DELETE CASCADE,
  status        text NOT NULL DEFAULT 'menunggu' CHECK (status IN ('menunggu', 'selesai', 'dibatalkan')),
  cara_setor    text NOT NULL CHECK (cara_setor IN ('dijemput', 'antar')),
  tanggal       date NOT NULL,
  jam           time NOT NULL,
  alamat        text,
  patokan       text,
  wa            text NOT NULL,
  catatan       text,
  foto          text,                             -- nama file di uploads/privat (tidak publik)
  diajukan_pada timestamptz NOT NULL DEFAULT now(),
  diproses_pada timestamptz,
  CHECK ((status = 'menunggu') = (diproses_pada IS NULL)),
  CHECK (cara_setor <> 'dijemput' OR alamat IS NOT NULL)
);
-- Satu pengguna hanya boleh punya satu setoran yang masih menunggu konfirmasi.
CREATE UNIQUE INDEX IF NOT EXISTS setoran_satu_menunggu ON setoran (pengguna_id) WHERE status = 'menunggu';
CREATE INDEX IF NOT EXISTS setoran_pengguna_idx ON setoran (pengguna_id, diajukan_pada DESC);
CREATE INDEX IF NOT EXISTS setoran_diproses_idx ON setoran (diproses_pada) WHERE status = 'selesai';

CREATE TABLE IF NOT EXISTS setoran_item (
  setoran_id bigint NOT NULL REFERENCES setoran (id) ON DELETE CASCADE,
  jenis      text   NOT NULL CHECK (jenis IN ('plastik', 'kertas', 'logam', 'kaca', 'organik')),
  berat_kg   numeric(8, 2) NOT NULL CHECK (berat_kg > 0),
  PRIMARY KEY (setoran_id, jenis)
);

-- Rincian sampah per jenis (isi + terpilah/tercampur) dan uang nasabah.
ALTER TABLE setoran_item ADD COLUMN IF NOT EXISTS isi        text;
ALTER TABLE setoran_item ADD COLUMN IF NOT EXISTS kondisi    text CHECK (kondisi IN ('terpilah', 'tercampur'));
ALTER TABLE setoran_item ADD COLUMN IF NOT EXISTS keterangan text;
-- nilai_uang = uang bruto (Rupiah) yang diinput pemilik; potongan_persen = potongan biaya penjemputan
-- yang dicatat saat setoran diajukan (0 untuk antar sendiri). Uang diterima = nilai_uang * (100 - potongan) / 100.
ALTER TABLE setoran ADD COLUMN IF NOT EXISTS nilai_uang      bigint CHECK (nilai_uang >= 0);
ALTER TABLE setoran ADD COLUMN IF NOT EXISTS potongan_persen numeric(5, 2) NOT NULL DEFAULT 0 CHECK (potongan_persen BETWEEN 0 AND 100);
ALTER TABLE setoran ADD COLUMN IF NOT EXISTS diedit_pada     timestamptz;

-- ── Konten situs (dikelola pemilik) ─────────────────────────────────────
CREATE TABLE IF NOT EXISTS kegiatan (
  id          bigserial PRIMARY KEY,
  nama        text NOT NULL,
  tanggal     date NOT NULL,
  deskripsi   text,
  foto        text,
  dibuat_pada timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS kegiatan_tanggal_idx ON kegiatan (tanggal DESC);

CREATE TABLE IF NOT EXISTS capaian (
  id           bigserial PRIMARY KEY,
  nama         text NOT NULL,
  pemberi      text,
  tahun        integer CHECK (tahun BETWEEN 1900 AND 2200),
  kategori     text,
  deskripsi    text,
  foto         text,
  dokumentasi  text[] NOT NULL DEFAULT '{}',
  dibuat_pada  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tips (
  id          bigserial PRIMARY KEY,
  judul       text NOT NULL,
  kategori    text NOT NULL,
  ringkasan   text,
  deskripsi   text,
  bahan       text[] NOT NULL DEFAULT '{}',
  langkah     text[] NOT NULL DEFAULT '{}',
  pustaka     text[] NOT NULL DEFAULT '{}',        -- *miring* untuk huruf miring
  catatan     text,
  foto        text,
  urutan      integer NOT NULL DEFAULT 0,
  dibuat_pada timestamptz NOT NULL DEFAULT now()
);

-- Halaman "Tentang Kami": tepat satu baris.
CREATE TABLE IF NOT EXISTS tentang (
  id          smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  paragraf    text[] NOT NULL DEFAULT '{}',
  foto        text,
  visi        text,
  misi        text,
  lokasi_jam  text
);

-- Kontak di footer: wa, email, alamat, instagram.
CREATE TABLE IF NOT EXISTS pengaturan (
  kunci text PRIMARY KEY,
  nilai text NOT NULL
);

-- Pengunjung unik per hari (dipakai kartu "Pengunjung website").
CREATE TABLE IF NOT EXISTS kunjungan (
  pengunjung text NOT NULL,
  hari       date NOT NULL,
  PRIMARY KEY (pengunjung, hari)
);
CREATE INDEX IF NOT EXISTS kunjungan_hari_idx ON kunjungan (hari);

-- ── Daftar harga sampah nasabah, PER BULAN (dikelola pemilik) ────────────
-- Tiap bulan punya daftar sendiri: kolom periode = tanggal 1 bulan tersebut (mis. 2026-11-01).
-- harga NULL = tidak laku. Satu baris = satu varian (mis. Karton · "Kertas berpori sudah tersusun rapi dan diikat").
CREATE TABLE IF NOT EXISTS harga_sampah (
  id          bigserial PRIMARY KEY,
  periode     date,                               -- awal bulan; NOT NULL dipasang di bawah setelah data lama diisi
  kategori    text NOT NULL,                      -- Kertas, Logam, Logam Mulia, Kaca, Plastik, ...
  no          text,                               -- nomor jenis di daftar (kosong untuk varian lanjutan)
  jenis       text NOT NULL,
  deskripsi   text,
  satuan      text NOT NULL DEFAULT 'Kg' CHECK (satuan IN ('Kg', 'Buah', 'Unit')),
  harga       integer CHECK (harga >= 0),
  keterangan  text,
  urutan      integer NOT NULL DEFAULT 0,
  dibuat_pada timestamptz NOT NULL DEFAULT now()
);

-- Database lama (sebelum harga per bulan): tambahkan kolom periode.
ALTER TABLE harga_sampah ADD COLUMN IF NOT EXISTS periode date;

-- Satu baris per bulan yang punya daftar harga; catatan di bawah tabel (satu catatan per baris teks).
CREATE TABLE IF NOT EXISTS harga_periode (
  periode     date PRIMARY KEY CHECK (extract(day FROM periode) = 1),   -- selalu tanggal 1
  catatan     text NOT NULL DEFAULT '',
  dibuat_pada timestamptz NOT NULL DEFAULT now()
);

-- Pindahkan data lama: baris tanpa periode dimasukkan ke bulan yang tertulis di pengaturan 'harga_periode'
-- (mis. "November 2026"); bila tidak terbaca, dipakai bulan berjalan. Catatan lama ikut dipindahkan.
-- Hanya berjalan sekali: setelah semua baris punya periode, blok ini tidak melakukan apa-apa.
DO $$
DECLARE
  label text;
  bln   date;
BEGIN
  IF EXISTS (SELECT 1 FROM harga_sampah WHERE periode IS NULL) THEN
    SELECT nilai INTO label FROM pengaturan WHERE kunci = 'harga_periode';
    BEGIN
      bln := make_date(
        split_part(btrim(label), ' ', 2)::int,
        array_position(ARRAY['januari','februari','maret','april','mei','juni','juli','agustus','september','oktober','november','desember'],
                       lower(split_part(btrim(label), ' ', 1))),
        1);
    EXCEPTION WHEN OTHERS THEN
      bln := NULL;
    END;
    IF bln IS NULL THEN bln := date_trunc('month', now() AT TIME ZONE 'Asia/Jakarta')::date; END IF;

    UPDATE harga_sampah SET periode = bln WHERE periode IS NULL;
    INSERT INTO harga_periode (periode, catatan)
      VALUES (bln, COALESCE((SELECT nilai FROM pengaturan WHERE kunci = 'harga_catatan'), ''))
      ON CONFLICT (periode) DO NOTHING;
  END IF;
  DELETE FROM pengaturan WHERE kunci IN ('harga_periode', 'harga_catatan');
END $$;

ALTER TABLE harga_sampah ALTER COLUMN periode SET NOT NULL;
-- Jaga konsistensi: setiap periode di harga_sampah punya baris di harga_periode.
INSERT INTO harga_periode (periode) SELECT DISTINCT periode FROM harga_sampah ON CONFLICT (periode) DO NOTHING;
CREATE INDEX IF NOT EXISTS harga_sampah_periode_idx ON harga_sampah (periode, urutan, id);

-- Rincian harga per setoran (snapshot nama, satuan & harga saat diinput, agar histori tidak berubah
-- ketika daftar harga bulan berikutnya diperbarui).
CREATE TABLE IF NOT EXISTS setoran_harga (
  id           bigserial PRIMARY KEY,
  setoran_id   bigint NOT NULL REFERENCES setoran (id) ON DELETE CASCADE,
  harga_id     bigint REFERENCES harga_sampah (id) ON DELETE SET NULL,
  nama         text NOT NULL,
  satuan       text NOT NULL,
  jumlah       numeric(10, 2) NOT NULL CHECK (jumlah > 0),
  harga_satuan integer NOT NULL CHECK (harga_satuan >= 0)
);
CREATE INDEX IF NOT EXISTS setoran_harga_setoran_idx ON setoran_harga (setoran_id);
CREATE INDEX IF NOT EXISTS setoran_harga_harga_idx   ON setoran_harga (harga_id);

-- ── Penjualan barang: produk hasil daur ulang yang dijual bank sampah ──────
-- Pengunjung memesan lewat pesan WhatsApp; pemilik mengatur barang yang dijual & stoknya.
CREATE TABLE IF NOT EXISTS produk (
  id          bigserial PRIMARY KEY,
  nama        text NOT NULL,
  deskripsi   text,
  harga       integer NOT NULL CHECK (harga >= 0),
  stok        integer NOT NULL DEFAULT 0 CHECK (stok >= 0),
  satuan      text NOT NULL DEFAULT 'pcs',
  foto        text,
  aktif       boolean NOT NULL DEFAULT true,           -- false = disembunyikan dari halaman publik
  urutan      integer NOT NULL DEFAULT 0,
  dibuat_pada timestamptz NOT NULL DEFAULT now()
);

-- Snapshot kategori daftar harga (Kertas, Plastik, ...) pada rincian harga setoran: dipakai halaman Kerja Sama
-- untuk menghitung harga & total harga per jenis sampah. Baris lama diisi dari daftar harga bila masih tertaut.
ALTER TABLE setoran_harga ADD COLUMN IF NOT EXISTS kategori text;
UPDATE setoran_harga sh SET kategori = hs.kategori
  FROM harga_sampah hs WHERE sh.harga_id = hs.id AND sh.kategori IS NULL;

-- ── Mitra kerja sama ────────────────────────────────────────────────────
-- Mitra BUKAN peran baru: akunnya tetap peran 'pengguna' dengan hak yang sama persis. Tabel ini hanya menyimpan
-- data tambahan (nama tampil, bidang, deskripsi, foto) dan status persetujuan oleh pemilik.
-- menunggu = baru mendaftar, diterima = tampil di halaman Kerja Sama, ditolak = ditolak / status dicabut pemilik.
CREATE TABLE IF NOT EXISTS mitra (
  pengguna_id   bigint PRIMARY KEY REFERENCES pengguna (id) ON DELETE CASCADE,
  status        text NOT NULL DEFAULT 'menunggu' CHECK (status IN ('menunggu', 'diterima', 'ditolak')),
  nama_tampil   text NOT NULL,                    -- nama lembaga / usaha yang tampil di publik
  bidang        text,
  deskripsi     text,
  foto          text,
  diajukan_pada timestamptz NOT NULL DEFAULT now(),
  diproses_pada timestamptz,
  CHECK ((status = 'menunggu') = (diproses_pada IS NULL))
);
CREATE INDEX IF NOT EXISTS mitra_status_idx ON mitra (status, diajukan_pada DESC);

-- Tabel versi sebelumnya (pencatatan penjualan sampah ke pengepul) tidak dipakai lagi.
DROP TABLE IF EXISTS penjualan_item;
DROP TABLE IF EXISTS penjualan;

-- ── Berkas gambar (disimpan di PostgreSQL agar persisten di serverless/Vercel) ──
CREATE TABLE IF NOT EXISTS berkas_gambar (
  nama        text PRIMARY KEY,
  mime        text NOT NULL,
  data        bytea NOT NULL,
  dibuat_pada timestamptz NOT NULL DEFAULT now()
);

-- ── Program donasi (dikelola pemilik) ───────────────────────────────────
-- Berbeda dari tabel `kegiatan`. target NULL = program tanpa target (ditampilkan ∞). `terkumpul` dicatat manual oleh
-- pemilik (situs tidak memproses pembayaran). pilihan = tampil di bagian "Program Pilihan"; aktif = tampil di publik.
CREATE TABLE IF NOT EXISTS donasi_program (
  id          bigserial PRIMARY KEY,
  nama        text NOT NULL,
  deskripsi   text,
  foto        text,
  target      bigint CHECK (target > 0),
  terkumpul   bigint NOT NULL DEFAULT 0 CHECK (terkumpul >= 0),
  pilihan     boolean NOT NULL DEFAULT false,
  aktif       boolean NOT NULL DEFAULT true,
  dibuat_pada timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS donasi_program_dibuat_idx ON donasi_program (dibuat_pada DESC);

-- ── Mitra & pendukung: logo yang tampil di beranda (dikelola pemilik) ──────────────────────
-- Terpisah dari tabel `mitra` (permohonan kerja sama). foto = logo (opsional; tanpa logo, nama yang ditampilkan).
CREATE TABLE IF NOT EXISTS pendukung (
  id          bigserial PRIMARY KEY,
  nama        text NOT NULL,
  kategori    text NOT NULL CHECK (kategori IN ('pemerintah', 'perusahaan', 'lembaga', 'pendidikan', 'media')),
  foto        text,
  urutan      integer NOT NULL DEFAULT 0,
  aktif       boolean NOT NULL DEFAULT true,
  dibuat_pada timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pendukung_urut_idx ON pendukung (kategori, urutan, id);
