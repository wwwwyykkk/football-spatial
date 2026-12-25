/**
 * 真实 PostGIS 集成测试 globalTeardown：删除独立测试库，避免留下脏数据。
 */
const path = require('path');
const dotenv = require('dotenv');
const { Client } = require('pg');

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const TEST_DB_NAME = process.env.TEST_DB_NAME || 'football_gis_test';

function resolveAdminUrl() {
  const url = new URL(process.env.TEST_DATABASE_URL || process.env.DATABASE_URL || 'postgresql://localhost:5432/football_gis');
  url.pathname = '/postgres';
  return url.toString();
}

module.exports = async function globalTeardown() {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(TEST_DB_NAME)) return;
  const admin = new Client({ connectionString: resolveAdminUrl() });
  await admin.connect();
  try {
    await admin.query(`DROP DATABASE IF EXISTS "${TEST_DB_NAME}" WITH (FORCE)`);
  } finally {
    await admin.end();
  }
};
