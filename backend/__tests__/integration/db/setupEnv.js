/**
 * 真实 PostGIS 集成测试环境变量：
 * 强制把 DATABASE_URL 指向独立测试库（默认 football_gis_test），并关闭 mock 模式。
 */
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const TEST_DB_NAME = process.env.TEST_DB_NAME || 'football_gis_test';

function resolveTestDatabaseUrl() {
  if (process.env.TEST_DATABASE_URL) return process.env.TEST_DATABASE_URL;
  const raw = process.env.DATABASE_URL || 'postgresql://localhost:5432/football_gis';
  const url = new URL(raw);
  url.pathname = `/${TEST_DB_NAME}`;
  return url.toString();
}

process.env.DATABASE_URL = resolveTestDatabaseUrl();
process.env.USE_MOCK = 'false';
process.env.CORS_ORIGIN = '*';
