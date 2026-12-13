# Bank Sampah Induk New Normal

Situs statis (HTML/CSS asli) + backend Node.js/Express + PostgreSQL.

## Menjalankan
```bash
npm install
createdb banksampah                 # atau sesuaikan DATABASE_URL
cp .env.example .env                # isi DATABASE_URL, OWNER_WA / OWNER_EMAIL / OWNER_PASSWORD
npm run migrate                     # membuat tabel (aman diulang)
npm run seed                        # akun pemilik + Tips Pengolahan + Daftar Harga Sampah (PDF Nov 2026, bulan pertama)
npm run seed -- --demo              # opsional: data contoh (pengguna demo, setoran, kegiatan, capaian)
npm start                           # http://localhost:3000
```
Di produksi set `NODE_ENV=production` (cookie `Secure`, wajib HTTPS) dan `TRUST_PROXY=1` bila di belakang nginx.

## Struktur
- `*.html`, `css/` — halaman asli (hanya diberi atribut `data-*`, `name`, dan tag `<script>`)
- `js/app.js` — mengisi placeholder `[...]` dengan data API, menangani formulir
- `server/` — Express: `routes/{publik,akun,pengguna,pemilik}.js`, `auth.js`, `upload.js`
- `db/schema.sql` — skema PostgreSQL · `scripts/` — migrate & seed

## Aturan penting
- **Satu akun pemilik**: dibuat hanya oleh `npm run seed`; indeks unik parsial di PostgreSQL menjamin tidak bisa ada dua. Formulir daftar selalu membuat peran `pengguna` (kolom `peran` dari klien diabaikan).
- **Status setoran**: `menunggu` → (Terima) `selesai` / (Batal) `dibatalkan`. Hanya `selesai` dihitung sebagai sampah terkumpul (berdasarkan tanggal diproses, zona Asia/Jakarta).
- Satu pengguna hanya boleh punya **satu setoran berstatus menunggu** (indeks unik parsial; hapus `setoran_satu_menunggu` bila ingin dilonggarkan).
- Foto sampah bersifat **privat** (`uploads/privat`), hanya bisa dilihat pemiliknya dan pemilik bank sampah lewat `/api/setoran/:id/foto`.
- "Pengunjung website" = pengunjung unik (cookie acak) bulan ini; kunjungan pemilik tidak dihitung.

## Fitur setoran
- **Rincian per jenis**: tiap jenis sampah yang dicentang wajib diisi *apa isinya* (mis. botol aqua), *terpilah/tercampur*, dan keterangan opsional (mis. masih ada tutup botol).
- **Area penjemputan**: opsi "Dijemput" hanya aktif bila alamat memuat kata kunci area (default **Pasar 1**, cocok per kata sehingga "Pasar 10" tidak lolos). Dicek di browser dan di server. Atur lewat `PICKUP_AREA_LABEL`, `PICKUP_AREA_KEYWORDS`.
- **Potongan penjemputan**: saat "Dijemput" dipilih tampil pemberitahuan potongan (default **5%** sesuai daftar harga November 2026, `PICKUP_FEE_PERCENT`). Persentase dicatat di setoran saat diajukan, jadi perubahan setelahnya tidak mengubah histori.
- **Uang nasabah**: pemilik mengisi *nilai uang (Rp)* di halaman detail setoran; uang diterima nasabah = nilai × (100 − potongan) / 100 dan tampil di beranda nasabah.
- **Edit histori (pemilik)**: halaman detail setoran bisa mengubah berat, rincian, nilai uang, dan status untuk setoran apa pun; daftar "Riwayat setoran pengguna ini" di bawahnya memuat setoran lama. `PUT /api/pemilik/setoran/:id`.
- **Tombol WhatsApp**: tombol melayang "Hubungi Pemilik via WhatsApp" di semua halaman (kecuali untuk pemilik) membuka `wa.me` dengan pesan awal tentang bank sampah. Nomor dari kontak footer (`PUT /api/pemilik/situs`), atau nomor akun pemilik bila belum diisi.

## Harga sampah, histori nasabah, penjualan barang
- **Harga Sampah** (`harga-sampah.html`, publik, ada di menu): daftar harga **per bulan**. Pengunjung memilih bulan di kolom *Periode* (mis. November 2026, Desember 2026, …); tanpa pilihan, yang tampil adalah bulan berjalan (atau bulan terbaru yang sudah ada). Alamat bisa dibagikan dengan `harga-sampah.html?periode=2026-12`. Data awal: 77 baris dari PDF *Daftar Harga Sampah Nasabah November 2026* (kategori Kertas, Logam, Logam Mulia, Kaca, Plastik, + "Barang Lain (per unit)" dari catatan 4–7 & 9 PDF). Ada pencarian. Baris harga kosong = tidak laku. Catatan potongan penjemputan ditampilkan otomatis dari `PICKUP_FEE_PERCENT` (**5%** sesuai catatan 3 PDF).
  Saat login sebagai pemilik, kolom harga menjadi isian yang bisa diubah, lalu tombol **Simpan harga** (`PUT /api/pemilik/harga`) menyimpan untuk bulan yang sedang dibuka. **Buat bulan baru** menyalin seluruh daftar (harga + catatan) dari bulan yang sedang dibuka sebagai titik awal (`POST /api/pemilik/harga-periode`, body `{ periode: "2026-12", salin_dari: "2026-11" }`); **Hapus bulan ini** menghapus satu bulan (`DELETE /api/pemilik/harga-periode/2026-12`; histori setoran tidak terpengaruh).
  Database: `harga_sampah.periode` (tanggal 1 tiap bulan) + tabel `harga_periode` (daftar bulan + catatan). Menambah baris / mengubah catatan satu bulan: `POST /api/pemilik/harga` (`periode` wajib), `PUT/DELETE /api/pemilik/harga/:id`, `PUT /api/pemilik/harga-catatan` (`{ periode, catatan: [...] }`). Publik: `GET /api/harga?periode=YYYY-MM`.
- **Rincian harga di detail setoran**: pemilik memilih barang dari daftar harga bulan tanggal setoran tersebut (bila bulan itu punya daftar; jika tidak, bulan berjalan/terbaru) + jumlah; harga terisi otomatis (bisa diubah) dan totalnya mengisi *nilai uang*. Nama, satuan, dan harga disimpan sebagai snapshot, jadi histori tidak berubah saat harga bulan depan diperbarui. Barang di luar daftar bisa diketik manual ("Lain-lain").
- **Histori Nasabah** (`nasabah.html`, pemilik): daftar semua nasabah (cari nama / nomor WhatsApp) dengan jumlah setoran, total berat & uang diterima; klik nama untuk profil dan seluruh riwayat setoran (tiap tanggal membuka detail setoran untuk diedit).
- **Penjualan Barang** (`penjualan.html`, publik, ada di menu): katalog barang hasil daur ulang yang dijual bank sampah. Pengunjung memilih jumlah (dibatasi stok), mengisi nama/alamat (opsional), lalu tombol **Pesan via WhatsApp** membuka chat ke nomor admin dengan pesan pesanan yang sudah tertulis (daftar barang, total, nama, alamat). Barang berstok 0 tampil "Stok habis"; barang yang disembunyikan tidak tampil.
  Pemilik mengatur barang, harga, foto, stok, dan tampil/sembunyi di `kelola-produk.html` (tombol + / − mengubah stok secara atomik dan tidak bisa di bawah 0). **Stok tidak berkurang otomatis** karena pesanan lewat WhatsApp: kurangi manual setelah pesanan dikonfirmasi.

## Halaman admin (pemilik)
Dari beranda pemilik: `kelola-kegiatan.html`, `kelola-capaian.html` (foto utama + beberapa foto dokumentasi), `kelola-tips.html`, `kelola-produk.html`, `edit-tentang.html` (isi Tentang Kami + kontak footer/WhatsApp), `harga-sampah.html` (edit harga langsung), `nasabah.html`. Semuanya dijaga di server: tanpa login pemilik diarahkan ke halaman masuk.

## Header
Teks header tidak pernah terpecah ke baris baru (`white-space: nowrap`). Di bawah 1340px menu berubah menjadi tombol **Menu** (hamburger); di bawah 400px tombolnya berupa ikon.

Database yang sudah berjalan: `npm run migrate && npm run seed` (seed hanya memuat daftar harga bila tabelnya masih kosong). Migrasi harga per bulan memindahkan daftar harga lama ke bulan yang tertulis di pengaturan `harga_periode` (mis. "November 2026"; bila tidak terbaca, bulan berjalan) dan memindahkan catatannya ke tabel `harga_periode`. Migrasi ini juga **menghapus** tabel `penjualan`/`penjualan_item` dari versi sebelumnya (pencatatan penjualan ke pengepul) yang sudah tidak dipakai.

## API pengelolaan konten (khusus pemilik, belum ada antarmuka di desain)
`POST/PUT/DELETE /api/pemilik/{kegiatan|capaian|tips}[/:id]` (multipart: `foto`, capaian juga `dokumentasi[]`),
`PUT /api/pemilik/tentang`, `PUT /api/pemilik/situs` (`wa`, `email`, `alamat`, `instagram` → footer).
Daftar pustaka tips: gunakan `*teks*` untuk huruf miring.

## Kerja Sama (mitra)
- `kerja-sama.html` (publik, menu): kartu mitra yang sudah diterima; teks kecil = tanggal terakhir menyetor + persentase berat mitra dari seluruh sampah (setoran `selesai`). `detail-kerja-sama.html?id=` memuat deskripsi, pie chart jenis sampah (SVG, tanpa library), dan tabel persentase, berat, harga/kg, total harga.
- Harga per jenis diambil dari `setoran_harga` (rincian harga yang diisi pemilik di detail setoran) lewat kolom `kategori` (snapshot). Setoran tanpa rincian harga tampil "–".
- **Mitra bukan peran baru**: akun tetap `pengguna`; tabel `mitra` hanya menyimpan data tambahan (nama tampil, bidang, deskripsi, foto) dan status `menunggu` / `diterima` / `ditolak`. Pengguna yang masuk mendaftar lewat formulir di halaman Kerja Sama; pemilik memutuskan di `kelola-mitra.html` (Terima / Tolak / Cabut). Yang ditolak atau dicabut boleh mendaftar ulang.
- API: `GET /api/mitra`, `GET /api/mitra/:id`, `GET /api/mitra/saya`, `POST /api/mitra/daftar` (multipart, pengguna), `GET /api/pemilik/mitra`, `POST /api/pemilik/mitra/:id/(terima|tolak|cabut)`. Kontak mitra tidak pernah ada di API publik.
- Setelah memperbarui kode jalankan `npm run migrate` (membuat tabel `mitra`, menambah kolom `kategori`, mengisi baris lama).
