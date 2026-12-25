/**
 * 真实 PostGIS 集成测试 globalSetup：
 * 1. 重建独立测试库（默认 football_gis_test）
 * 2. 按文件名顺序执行 backend/migrations/*.sql（顺带验证迁移可在全新库上跑通）
 * 3. 写入最小种子数据（两队、两场比赛、4 名球员、事件、360 位置帧）
 */
const path = require('path');
const dotenv = require('dotenv');
const { Client } = require('pg');
const { runMigrations } = require('../../../scripts/migrate');

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const TEST_DB_NAME = process.env.TEST_DB_NAME || 'football_gis_test';

function resolveTestDatabaseUrl() {
  if (process.env.TEST_DATABASE_URL) return process.env.TEST_DATABASE_URL;
  const raw = process.env.DATABASE_URL || 'postgresql://localhost:5432/football_gis';
  const url = new URL(raw);
  url.pathname = `/${TEST_DB_NAME}`;
  return url.toString();
}

function resolveAdminUrl() {
  const url = new URL(process.env.TEST_DATABASE_URL || process.env.DATABASE_URL || 'postgresql://localhost:5432/football_gis');
  url.pathname = '/postgres';
  return url.toString();
}

async function insertEvent(client, event) {
  const hours = Math.floor(event.minute / 60);
  const minutes = event.minute % 60;
  const timestamp = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(event.second || 0).padStart(2, '0')}.000`;
  await client.query(
    `INSERT INTO events (
       event_id, match_id, event_index, period, timestamp, minute, second, event_type,
       player_id, team_id, start_geom, end_geom, event_params, has_360_frame
     ) VALUES (
       $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
       CASE WHEN $11::int IS NULL THEN NULL ELSE ST_SetSRID(ST_MakePoint($11::int, $12::int), 0) END,
       CASE WHEN $13::int IS NULL THEN NULL ELSE ST_SetSRID(ST_MakePoint($13::int, $14::int), 0) END,
       $15::jsonb, $16
     )`,
    [
      event.id,
      event.matchId,
      event.index,
      event.period || 1,
      timestamp,
      event.minute,
      event.second || 0,
      event.type,
      event.playerId,
      event.teamId,
      event.start ? event.start[0] : null,
      event.start ? event.start[1] : null,
      event.end ? event.end[0] : null,
      event.end ? event.end[1] : null,
      JSON.stringify(event.params || {}),
      event.has360 === true,
    ]
  );
}

async function insertPosition(client, matchId, eventUuid, playerId, teamType, x, y) {
  // 故意不写 frame_idx，验证迁移 010 的默认值 0
  await client.query(
    `INSERT INTO player_positions (match_id, event_uuid, player_id, team_type, is_actor, is_keeper, geom)
     VALUES ($1, $2, $3, $4, FALSE, FALSE, ST_SetSRID(ST_MakePoint($5, $6), 0))`,
    [matchId, eventUuid, playerId, teamType, x, y]
  );
}

async function seed(client) {
  await client.query(
    `INSERT INTO teams (team_id, team_name, country) VALUES
       (1, 'Home FC', 'CN'),
       (2, 'Away FC', 'CN')`
  );
  await client.query(
    `INSERT INTO players (player_id, player_name, team_id) VALUES
       (101, 'Home One', 1),
       (102, 'Home Two', 1),
       (201, 'Away One', 2),
       (202, 'Away Two', 2)`
  );
  await client.query(
    `INSERT INTO matches (
       match_id, competition_id, competition_name, season_id, season_name,
       match_date, home_team_id, away_team_id, home_score, away_score, has_360_data
     ) VALUES
       (900001, 1, 'Test Cup', 1, '2026', '2026-01-01', 1, 2, 2, 1, TRUE),
       (900002, 1, 'Test Cup', 1, '2026', '2026-01-02', 1, 2, 0, 0, FALSE)`
  );

  const events = [
    // match 900001：两个 360 帧 + 若干传球/射门事件
    { id: 'db-evt-a', matchId: 900001, index: 1, minute: 5, type: 'Pass', playerId: 101, teamId: 1, start: [40, 40], end: [60, 40], params: { pass: { recipient: { id: 102 } } }, has360: true },
    { id: 'db-evt-p3', matchId: 900001, index: 2, minute: 6, type: 'Pass', playerId: 102, teamId: 1, start: [20, 30], end: [40, 40], params: { pass: { recipient: { id: 101 } } } },
    { id: 'db-evt-p4', matchId: 900001, index: 3, minute: 7, type: 'Pass', playerId: 201, teamId: 2, start: [80, 40], end: [40, 40], params: { pass: { recipient: { id: 202 } } } },
    { id: 'db-evt-shot1', matchId: 900001, index: 4, minute: 10, type: 'Shot', playerId: 101, teamId: 1, start: [100, 40], end: [120, 35], params: { shot: { statsbomb_xg: 0.35 } } },
    { id: 'db-evt-shot2', matchId: 900001, index: 5, minute: 12, type: 'Shot', playerId: 201, teamId: 2, start: [100, 40], end: [120, 38], params: { shot: { statsbomb_xg: 0.15 } } },
    { id: 'db-evt-b', matchId: 900001, index: 60, minute: 65, type: 'Pass', playerId: 101, teamId: 1, start: [40, 40], end: [48, 40], params: { pass: { recipient: { id: 102 }, outcome: 'Complete' } }, has360: true },
    // match 900002：无 360 位置帧
    { id: 'db-evt-x', matchId: 900002, index: 1, minute: 3, type: 'Pass', playerId: 102, teamId: 1, start: [30, 30], end: [50, 30], params: { pass: { recipient: { id: 101 } } } },
  ];
  for (const event of events) {
    await insertEvent(client, event);
  }

  // 帧 db-evt-a：主队 (40,40) vs 客队 (80,40) → 平分线 x=60 → 面积 4800 / 4800
  await insertPosition(client, 900001, 'db-evt-a', 101, 'home', 40, 40);
  await insertPosition(client, 900001, 'db-evt-a', 201, 'away', 80, 40);
  // 帧 db-evt-b：主队 (40,40) vs 客队 (70,40) → 平分线 x=55 → 面积 4400 / 5200
  await insertPosition(client, 900001, 'db-evt-b', 101, 'home', 40, 40);
  await insertPosition(client, 900001, 'db-evt-b', 201, 'away', 70, 40);
}

module.exports = async function globalSetup() {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(TEST_DB_NAME)) {
    throw new Error(`Invalid TEST_DB_NAME: ${TEST_DB_NAME}`);
  }

  const admin = new Client({ connectionString: resolveAdminUrl() });
  await admin.connect();
  try {
    await admin.query(`DROP DATABASE IF EXISTS "${TEST_DB_NAME}" WITH (FORCE)`);
    await admin.query(`CREATE DATABASE "${TEST_DB_NAME}"`);
  } finally {
    await admin.end();
  }

  // 使用真实迁移运行器（与 npm run migrate 同一套逻辑），顺带验证全新库可完整迁移 + 版本记录
  await runMigrations({
    databaseUrl: resolveTestDatabaseUrl(),
    migrationsDir: path.resolve(__dirname, '../../../migrations'),
    logger: { log: () => {} },
  });

  const client = new Client({ connectionString: resolveTestDatabaseUrl() });
  await client.connect();
  try {
    await seed(client);
  } finally {
    await client.end();
  }
};
