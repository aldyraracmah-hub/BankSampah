const config = require('./config');

class GalatHttp extends Error {
  constructor(status, pesan) { super(pesan); this.status = status; }
}

/** Bungkus handler async agar galatnya diteruskan ke error handler Express. */
const bungkus = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const JENIS_SAMPAH = ['plastik', 'kertas', 'logam', 'kaca', 'organik'];
const JAM_SETOR = ['08:00', '09:00', '10:00', '11:00', '13:00', '14:00', '15:00', '16:00'];

/** Teks bebas: dipangkas, dibatasi panjangnya, '' -> null. */
function teks(nilai, { maks = 200, wajib = false, label = 'Kolom' } = {}) {
  const s = typeof nilai === 'string' ? nilai.trim() : '';
  if (!s) {
    if (wajib) throw new GalatHttp(400, `${label} wajib diisi.`);
    return null;
  }
  if (s.length > maks) throw new GalatHttp(400, `${label} terlalu panjang (maks. ${maks} karakter).`);
  return s;
}

function emailValid(s) {
  return s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
}

/** 08123456789 / +62 812-3456-789 / 628123456789 -> 628123456789 */
function normalisasiWa(masukan) {
  let d = String(masukan ?? '').replace(/[^\d]/g, '');
  if (d.startsWith('0')) d = '62' + d.slice(1);
  else if (d.startsWith('8')) d = '62' + d;
  return /^628\d{7,11}$/.test(d) ? d : null;
}
const tampilWa = (wa) => (wa && wa.startsWith('62') ? '0' + wa.slice(2) : wa);

function tanggalValid(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** Larik teks dari JSON, string multi-baris, atau larik. */
function daftarTeks(nilai, { maks = 30, panjang = 1000 } = {}) {
  let arr = nilai;
  if (typeof arr === 'string') {
    try { arr = JSON.parse(arr); } catch { arr = arr.split('\n'); }
  }
  if (!Array.isArray(arr)) return [];
  const bersih = arr.map((x) => (typeof x === 'string' ? x.trim() : '')).filter(Boolean);
  if (bersih.length > maks || bersih.some((x) => x.length > panjang)) {
    throw new GalatHttp(400, 'Daftar terlalu panjang.');
  }
  return bersih;
}

function idParam(nilai) {
  if (!/^\d{1,15}$/.test(String(nilai))) throw new GalatHttp(404, 'Data tidak ditemukan.');
  return Number(nilai);
}

const KONDISI = ['terpilah', 'tercampur'];

const normArea = (s) => ` ${String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;
/** Apakah teks alamat berada di area penjemputan (cocok per kata: "pasar 1" tidak cocok dengan "pasar 10"). */
function dalamAreaJemput(...bagian) {
  const t = normArea(bagian.filter(Boolean).join(' '));
  return config.jemput.kataKunci.some((k) => t.includes(normArea(k)));
}

/**
 * items: { plastik: { berat, isi, kondisi, keterangan }, ... } -> larik tervalidasi.
 * ketat=true (pengguna mengajukan): isi & kondisi wajib. ketat=false (pemilik mengedit histori lama): opsional.
 */
function bacaItem(items, { ketat }) {
  if (!items || typeof items !== 'object' || Array.isArray(items)) {
    throw new GalatHttp(400, 'Pilih minimal satu jenis sampah dan isi perkiraan beratnya.');
  }
  const hasil = [];
  for (const [jenis, v] of Object.entries(items)) {
    if (!JENIS_SAMPAH.includes(jenis) || !v || typeof v !== 'object') throw new GalatHttp(400, 'Data jenis sampah tidak valid.');
    const nama = jenis[0].toUpperCase() + jenis.slice(1);
    const berat = Math.round(Number(v.berat) * 100) / 100;
    if (!Number.isFinite(berat) || berat < 0.01 || berat > 10000) {
      throw new GalatHttp(400, `Berat ${nama} harus berupa angka antara 0,01 dan 10.000 kg.`);
    }
    const isi = teks(v.isi, { maks: 100, wajib: ketat, label: `Isi sampah ${nama}` });
    const kondisi = v.kondisi ? String(v.kondisi) : null;
    if (kondisi ? !KONDISI.includes(kondisi) : ketat) throw new GalatHttp(400, `Pilih terpilah atau tercampur untuk ${nama}.`);
    const keterangan = teks(v.keterangan, { maks: 200, label: `Keterangan ${nama}` });
    hasil.push({ jenis, berat, isi, kondisi, keterangan });
  }
  if (!hasil.length) throw new GalatHttp(400, 'Pilih minimal satu jenis sampah dan isi perkiraan beratnya.');
  return hasil;
}

/** Uang (Rupiah) bulat >= 0; kosong -> null. */
function rupiah(nilai) {
  if (nilai === '' || nilai == null) return null;
  const n = Number(nilai);
  if (!Number.isInteger(n) || n < 0 || n > 9_999_999_999) throw new GalatHttp(400, 'Nilai uang harus berupa bilangan bulat Rupiah (0 atau lebih).');
  return n;
}

/** Baris rincian harga: [{ harga_id, jumlah, harga_satuan? }] (harga_satuan kosong -> pakai harga terkini). */
function bacaBarisHarga(arr) {
  if (!Array.isArray(arr) || arr.length > 60) throw new GalatHttp(400, 'Rincian harga tidak valid.');
  return arr.map((b) => {
    const jumlah = Math.round(Number(b?.jumlah) * 100) / 100;
    if (!Number.isFinite(jumlah) || jumlah < 0.01 || jumlah > 100000) throw new GalatHttp(400, 'Jumlah pada rincian harga tidak valid.');
    const hs = b.harga_satuan === '' || b.harga_satuan == null ? null : Number(b.harga_satuan);
    if (hs !== null && (!Number.isInteger(hs) || hs < 0 || hs > 100_000_000)) throw new GalatHttp(400, 'Harga satuan tidak valid.');
    if (b.harga_id == null || b.harga_id === '') {
      // barang di luar daftar harga: nama, satuan, dan harga satuan wajib diisi manual
      const nama = teks(b.nama, { maks: 150, wajib: true, label: 'Nama barang' });
      const satuan = b.satuan || 'Kg';
      if (!['Kg', 'Buah', 'Unit'].includes(satuan)) throw new GalatHttp(400, 'Satuan harus Kg, Buah, atau Unit.');
      if (hs === null) throw new GalatHttp(400, `Isi harga satuan untuk "${nama}".`);
      return { harga_id: null, nama, satuan, jumlah, harga_satuan: hs };
    }
    const harga_id = Number(b.harga_id);
    if (!Number.isInteger(harga_id) || harga_id <= 0) throw new GalatHttp(400, 'Pilih barang pada rincian harga.');
    return { harga_id, jumlah, harga_satuan: hs };
  });
}

/** Nama tampil barang dari daftar harga: "Karton – Kertas berpori ...". */
const namaBarang = (h) => (h.deskripsi && h.deskripsi !== h.jenis && !/^cukup jelas$/i.test(h.deskripsi.trim()) ? `${h.jenis} – ${h.deskripsi}` : h.jenis);

module.exports = {
  namaBarang, bacaBarisHarga, KONDISI, dalamAreaJemput, bacaItem, rupiah,
  GalatHttp, bungkus, JENIS_SAMPAH, JAM_SETOR,
  teks, emailValid, normalisasiWa, tampilWa, tanggalValid, daftarTeks, idParam,
};
