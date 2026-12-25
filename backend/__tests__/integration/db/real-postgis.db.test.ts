/**
 * 真实 PostGIS 集成测试（无 mock）
 *
 * 前置：npm run test:db
 *   - globalSetup 重建独立测试库 football_gis_test，按顺序执行 migrations/*.sql 并写入种子数据
 *   - 本文件所有查询都打到真实 PostgreSQL + PostGIS
 *
 * 覆盖：
 *   1. 迁移在全新库可跑通，图层目录/空间列 SRID/默认值一致
 *   2. OGC 要素接口读真实要素（pitch / player_positions / voronoi_cells / pass_network_*）
 *   3. Voronoi 真实空间计算、要素落库与缓存命中，面积裁剪到 120×80 球场
 *   4. 整场控域率（采样帧 Voronoi 面积聚合 + 10 分钟桶）与统一后的 spatial-metrics
 *   5. 传球网络要素表物化/回读/幂等（PostGIS 生成 Point/LineString）
 */
import request from 'supertest';
import { app } from '../../../src/app';
import { pool } from '../../../src/config/database';
import { PostgresSpatialRepository } from '../../../src/repositories/PostgresSpatialRepository';
import { PassNetworkService } from '../../../src/services/PassNetworkService';
import { GetSpatialMetricsUseCase } from '../../../src/use-cases/spatial-analysis/GetSpatialMetricsUseCase';

const { listMigrationFiles, runMigrations } = require('../../../scripts/migrate');

const quietLogger = { log: () => {} };

const MATCH_WITH_360 = 900001;
const MATCH_WITHOUT_360 = 900002;
const FRAME_A = 'db-evt-a'; // 位置 (40,40) home vs (80,40) away → 4800 / 4800
const FRAME_B = 'db-evt-b'; // 位置 (40,40) home vs (70,40) away → 4400 / 5200

const repo = new PostgresSpatialRepository();
const passNetworkService = new PassNetworkService();

function flattenCoords(coordinates: any): number[][] {
  if (typeof coordinates[0] === 'number') return [coordinates];
  return coordinates.flatMap((part: any) => flattenCoords(part));
}

afterAll(async () => {
  await pool.end();
});

describe('真实 PostGIS：迁移与 schema 一致性', () => {
  test('既有迁移在全新库全部执行成功，图层目录登记 6 个要素图层', async () => {
    const result = await pool.query('SELECT layer_id FROM layer_catalog ORDER BY layer_id');
    expect(result.rows.map((row) => row.layer_id)).toEqual([
      'events',
      'pass_network_edges',
      'pass_network_nodes',
      'pitch',
      'player_positions',
      'voronoi_cells',
    ]);
  });

  test('所有空间列统一为 SRID 0，球场要素为 120×80 且合法', async () => {
    const sridResult = await pool.query(
      `SELECT f_table_name, srid
       FROM geometry_columns
       WHERE f_table_name IN ('events', 'player_positions', 'pitch', 'voronoi_cells', 'pass_network_nodes', 'pass_network_edges')`
    );
    const tables = new Set(sridResult.rows.map((row) => row.f_table_name));
    expect(tables).toEqual(new Set(['events', 'player_positions', 'pitch', 'voronoi_cells', 'pass_network_nodes', 'pass_network_edges']));
    sridResult.rows.forEach((row) => {
      expect(Number(row.srid)).toBe(0);
    });

    const pitchResult = await pool.query(
      `SELECT ST_Area(geom) AS area, ST_IsValid(geom) AS valid, ST_XMin(geom) AS xmin, ST_XMax(geom) AS xmax
       FROM pitch WHERE pitch_id = 1`
    );
    expect(Number(pitchResult.rows[0].area)).toBe(9600);
    expect(pitchResult.rows[0].valid).toBe(true);
    expect(Number(pitchResult.rows[0].xmin)).toBe(0);
    expect(Number(pitchResult.rows[0].xmax)).toBe(120);
  });

  test('迁移 010：player_positions.frame_idx 默认值为 0（种子插入未显式提供该列）', async () => {
    const result = await pool.query(
      `SELECT column_default
       FROM information_schema.columns
       WHERE table_name = 'player_positions' AND column_name = 'frame_idx'`
    );
    expect(result.rows[0].column_default).toBe('0');

    const positions = await pool.query(
      `SELECT frame_idx FROM player_positions WHERE match_id = $1`,
      [MATCH_WITH_360]
    );
    expect(positions.rows).toHaveLength(4);
    positions.rows.forEach((row) => expect(row.frame_idx).toBe(0));
  });
});

describe('真实 PostGIS：OGC 要素服务', () => {
  test('GET /collections 返回真实图层元数据与要素数量', async () => {
    const res = await request(app).get('/api/v1/collections');
    expect(res.status).toBe(200);
    const ids = res.body.collections.map((collection: any) => collection.id).sort();
    expect(ids).toEqual([
      'events',
      'pass_network_edges',
      'pass_network_nodes',
      'pitch',
      'player_positions',
      'voronoi_cells',
    ]);
    const pitch = res.body.collections.find((collection: any) => collection.id === 'pitch');
    expect(pitch.featureCount).toBe(1);
    expect(pitch.extent.spatial).toEqual([0, 0, 120, 80]);
  });

  test('GET /collections/pitch/items 返回球场 Polygon', async () => {
    const res = await request(app).get('/api/v1/collections/pitch/items');
    expect(res.status).toBe(200);
    expect(res.body.type).toBe('FeatureCollection');
    expect(res.body.numberReturned).toBe(1);
    const feature = res.body.features[0];
    expect(feature.geometry.type).toBe('Polygon');
    const coords = flattenCoords(feature.geometry.coordinates);
    expect(Math.min(...coords.map((c) => c[0]))).toBe(0);
    expect(Math.max(...coords.map((c) => c[0]))).toBe(120);
    expect(Math.min(...coords.map((c) => c[1]))).toBe(0);
    expect(Math.max(...coords.map((c) => c[1]))).toBe(80);
  });

  test('player_positions 支持 match_id + event_uuid + bbox 过滤', async () => {
    const frameRes = await request(app)
      .get('/api/v1/collections/player_positions/items')
      .query({ match_id: MATCH_WITH_360, event_uuid: FRAME_A });
    expect(frameRes.status).toBe(200);
    expect(frameRes.body.features).toHaveLength(2);
    const xs = frameRes.body.features.map((feature: any) => feature.geometry.coordinates[0]).sort((a: number, b: number) => a - b);
    expect(xs).toEqual([40, 80]);
    frameRes.body.features.forEach((feature: any) => {
      expect(feature.geometry.type).toBe('Point');
      expect(feature.properties.match_id).toBe(MATCH_WITH_360);
    });

    const bboxRes = await request(app)
      .get('/api/v1/collections/player_positions/items')
      .query({ match_id: MATCH_WITH_360, event_uuid: FRAME_A, bbox: '70,0,120,80' });
    expect(bboxRes.status).toBe(200);
    expect(bboxRes.body.features).toHaveLength(1);
    expect(bboxRes.body.features[0].geometry.coordinates).toEqual([80, 40]);
  });

  test('非法请求返回 404 / 400', async () => {
    const notFound = await request(app).get('/api/v1/collections/not_a_layer');
    expect(notFound.status).toBe(404);

    const badLimit = await request(app)
      .get('/api/v1/collections/player_positions/items')
      .query({ limit: 9999 });
    expect(badLimit.status).toBe(400);

    const unsupportedFilter = await request(app)
      .get('/api/v1/collections/pitch/items')
      .query({ match_id: 1 });
    expect(unsupportedFilter.status).toBe(400);
  });
});

describe('真实 PostGIS：OGC API - Features 完整化', () => {
  test('落地页 / conformance / 图层 links 符合 OGC API 约定', async () => {
    const landing = await request(app).get('/api/v1');
    expect(landing.status).toBe(200);
    expect(landing.body.title).toContain('OGC API');
    expect(landing.body.links.map((link: any) => link.rel)).toEqual(
      expect.arrayContaining(['self', 'conformance', 'data'])
    );

    const conformance = await request(app).get('/api/v1/conformance');
    expect(conformance.status).toBe(200);
    expect(conformance.body.conformsTo).toEqual(
      expect.arrayContaining([
        'http://www.opengis.net/spec/ogcapi-features-1/1.0/conf/core',
        'http://www.opengis.net/spec/ogcapi-features-1/1.0/conf/geojson',
        'http://www.opengis.net/spec/ogcapi-features-3/1.0/conf/queryables',
      ])
    );

    const collection = await request(app).get('/api/v1/collections/events');
    expect(collection.status).toBe(200);
    const links = collection.body.links;
    expect(links.map((link: any) => link.rel)).toEqual(['self', 'items', 'queryables']);
    expect(links.find((link: any) => link.rel === 'items').href).toBe('/api/v1/collections/events/items');
    expect(links.find((link: any) => link.rel === 'queryables').type).toBe('application/schema+json');
  });

  test('items 返回 numberMatched、timeStamp、geo+json 与 next/prev 分页链接', async () => {
    const page1 = await request(app)
      .get('/api/v1/collections/events/items')
      .query({ match_id: MATCH_WITH_360, limit: 2 });

    expect(page1.status).toBe(200);
    expect(page1.headers['content-type']).toContain('application/geo+json');
    expect(page1.body.type).toBe('FeatureCollection');
    expect(page1.body.numberMatched).toBe(6);
    expect(page1.body.numberReturned).toBe(2);
    expect(page1.body.features).toHaveLength(2);
    expect(typeof page1.body.timeStamp).toBe('string');
    expect(page1.body.links.map((link: any) => link.rel)).toEqual(['self', 'collection', 'next']);
    const next = page1.body.links.find((link: any) => link.rel === 'next');
    expect(next.href).toContain('offset=2');

    const page3 = await request(app)
      .get('/api/v1/collections/events/items')
      .query({ match_id: MATCH_WITH_360, limit: 2, offset: 4 });

    expect(page3.status).toBe(200);
    expect(page3.body.numberMatched).toBe(6);
    expect(page3.body.numberReturned).toBe(2);
    expect(page3.body.links.map((link: any) => link.rel)).toEqual(['self', 'collection', 'prev']);
    expect(page3.body.links.find((link: any) => link.rel === 'prev').href).toContain('offset=2');

    const lastPage = await request(app)
      .get('/api/v1/collections/events/items')
      .query({ match_id: MATCH_WITH_360, limit: 2, offset: 5 });

    expect(lastPage.status).toBe(200);
    expect(lastPage.body.numberMatched).toBe(6);
    expect(lastPage.body.numberReturned).toBe(1);
    expect(lastPage.body.links.map((link: any) => link.rel)).toEqual(['self', 'collection', 'prev']);
  });

  test('items/:featureId 返回真实要素，缺失时返回 problem+json 404', async () => {
    const res = await request(app).get('/api/v1/collections/events/items/db-evt-a');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('application/geo+json');
    expect(res.body.type).toBe('Feature');
    expect(res.body.id).toBe('db-evt-a');
    expect(res.body.geometry).toEqual({ type: 'Point', coordinates: [40, 40] });
    expect(res.body.properties.event_type).toBe('Pass');
    expect(res.body.properties.minute).toBe(5);
    expect(res.body.properties.start_geom).toBeUndefined();

    const missing = await request(app).get('/api/v1/collections/events/items/no-such-event');
    expect(missing.status).toBe(404);
    expect(missing.headers['content-type']).toContain('application/problem+json');
    expect(missing.body.title).toBe('Not Found');
    expect(missing.body.detail).toContain('no-such-event');
  });

  test('queryables 从 information_schema 生成 JSON Schema 并排除几何列', async () => {
    const res = await request(app).get('/api/v1/collections/events/queryables');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('application/schema+json');
    expect(res.body.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
    expect(res.body.$id).toBe('/api/v1/collections/events/queryables');
    expect(res.body.title).toBe('比赛事件');
    expect(res.body.type).toBe('object');
    expect(res.body.additionalProperties).toBe(false);
    expect(res.body.properties.event_id.type).toBe('string');
    expect(res.body.properties.match_id.type).toBe('integer');
    expect(res.body.properties.minute.type).toBe('integer');
    expect(res.body.properties.has_360_frame.type).toBe('boolean');
    expect(res.body.properties.event_params.type).toBe('object');
    expect(res.body.properties.start_geom).toBeUndefined();
    expect(res.body.properties.visible_area).toBeUndefined();

    const unknown = await request(app).get('/api/v1/collections/not_a_layer/queryables');
    expect(unknown.status).toBe(404);
    expect(unknown.headers['content-type']).toContain('application/problem+json');
  });
});

describe('真实 PostGIS：Voronoi 计算与落库', () => {
  test('calculateVoronoi 在真实 PostGIS 计算并写入 voronoi_cells（面积裁剪到全场 9600）', async () => {
    const cells = await repo.calculateVoronoi(MATCH_WITH_360, FRAME_A);
    expect(cells).toHaveLength(2);

    const homeCell = cells.find((cell) => cell.teamType === 'home')!;
    const awayCell = cells.find((cell) => cell.teamType === 'away')!;
    expect(homeCell.playerId).toBe(101);
    expect(awayCell.playerId).toBe(201);
    expect(homeCell.area).toBeCloseTo(4800, 2);
    expect(awayCell.area).toBeCloseTo(4800, 2);

    // 几何已裁剪在球场范围内
    for (const cell of cells) {
      const coords = flattenCoords(cell.geometry);
      coords.forEach(([x, y]) => {
        expect(x).toBeGreaterThanOrEqual(-0.01);
        expect(x).toBeLessThanOrEqual(120.01);
        expect(y).toBeGreaterThanOrEqual(-0.01);
        expect(y).toBeLessThanOrEqual(80.01);
      });
    }

    const stored = await pool.query(
      `SELECT COUNT(*)::int AS cells,
              ROUND(SUM(area_sqm)::numeric, 2) AS total_area,
              BOOL_AND(ST_IsValid(geom)) AS all_valid,
              MIN(ST_SRID(geom)) AS min_srid,
              MAX(ST_SRID(geom)) AS max_srid
       FROM voronoi_cells WHERE match_id = $1 AND event_uuid = $2`,
      [MATCH_WITH_360, FRAME_A]
    );
    expect(stored.rows[0].cells).toBe(2);
    expect(Number(stored.rows[0].total_area)).toBe(9600);
    expect(stored.rows[0].all_valid).toBe(true);
    expect(stored.rows[0].min_srid).toBe(0);
    expect(stored.rows[0].max_srid).toBe(0);
  });

  test('getControlMetrics 对单帧按 voronoi_cells 面积聚合', async () => {
    const metrics = await repo.getControlMetrics(MATCH_WITH_360, FRAME_B);
    // 帧 B 由 calculateVoronoi 实时计算并落库：(40,40) vs (70,40) → 4400 / 5200
    expect(metrics.homeControlRatio).toBeCloseTo(4400 / 9600, 4);
    expect(metrics.awayControlRatio).toBeCloseTo(5200 / 9600, 4);

    const counts = await pool.query(
      `SELECT COUNT(*)::int AS cells FROM voronoi_cells WHERE match_id = $1 AND event_uuid = $2`,
      [MATCH_WITH_360, FRAME_B]
    );
    expect(counts.rows[0].cells).toBe(2);
  });

  test('缓存命中：重复计算不重复写入要素表', async () => {
    const before = await pool.query(
      `SELECT COUNT(*)::int AS cells FROM voronoi_cells WHERE match_id = $1 AND event_uuid = $2`,
      [MATCH_WITH_360, FRAME_A]
    );
    const cells = await repo.calculateVoronoi(MATCH_WITH_360, FRAME_A);
    const after = await pool.query(
      `SELECT COUNT(*)::int AS cells FROM voronoi_cells WHERE match_id = $1 AND event_uuid = $2`,
      [MATCH_WITH_360, FRAME_A]
    );
    expect(cells).toHaveLength(2);
    expect(after.rows[0].cells).toBe(before.rows[0].cells);
  });
});

describe('真实 PostGIS：整场控域率与统一后的空间指标', () => {
  test('getMatchControlMetrics 采样全部帧、按面积聚合与 10 分钟分桶', async () => {
    const control = await repo.getMatchControlMetrics(MATCH_WITH_360);

    expect(control.sampleFrames).toBe(2);
    // (4800 + 4400) / (9600 * 2) = 9200 / 19200
    expect(control.homeRatio).toBeCloseTo(9200 / 19200, 5);
    expect(control.awayRatio).toBeCloseTo(10000 / 19200, 5);
    expect(control.buckets).toHaveLength(10);
    expect(control.buckets[0].minute).toBe(0);
    expect(control.buckets[0].homeRatio).toBeCloseTo(0.5, 5);
    expect(control.buckets[6].minute).toBe(60);
    expect(control.buckets[6].homeRatio).toBeCloseTo(4400 / 9600, 5);
    expect(control.buckets[6].awayRatio).toBeCloseTo(5200 / 9600, 5);
    expect(control.buckets[1].homeRatio).toBe(0.5);

    const stored = await pool.query(
      `SELECT COUNT(DISTINCT event_uuid)::int AS frames,
              COUNT(*)::int AS cells,
              MAX(ST_SRID(geom)) AS max_srid
       FROM voronoi_cells WHERE match_id = $1`,
      [MATCH_WITH_360]
    );
    expect(stored.rows[0].frames).toBe(2);
    expect(stored.rows[0].cells).toBe(4);
    expect(stored.rows[0].max_srid).toBe(0);

    const perFrame = await pool.query(
      `SELECT event_uuid, ROUND(SUM(area_sqm)::numeric, 2) AS total_area
       FROM voronoi_cells WHERE match_id = $1 GROUP BY event_uuid ORDER BY event_uuid`,
      [MATCH_WITH_360]
    );
    expect(perFrame.rows.map((row) => Number(row.total_area))).toEqual([9600, 9600]);
  });

  test('voronoi_cells 通过要素服务可读（按 match_id / event_uuid 过滤）', async () => {
    await repo.getMatchControlMetrics(MATCH_WITH_360);

    const res = await request(app)
      .get('/api/v1/collections/voronoi_cells/items')
      .query({ match_id: MATCH_WITH_360, limit: 50 });
    expect(res.status).toBe(200);
    expect(res.body.numberReturned).toBe(4);
    res.body.features.forEach((feature: any) => {
      expect(feature.geometry.type).toBe('Polygon');
      expect(feature.properties.area_sqm).toBeGreaterThan(0);
    });

    const frameRes = await request(app)
      .get('/api/v1/collections/voronoi_cells/items')
      .query({ match_id: MATCH_WITH_360, event_uuid: FRAME_A });
    expect(frameRes.body.features).toHaveLength(2);
  });

  test('GetSpatialMetricsUseCase：controlRatio 为面积口径，eventShare 为事件口径', async () => {
    const useCase = new GetSpatialMetricsUseCase(repo);
    const result = await useCase.execute(MATCH_WITH_360);

    expect(result.controlSource).toBe('voronoi_area');
    expect(result.controlSampleFrames).toBe(2);
    expect(result.homeTeam.controlRatio).toBe(48); // round(9200/19200 * 100)
    expect(result.awayTeam.controlRatio).toBe(52);
    expect(result.homeTeam.eventShare).toBe(67); // 4 / 6
    expect(result.awayTeam.eventShare).toBe(33);

    expect(result.homeTeam.avgPassLength).toBe(16.8);
    expect(result.awayTeam.avgPassLength).toBe(40);
    expect(result.homeTeam.xg).toBe(0.35);
    expect(result.awayTeam.xg).toBe(0.15);

    expect(result.timeline).toHaveLength(10);
    expect(result.timeline[0].homeControl).toBeCloseTo(0.5, 5);
    expect(result.timeline[0].homeEventShare).toBeCloseTo(2 / 3, 4);
    expect(result.timeline[1].homeEventShare).toBeCloseTo(0.5, 5);
    expect(result.timeline[6].homeControl).toBeCloseTo(4400 / 9600, 5);
    expect(result.timeline[6].homeEventShare).toBe(1);
    expect(result.timeline[6].awayEventShare).toBe(0);
  });

  test('无 360 帧的场次：controlSource=unavailable，事件占比仍可用', async () => {
    const useCase = new GetSpatialMetricsUseCase(repo);
    const result = await useCase.execute(MATCH_WITHOUT_360);

    expect(result.controlSource).toBe('unavailable');
    expect(result.controlSampleFrames).toBe(0);
    expect(result.homeTeam.controlRatio).toBe(50);
    expect(result.awayTeam.controlRatio).toBe(50);
    expect(result.homeTeam.eventShare).toBe(100);
    expect(result.awayTeam.eventShare).toBe(0);
    expect(result.timeline[0].homeControl).toBe(0.5);
    expect(result.timeline[0].homeEventShare).toBe(1);
  });
});

describe('真实 PostGIS：传球网络要素表物化与读取', () => {
  test('analyzePassNetwork 物化节点/边到要素表并返回聚合结果', async () => {
    const network = await passNetworkService.analyzePassNetwork(MATCH_WITH_360);

    expect(network.nodes).toHaveLength(3);
    expect(network.links).toHaveLength(3);

    const node101 = network.nodes.find((node) => node.playerId === 101)!;
    expect(node101.playerName).toBe('Home One');
    expect(node101.teamType).toBe('home');
    expect(node101.avgX).toBeCloseTo(60, 5);
    expect(node101.avgY).toBeCloseTo(40, 5);
    expect(node101.passCount).toBe(2);
    expect(node101.receiveCount).toBe(1);
    expect(node101.totalPasses).toBe(3);
    expect(node101.isStarter).toBe(true);

    const node102 = network.nodes.find((node) => node.playerId === 102)!;
    expect(node102.avgX).toBeCloseTo(20, 5);
    expect(node102.avgY).toBeCloseTo(30, 5);
    expect(node102.passCount).toBe(1);
    expect(node102.receiveCount).toBe(2);
    expect(node102.totalPasses).toBe(3);

    const node201 = network.nodes.find((node) => node.playerId === 201)!;
    expect(node201.teamType).toBe('away');
    expect(node201.avgX).toBeCloseTo(90, 5);
    expect(node201.passCount).toBe(1);
    expect(node201.receiveCount).toBe(0);

    const linkMain = network.links.find((link) => link.fromPlayerId === 101 && link.toPlayerId === 102)!;
    expect(linkMain.passCount).toBe(2);
    expect(linkMain.avgX).toBeCloseTo(40, 5);
    expect(linkMain.avgY).toBeCloseTo(40, 5);
    expect(linkMain.avgEndX).toBeCloseTo(54, 5);
    expect(linkMain.avgEndY).toBeCloseTo(40, 5);
    expect(linkMain.avgDistance).toBeCloseTo(14, 5);
    expect(linkMain.successRate).toBeCloseTo(100, 5);

    const linkBack = network.links.find((link) => link.fromPlayerId === 102 && link.toPlayerId === 101)!;
    expect(linkBack.passCount).toBe(1);
    expect(linkBack.avgDistance).toBeCloseTo(Math.sqrt(500), 4);

    const linkAway = network.links.find((link) => link.fromPlayerId === 201 && link.toPlayerId === 202)!;
    expect(linkAway.toPlayerName).toBe('Away Two');
    expect(linkAway.passCount).toBe(1);
    expect(linkAway.avgDistance).toBeCloseTo(40, 5);
    expect(linkAway.successRate).toBeCloseTo(100, 5);

    expect(network.teamStats.home.totalPasses).toBe(3);
    expect(network.teamStats.home.successRate).toBeCloseTo(100, 5);
    expect(network.teamStats.home.avgDistance).toBeCloseTo((20 + Math.sqrt(500) + 8) / 3, 4);
    expect(network.teamStats.away.totalPasses).toBe(1);
    expect(network.teamStats.away.avgDistance).toBeCloseTo(40, 5);

    // 要素表落库：SRID 0、几何类型正确
    const nodesStored = await pool.query(
      `SELECT COUNT(*)::int AS cnt,
              MIN(ST_SRID(geom)) AS min_srid, MAX(ST_SRID(geom)) AS max_srid,
              BOOL_AND(GeometryType(geom) = 'POINT') AS all_point
       FROM pass_network_nodes WHERE match_id = $1`,
      [MATCH_WITH_360]
    );
    expect(nodesStored.rows[0].cnt).toBe(3);
    expect(nodesStored.rows[0].min_srid).toBe(0);
    expect(nodesStored.rows[0].max_srid).toBe(0);
    expect(nodesStored.rows[0].all_point).toBe(true);

    const edgesStored = await pool.query(
      `SELECT COUNT(*)::int AS cnt,
              MIN(ST_SRID(geom)) AS min_srid, MAX(ST_SRID(geom)) AS max_srid,
              BOOL_AND(GeometryType(geom) = 'LINESTRING') AS all_line
       FROM pass_network_edges WHERE match_id = $1`,
      [MATCH_WITH_360]
    );
    expect(edgesStored.rows[0].cnt).toBe(3);
    expect(edgesStored.rows[0].min_srid).toBe(0);
    expect(edgesStored.rows[0].max_srid).toBe(0);
    expect(edgesStored.rows[0].all_line).toBe(true);
  });

  test('要素表缓存命中时重复调用幂等（不重复写入）', async () => {
    await passNetworkService.analyzePassNetwork(MATCH_WITH_360);
    const beforeNodes = await pool.query(
      `SELECT COUNT(*)::int AS cnt FROM pass_network_nodes WHERE match_id = $1`,
      [MATCH_WITH_360]
    );
    const beforeEdges = await pool.query(
      `SELECT COUNT(*)::int AS cnt FROM pass_network_edges WHERE match_id = $1`,
      [MATCH_WITH_360]
    );

    const network = await passNetworkService.analyzePassNetwork(MATCH_WITH_360);
    expect(network.nodes).toHaveLength(3);
    expect(network.links).toHaveLength(3);

    const afterNodes = await pool.query(
      `SELECT COUNT(*)::int AS cnt FROM pass_network_nodes WHERE match_id = $1`,
      [MATCH_WITH_360]
    );
    const afterEdges = await pool.query(
      `SELECT COUNT(*)::int AS cnt FROM pass_network_edges WHERE match_id = $1`,
      [MATCH_WITH_360]
    );
    expect(afterNodes.rows[0].cnt).toBe(beforeNodes.rows[0].cnt);
    expect(afterEdges.rows[0].cnt).toBe(beforeEdges.rows[0].cnt);
  });

  test('传球网络节点/边通过要素服务以 GeoJSON 返回，支持 bbox 过滤', async () => {
    await passNetworkService.analyzePassNetwork(MATCH_WITH_360);

    const nodesRes = await request(app)
      .get('/api/v1/collections/pass_network_nodes/items')
      .query({ match_id: MATCH_WITH_360, limit: 50 });
    expect(nodesRes.status).toBe(200);
    expect(nodesRes.body.numberReturned).toBe(3);
    nodesRes.body.features.forEach((feature: any) => {
      expect(feature.geometry.type).toBe('Point');
      expect(typeof feature.properties.player_name).toBe('string');
    });

    const nodesBbox = await request(app)
      .get('/api/v1/collections/pass_network_nodes/items')
      .query({ match_id: MATCH_WITH_360, bbox: '80,0,120,80' });
    expect(nodesBbox.body.features).toHaveLength(1);
    expect(nodesBbox.body.features[0].properties.player_id).toBe(201);

    const edgesRes = await request(app)
      .get('/api/v1/collections/pass_network_edges/items')
      .query({ match_id: MATCH_WITH_360, limit: 50 });
    expect(edgesRes.status).toBe(200);
    expect(edgesRes.body.numberReturned).toBe(3);
    edgesRes.body.features.forEach((feature: any) => {
      expect(feature.geometry.type).toBe('LineString');
      expect(feature.geometry.coordinates).toHaveLength(2);
      expect(feature.properties.pass_count).toBeGreaterThan(0);
    });
  });
});

describe('真实 PostGIS：迁移版本管理（schema_migrations）', () => {
  test('全新库由迁移运行器逐条执行并记录版本、文件名、校验和与耗时', async () => {
    const files = listMigrationFiles();
    const result = await pool.query(
      `SELECT version, filename, checksum, applied_at, execution_ms, baseline
       FROM schema_migrations ORDER BY version`
    );
    const rows = result.rows;

    expect(rows).toHaveLength(files.length);
    expect(rows.map((row) => row.version)).toEqual(files.map((file: any) => file.version));
    expect(rows.map((row) => row.filename)).toEqual(files.map((file: any) => file.filename));
    rows.forEach((row, index) => {
      expect(row.checksum).toBe(files[index].checksum);
      expect(row.checksum).toMatch(/^[a-f0-9]{64}$/);
      expect(row.baseline).toBe(false);
      expect(row.applied_at).toBeTruthy();
      expect(typeof row.execution_ms).toBe('number');
    });
  });

  test('重复执行迁移运行器幂等：无待执行版本、记录数不变', async () => {
    const files = listMigrationFiles();
    const result = await runMigrations({ databaseUrl: process.env.DATABASE_URL, logger: quietLogger });
    expect(result.applied).toEqual([]);
    expect(result.skipped).toBe(files.length);

    const count = await pool.query('SELECT COUNT(*)::int AS cnt FROM schema_migrations');
    expect(count.rows[0].cnt).toBe(files.length);
  });

  test('已应用迁移文件被修改时 checksum 漂移检测报错', async () => {
    const file001 = listMigrationFiles().find((file: any) => file.version === '001');
    await pool.query(`UPDATE schema_migrations SET checksum = 'tampered' WHERE version = '001'`);
    try {
      await expect(
        runMigrations({ databaseUrl: process.env.DATABASE_URL, logger: quietLogger })
      ).rejects.toThrow(/checksum mismatch/i);
    } finally {
      await pool.query(`UPDATE schema_migrations SET checksum = $1 WHERE version = '001'`, [file001.checksum]);
    }
  });

  test('已有业务表但无迁移记录时拒绝执行；baseline 记录基线后可判定为最新', async () => {
    const files = listMigrationFiles();
    await pool.query('DROP TABLE schema_migrations');

    await expect(
      runMigrations({ databaseUrl: process.env.DATABASE_URL, logger: quietLogger })
    ).rejects.toThrow(/migrate:baseline/);

    const baseline = await runMigrations({
      databaseUrl: process.env.DATABASE_URL,
      logger: quietLogger,
      baseline: true,
    });
    expect(baseline.baselined).toHaveLength(files.length);

    const rows = await pool.query('SELECT version, baseline FROM schema_migrations ORDER BY version');
    expect(rows.rows).toHaveLength(files.length);
    rows.rows.forEach((row) => expect(row.baseline).toBe(true));

    const afterBaseline = await runMigrations({ databaseUrl: process.env.DATABASE_URL, logger: quietLogger });
    expect(afterBaseline.applied).toEqual([]);
    expect(afterBaseline.skipped).toBe(files.length);
  });
});

function binaryParser(res: any, callback: (err: Error | null, body?: Buffer) => void) {
  const chunks: Buffer[] = [];
  res.on('data', (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
  res.on('end', () => callback(null, Buffer.concat(chunks)));
}

function getTileBuffer(path: string) {
  return request(app).get(path).buffer(true).parse(binaryParser);
}

describe('真实 PostGIS：MVT 矢量瓦片（ST_AsMVT）', () => {
  test('TileJSON 描述球场局部瓦片矩阵与属性字段', async () => {
    const res = await request(app).get('/api/v1/collections/events/tiles');
    expect(res.status).toBe(200);
    expect(res.body.tilejson).toBe('3.0.0');
    expect(res.body.scheme).toBe('xyz');
    expect(res.body.bounds).toEqual([0, 0, 120, 80]);
    expect(res.body.minzoom).toBe(0);
    expect(res.body.maxzoom).toBe(6);
    expect(res.body.tiles).toEqual(['/api/v1/collections/events/tiles/{z}/{x}/{y}.mvt']);
    expect(res.body.vector_layers).toHaveLength(1);
    expect(res.body.vector_layers[0].id).toBe('events');
    expect(res.body.vector_layers[0].fields).toMatchObject({
      event_id: 'String',
      event_type: 'String',
      minute: 'Number',
    });
  });

  test('events z=0 瓦片按 match_id 过滤并返回 MVT 二进制', async () => {
    const res = await getTileBuffer(`/api/v1/collections/events/tiles/0/0/0.mvt?match_id=${MATCH_WITH_360}`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('application/vnd.mapbox-vector-tile');
    const body: Buffer = res.body;
    expect(Buffer.isBuffer(body)).toBe(true);
    expect(body.length).toBeGreaterThan(0);
    expect(body.includes(Buffer.from('events'))).toBe(true);
    expect(body.includes(Buffer.from('event_type'))).toBe(true);
    expect(body.includes(Buffer.from('event_params'))).toBe(false);

    const other = await getTileBuffer(`/api/v1/collections/events/tiles/0/0/0.mvt?match_id=${MATCH_WITHOUT_360}`);
    expect(other.status).toBe(200);
    expect(Buffer.isBuffer(other.body)).toBe(true);
    expect(other.body.length).toBeGreaterThan(0);
    expect(Buffer.compare(body, other.body)).not.toBe(0);

    // z=1 (0,0) 覆盖球场左上 [0,40,60,80]；900002 的种子事件在 (30,30)，不在范围内 → 空瓦片
    const emptyTile = await getTileBuffer(`/api/v1/collections/events/tiles/1/0/0.mvt?match_id=${MATCH_WITHOUT_360}`);
    expect(emptyTile.status).toBe(200);
    expect(emptyTile.body.length).toBe(0);
  });

  test('voronoi_cells 多边形瓦片支持 match_id + event_uuid 过滤', async () => {
    const res = await getTileBuffer(
      `/api/v1/collections/voronoi_cells/tiles/0/0/0.mvt?match_id=${MATCH_WITH_360}&event_uuid=${FRAME_A}`
    );
    expect(res.status).toBe(200);
    expect(res.body.length).toBeGreaterThan(0);
    expect(res.body.includes(Buffer.from('voronoi_cells'))).toBe(true);
    expect(res.body.includes(Buffer.from('area_sqm'))).toBe(true);
  });

  test('pass_network_edges 与 pitch 图层可出瓦片', async () => {
    const edges = await getTileBuffer(
      `/api/v1/collections/pass_network_edges/tiles/0/0/0.mvt?match_id=${MATCH_WITH_360}`
    );
    expect(edges.status).toBe(200);
    expect(edges.body.length).toBeGreaterThan(0);
    expect(edges.body.includes(Buffer.from('pass_network_edges'))).toBe(true);

    const pitch = await getTileBuffer('/api/v1/collections/pitch/tiles/0/0/0.mvt');
    expect(pitch.status).toBe(200);
    expect(pitch.body.length).toBeGreaterThan(0);
    expect(pitch.body.includes(Buffer.from('pitch'))).toBe(true);
  });

  test('非法图层 / 坐标 / 过滤条件返回 404 或 400', async () => {
    const unknownJson = await request(app).get('/api/v1/collections/nope/tiles');
    expect(unknownJson.status).toBe(404);
    const unknownTile = await request(app).get('/api/v1/collections/nope/tiles/0/0/0.mvt');
    expect(unknownTile.status).toBe(404);

    const badZoom = await request(app).get('/api/v1/collections/events/tiles/7/0/0.mvt');
    expect(badZoom.status).toBe(400);
    const badYX = await request(app).get('/api/v1/collections/events/tiles/1/2/0.mvt');
    expect(badYX.status).toBe(400);
    const badNumber = await request(app).get('/api/v1/collections/events/tiles/a/0/0.mvt');
    expect(badNumber.status).toBe(400);
    const badMatch = await request(app)
      .get('/api/v1/collections/events/tiles/0/0/0.mvt')
      .query({ match_id: 'abc' });
    expect(badMatch.status).toBe(400);
    const unsupported = await request(app)
      .get('/api/v1/collections/pitch/tiles/0/0/0.mvt')
      .query({ match_id: 1 });
    expect(unsupported.status).toBe(400);
  });
});
