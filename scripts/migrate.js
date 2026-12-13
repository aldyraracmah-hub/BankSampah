const fs = require('fs');
const path = require('path');
const { pool } = require('../server/db');

(async () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8');
  await pool.query(sql);
  console.log('Skema database siap.');
})().catch((e) => { console.error('Migrasi gagal:', e.message); process.exitCode = 1; })
  .finally(() => pool.end());
