#!/usr/bin/env node
/**
 * FootballGIS 数据库迁移运行器
 *
 * 约定：
 *   - 迁移文件位于 workspace/backend/migrations/NNN_name.sql，按数字前缀顺序执行
 *   - 每个迁移在单独事务内执行，成功后写入 schema_migrations（版本、文件名、sha256、耗时、baseline 标记）
 *   - 已应用的迁移文件不允许修改（校验和不一致会报错），需要变更请新增迁移
 *   - 已有业务表但没有 schema_migrations 记录的历史库：先 `--baseline` 记录基线，再正常迁移
 *
 * 用法：
 *   node scripts/migrate.js            # 应用所有待执行迁移（幂等）
 *   node scripts/migrate.js --baseline # 把现有迁移文件记为已应用（不执行 SQL），用于历史库接入
 *   node scripts/migrate.js --status   # 查看每个迁移文件的应用状态
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Client } = require('pg');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const MIGRATIONS_DIR = path.resolve(__dirname, '../migrations');
const MIGRATION_FILE_PATTERN = /^(\d+)_.*\.sql$/;
const MIGRATIONS_TABLE = 'schema_migrations';

function sha256(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function listMigrationFiles(migrationsDir = MIGRATIONS_DIR) {
  const filenames = fs
    .readdirSync(migrationsDir)
    .filter((file) => MIGRATION_FILE_PATTERN.test(file))
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));

  const seenVersions = new Map();
  return filenames.map((filename) => {
    const version = filename.match(MIGRATION_FILE_PATTERN)[1];
    if (seenVersions.has(version)) {
      throw new Error(
        `Duplicate migration version ${version}: ${seenVersions.get(version)} and ${filename}`
      );
    }
    seenVersions.set(version, filename);

    const sql = fs.readFileSync(path.join(migrationsDir, filename), 'utf8');
    return { version, filename, sql, checksum: sha256(sql) };
  });
}

async function ensureMigrationsTable(client) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS ${MIGRATIONS_TABLE} (
      version      TEXT PRIMARY KEY,
      filename     TEXT NOT NULL,
      checksum     TEXT NOT NULL,
      applied_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      execution_ms INTEGER NOT NULL DEFAULT 0,
      baseline     BOOLEAN NOT NULL DEFAULT FALSE
    )
  `);
}

async function readApplied(client) {
  const result = await client.query(`
    SELECT version, filename, checksum, applied_at, execution_ms, baseline
    FROM ${MIGRATIONS_TABLE}
    ORDER BY version
  `);
  return result.rows;
}

async function hasExistingTables(client) {
  const result = await client.query(`
    SELECT EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_type = 'BASE TABLE'
        AND table_name <> '${MIGRATIONS_TABLE}'
    ) AS has_tables
  `);
  return result.rows[0].has_tables === true;
}

function assertChecksumsMatch(files, appliedRows) {
  const appliedByVersion = new Map(appliedRows.map((row) => [row.version, row]));
  for (const file of files) {
    const applied = appliedByVersion.get(file.version);
    if (applied && applied.checksum !== file.checksum) {
      throw new Error(
        `Migration ${file.filename} checksum mismatch: applied ${applied.checksum}, current ${file.checksum}. ` +
          '已应用的迁移文件不允许修改，请新增迁移文件。'
      );
    }
  }
}

/**
 * 应用待执行迁移。
 * @param {{ databaseUrl?: string, migrationsDir?: string, baseline?: boolean, logger?: { log: Function } }} options
 */
async function runMigrations({
  databaseUrl = process.env.DATABASE_URL,
  migrationsDir = MIGRATIONS_DIR,
  baseline = false,
  logger = console,
} = {}) {
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required (set it in workspace/backend/.env or pass databaseUrl)');
  }

  const files = listMigrationFiles(migrationsDir);
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();

  try {
    await ensureMigrationsTable(client);
    const appliedRows = await readApplied(client);
    const appliedByVersion = new Map(appliedRows.map((row) => [row.version, row]));
    assertChecksumsMatch(files, appliedRows);

    if (baseline) {
      const baselined = [];
      for (const file of files) {
        if (appliedByVersion.has(file.version)) continue;
        await client.query(
          `INSERT INTO ${MIGRATIONS_TABLE} (version, filename, checksum, execution_ms, baseline)
           VALUES ($1, $2, $3, 0, TRUE)
           ON CONFLICT (version) DO NOTHING`,
          [file.version, file.filename, file.checksum]
        );
        baselined.push(file.version);
      }
      logger.log(
        `[migrate] baseline recorded: ${baselined.length}, already tracked: ${appliedRows.length}`
      );
      return { applied: [], baselined, skipped: appliedRows.length };
    }

    const pending = files.filter((file) => !appliedByVersion.has(file.version));
    if (pending.length === 0) {
      logger.log(`[migrate] up to date (${files.length} migrations applied)`);
      return { applied: [], baselined: [], skipped: appliedRows.length };
    }

    if (appliedRows.length === 0 && (await hasExistingTables(client))) {
      throw new Error(
        'Detected existing tables without schema_migrations history. ' +
          '确认库结构与 migrations 一致后，先执行 `npm run migrate:baseline` 记录基线，再执行 `npm run migrate`。'
      );
    }

    const applied = [];
    for (const file of pending) {
      const startedAt = Date.now();
      await client.query('BEGIN');
      try {
        await client.query(file.sql);
        const executionMs = Date.now() - startedAt;
        await client.query(
          `INSERT INTO ${MIGRATIONS_TABLE} (version, filename, checksum, execution_ms, baseline)
           VALUES ($1, $2, $3, $4, FALSE)`,
          [file.version, file.filename, file.checksum, executionMs]
        );
        await client.query('COMMIT');
        applied.push(file.version);
        logger.log(`[migrate] applied ${file.filename} (${executionMs} ms)`);
      } catch (error) {
        await client.query('ROLLBACK');
        throw new Error(`Migration ${file.filename} failed: ${error.message}`);
      }
    }

    return { applied, baselined: [], skipped: appliedRows.length };
  } finally {
    await client.end();
  }
}

/**
 * 查看迁移状态（不修改数据库）。
 */
async function getMigrationStatus({
  databaseUrl = process.env.DATABASE_URL,
  migrationsDir = MIGRATIONS_DIR,
} = {}) {
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required (set it in workspace/backend/.env or pass databaseUrl)');
  }

  const files = listMigrationFiles(migrationsDir);
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();

  try {
    const tableResult = await client.query(`SELECT to_regclass('public.${MIGRATIONS_TABLE}') AS reg`);
    const hasTable = tableResult.rows[0].reg !== null;
    const appliedRows = hasTable ? await readApplied(client) : [];
    const appliedByVersion = new Map(appliedRows.map((row) => [row.version, row]));

    return files.map((file) => {
      const applied = appliedByVersion.get(file.version);
      return {
        version: file.version,
        filename: file.filename,
        applied: Boolean(applied),
        checksumMatches: applied ? applied.checksum === file.checksum : null,
        appliedAt: applied ? applied.applied_at : null,
        baseline: applied ? applied.baseline : false,
      };
    });
  } finally {
    await client.end();
  }
}

function parseArgs(argv) {
  const options = { status: false, baseline: false, migrationsDir: MIGRATIONS_DIR, databaseUrl: undefined };
  for (const arg of argv) {
    if (arg === '--status') options.status = true;
    else if (arg === '--baseline') options.baseline = true;
    else if (arg.startsWith('--dir=')) options.migrationsDir = path.resolve(arg.slice('--dir='.length));
    else if (arg.startsWith('--database-url=')) options.databaseUrl = arg.slice('--database-url='.length);
    else if (arg === '--help' || arg === '-h') options.help = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return options;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));

  if (options.help) {
    console.log('Usage: node scripts/migrate.js [--status] [--baseline] [--dir=path] [--database-url=url]');
    return;
  }

  if (options.status) {
    const status = await getMigrationStatus(options);
    console.log('[migrate] status:');
    for (const item of status) {
      const state = !item.applied
        ? 'pending'
        : item.checksumMatches === false
          ? 'APPLIED (CHECKSUM MISMATCH)'
          : `applied${item.baseline ? ' (baseline)' : ''} @ ${item.appliedAt instanceof Date ? item.appliedAt.toISOString() : item.appliedAt}`;
      console.log(`  ${item.filename.padEnd(36)} ${state}`);
    }
    return;
  }

  await runMigrations({
    databaseUrl: options.databaseUrl,
    migrationsDir: options.migrationsDir,
    baseline: options.baseline,
  });
}

module.exports = {
  MIGRATIONS_DIR,
  MIGRATION_FILE_PATTERN,
  listMigrationFiles,
  runMigrations,
  getMigrationStatus,
};

if (require.main === module) {
  main().catch((error) => {
    console.error(`[migrate] ${error.message}`);
    process.exitCode = 1;
  });
}
