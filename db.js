const { Pool, types } = require('pg');
const config = require('./config');

// numeric -> angka JS, bigint -> angka JS, date -> string 'YYYY-MM-DD' (tanpa pergeseran zona waktu)
types.setTypeParser(1700, (v) => parseFloat(v));
types.setTypeParser(20, (v) => parseInt(v, 10));
types.setTypeParser(1082, (v) => v);

const pool = new Pool({ connectionString: config.databaseUrl, max: 10 });
pool.on('error', (e) => console.error('Galat koneksi PostgreSQL:', e.message));

/** Jalankan fn(client) di dalam satu transaksi. */
async function transaksi(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const hasil = await fn(client);
    await client.query('COMMIT');
    return hasil;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

module.exports = { pool, query: (t, p) => pool.query(t, p), transaksi };
