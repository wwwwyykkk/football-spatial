const { Pool } = require('pg');
const path = require('path');
const fs = require('fs');

const dumpPath = path.join(__dirname, 'data_export.json');
const dataset = JSON.parse(fs.readFileSync(dumpPath, 'utf-8'));

const DB_URL = process.env.DATABASE_URL || 'postgresql://football:football_pwd@localhost:5432/football_gis';
const pool = new Pool({ connectionString: DB_URL, max: 10 });

const TABLE_ORDER = [
  'teams', 'players', 'matches', 'events',
  'player_positions', 'spatial_results', 'spatial_analysis_results', 'team_style_dna'
];

function buildInsertSQL(tableName, row) {
  const keys = Object.keys(row).filter(k => row[k] !== null && row[k] !== undefined);
  const vals = keys.map(k => row[k]);
  const placeholders = keys.map((_, i) => `$${i + 1}`);
  return {
    sql: `INSERT INTO "${tableName}" ("${keys.join('", "')}") VALUES (${placeholders.join(', ')}) ON CONFLICT DO NOTHING`,
    vals
  };
}

async function importTable(client, tableName, rows, batchSize = 500) {
  console.log(`  Importing ${rows.length} rows into ${tableName}...`);
  let imported = 0;

  for (let i = 0; i < rows.length; i += batchSize) {
    const batch = rows.slice(i, i + batchSize);
    for (const row of batch) {
      try {
        const { sql, vals } = buildInsertSQL(tableName, row);
        await client.query(sql, vals);
        imported++;
      } catch (e) {
        // skip rows that fail (missing columns, constraint violations, etc.)
      }
    }
    const pct = Math.round((i + batch.length) / rows.length * 100);
    process.stdout.write(`\r    ${tableName}: ${imported}/${rows.length} (${pct}%)`);
  }
  console.log('');
  return imported;
}

async function main() {
  const client = await pool.connect();
  try {
    console.log(`Connected to: ${DB_URL.split('@')[1] || 'localhost'}\n`);

    const total = Object.values(dataset).reduce((s, r) => s + r.length, 0);
    console.log(`Total rows to import: ${total}\n`);

    for (const tableName of TABLE_ORDER) {
      const rows = dataset[tableName];
      if (!rows || rows.length === 0) {
        console.log(`  ${tableName}: skip (no data)`);
        continue;
      }
      // Skip PostGIS spatial_ref_sys
      if (tableName === 'spatial_ref_sys') {
        console.log(`  ${tableName}: skip (system table)`);
        continue;
      }
      await importTable(client, tableName, rows);
    }
    console.log('\nImport complete!');
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch(err => { console.error('Import failed:', err.message); process.exit(1); });
