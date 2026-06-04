const { Pool } = require('pg');
const path = require('path');
const fs = require('fs');

require('dotenv').config({ path: path.join(__dirname, '.env') });

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

async function exportDB() {
  const client = await pool.connect();
  try {
    const tables = await client.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' ORDER BY table_name"
    );
    console.log('Tables found:', tables.rows.map(r => r.table_name).join(', '));

    const dump = {};

    for (const { table_name } of tables.rows) {
      const result = await client.query(`SELECT * FROM "${table_name}"`);
      dump[table_name] = result.rows;
      console.log(`  ${table_name}: ${result.rows.length} rows`);
    }

    const exportPath = path.join(__dirname, 'data_export.json');
    fs.writeFileSync(exportPath, JSON.stringify(dump));
    console.log(`\nExported to: ${exportPath}`);
    console.log(`Size: ${(fs.statSync(exportPath).size / 1024 / 1024).toFixed(1)} MB`);
  } finally {
    client.release();
    await pool.end();
  }
}

exportDB().catch(err => { console.error(err); process.exit(1); });
