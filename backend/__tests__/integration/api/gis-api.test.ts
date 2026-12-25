/**
 * 集成测试 — GIS 要素服务（OGC API - Features）
 * 覆盖: landing、conformance、/collections、/collections/:id、/items、/items/:featureId、/queryables
 */
import { mockQuery, resetAllMocks } from '../../../__mocks__/pg';
import { app } from '../../../src/app';
import request from 'supertest';

const pitchLayer = {
  layer_id: 'pitch',
  display_name: '球场',
  description: '标准 120x80 米球场边界（Polygon）',
  geometry_type: 'POLYGON',
  srid: 0,
  source_table: 'pitch',
  geometry_column: 'geom',
  id_field: 'pitch_id',
  match_field: null,
  frame_field: null,
  time_field: null,
  is_derived: false,
};

const eventLayer = {
  layer_id: 'events',
  display_name: '比赛事件',
  description: '比赛事件起点（Point）',
  geometry_type: 'POINT',
  srid: 0,
  source_table: 'events',
  geometry_column: 'start_geom',
  id_field: 'event_id',
  match_field: 'match_id',
  frame_field: null,
  time_field: null,
  is_derived: false,
};

function setupMock(
  layers: any[],
  options: {
    features?: any[];
    stats?: Record<string, any>;
    total?: number;
    columns?: any[];
    singleFeature?: any;
  } = {}
) {
  mockQuery.mockImplementation((sql: string, params?: unknown[]) => {
    if (sql.includes('FROM layer_catalog')) {
      if (sql.includes('WHERE layer_id = $1')) {
        const layerId = Array.isArray(params) ? params[0] : undefined;
        const found = layers.filter((layer) => layer.layer_id === layerId);
        return Promise.resolve({ rows: found });
      }
      return Promise.resolve({ rows: layers });
    }
    if (sql.includes('ST_Extent')) {
      const table = sql.includes('"pitch"') ? 'pitch' : sql.includes('"events"') ? 'events' : 'other';
      const stats = options.stats?.[table] ?? { feature_count: 0, extent_text: null };
      return Promise.resolve({ rows: [stats] });
    }
    if (sql.includes('information_schema.columns')) {
      return Promise.resolve({ rows: options.columns || [] });
    }
    if (sql.includes('COUNT(*)::int AS total')) {
      const total = options.total ?? (options.features ? options.features.length : 0);
      return Promise.resolve({ rows: [{ total }] });
    }
    if (sql.includes('::text = $1')) {
      return Promise.resolve({
        rows: options.singleFeature ? [{ feature: options.singleFeature }] : [],
      });
    }
    if (sql.includes('jsonb_build_object')) {
      return Promise.resolve({ rows: (options.features || []).map((feature) => ({ feature })) });
    }
    return Promise.resolve({ rows: [] });
  });
}

describe('GIS Collections API 集成测试', () => {
  beforeEach(() => {
    resetAllMocks();
  });

  test('GET /api/v1/collections — 返回图层目录与范围', async () => {
    setupMock([pitchLayer, eventLayer], {
      stats: {
        pitch: { feature_count: 1, extent_text: 'BOX(0 0,120 80)' },
        events: { feature_count: 123, extent_text: 'BOX(10 5,115 75)' },
      },
    });

    const res = await request(app).get('/api/v1/collections');

    expect(res.status).toBe(200);
    expect(res.body.collections).toHaveLength(2);
    const pitch = res.body.collections.find((c: any) => c.id === 'pitch');
    expect(pitch.geometryType).toBe('POLYGON');
    expect(pitch.crs.srid).toBe(0);
    expect(pitch.featureCount).toBe(1);
    expect(pitch.extent.spatial).toEqual([0, 0, 120, 80]);
    expect(pitch.storage.table).toBe('pitch');
    expect(pitch.links.map((link: any) => link.rel)).toEqual(['self', 'items', 'queryables']);
    expect(pitch.links.find((link: any) => link.rel === 'items').href).toBe(
      '/api/v1/collections/pitch/items'
    );
  });

  test('GET /api/v1 — OGC 落地页包含 self / conformance / data 链接', async () => {
    const res = await request(app).get('/api/v1');

    expect(res.status).toBe(200);
    expect(res.body.title).toContain('OGC API');
    expect(res.body.description).toContain('要素服务');
    const rels = res.body.links.map((link: any) => link.rel);
    expect(rels).toEqual(expect.arrayContaining(['self', 'conformance', 'data']));
    expect(res.body.links.find((link: any) => link.rel === 'data').href).toBe('/api/v1/collections');
  });

  test('GET /api/v1/conformance — 声明 core / geojson / queryables', async () => {
    const res = await request(app).get('/api/v1/conformance');

    expect(res.status).toBe(200);
    expect(res.body.conformsTo).toEqual(
      expect.arrayContaining([
        'http://www.opengis.net/spec/ogcapi-features-1/1.0/conf/core',
        'http://www.opengis.net/spec/ogcapi-features-1/1.0/conf/geojson',
        'http://www.opengis.net/spec/ogcapi-features-3/1.0/conf/queryables',
      ])
    );
  });

  test('GET /api/v1/collections/pitch — 返回单图层元数据', async () => {
    setupMock([pitchLayer], {
      stats: { pitch: { feature_count: 1, extent_text: 'BOX(0 0,120 80)' } },
    });

    const res = await request(app).get('/api/v1/collections/pitch');

    expect(res.status).toBe(200);
    expect(res.body.id).toBe('pitch');
    expect(res.body.title).toBe('球场');
  });

  test('GET /api/v1/collections/unknown — 图层不存在 404', async () => {
    setupMock([pitchLayer]);

    const res = await request(app).get('/api/v1/collections/unknown');

    expect(res.status).toBe(404);
  });

  test('GET /api/v1/collections/events/items — 支持 bbox/match_id/limit 过滤', async () => {
    setupMock([eventLayer], {
      features: [
        {
          type: 'Feature',
          id: 'event-1',
          geometry: { type: 'Point', coordinates: [10, 20] },
          properties: { event_type: 'Pass' },
        },
      ],
    });

    const res = await request(app)
      .get('/api/v1/collections/events/items')
      .query({ bbox: '0,0,60,40', match_id: 3869685, limit: 2 });

    expect(res.status).toBe(200);
    expect(res.body.type).toBe('FeatureCollection');
    expect(res.body.numberReturned).toBe(1);
    expect(res.body.features[0].id).toBe('event-1');

    const featureCall = mockQuery.mock.calls.find((call) =>
      String(call[0]).includes('jsonb_build_object')
    );
    expect(featureCall).toBeDefined();
    expect(String(featureCall![0])).toContain('ST_MakeEnvelope');
    expect(featureCall![1]).toEqual([3869685, 0, 0, 60, 40, 2, 0]);
  });

  test('GET /api/v1/collections/events/items?bbox=0,0 — 非法 bbox 返回 400', async () => {
    setupMock([eventLayer]);

    const res = await request(app)
      .get('/api/v1/collections/events/items')
      .query({ bbox: '0,0' });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain('bbox');
  });

  test('GET /api/v1/collections/events/items?limit=9999 — 超出上限返回 400', async () => {
    setupMock([eventLayer]);

    const res = await request(app)
      .get('/api/v1/collections/events/items')
      .query({ limit: '9999' });

    expect(res.status).toBe(400);
    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(res.body.title).toBe('Bad Request');
    expect(res.body.detail).toContain('limit');
    expect(res.body.error).toContain('limit');
  });

  test('GET /api/v1/collections/events/items — numberMatched / timeStamp / 分页 links / geo+json', async () => {
    const features = [
      { type: 'Feature', id: 'e1', geometry: { type: 'Point', coordinates: [10, 20] }, properties: {} },
      { type: 'Feature', id: 'e2', geometry: { type: 'Point', coordinates: [30, 40] }, properties: {} },
    ];
    setupMock([eventLayer], { features, total: 4 });

    const page1 = await request(app)
      .get('/api/v1/collections/events/items')
      .query({ match_id: 3869685, limit: 2 });

    expect(page1.status).toBe(200);
    expect(page1.headers['content-type']).toContain('application/geo+json');
    expect(page1.body.numberMatched).toBe(4);
    expect(page1.body.numberReturned).toBe(2);
    expect(typeof page1.body.timeStamp).toBe('string');
    expect(page1.body.links.map((link: any) => link.rel)).toEqual(['self', 'collection', 'next']);
    const next = page1.body.links.find((link: any) => link.rel === 'next');
    expect(next.href).toContain('/api/v1/collections/events/items?');
    expect(next.href).toContain('match_id=3869685');
    expect(next.href).toContain('limit=2');
    expect(next.href).toContain('offset=2');

    const page2 = await request(app)
      .get('/api/v1/collections/events/items')
      .query({ match_id: 3869685, limit: 2, offset: 2 });

    expect(page2.status).toBe(200);
    expect(page2.body.links.map((link: any) => link.rel)).toEqual(['self', 'collection', 'prev']);
    const prev = page2.body.links.find((link: any) => link.rel === 'prev');
    expect(prev.href).toContain('offset=0');
  });

  test('GET /api/v1/collections/events/items/:featureId — 单个要素与 404 Problem Details', async () => {
    const feature = {
      type: 'Feature',
      id: 'event-1',
      geometry: { type: 'Point', coordinates: [10, 20] },
      properties: { event_type: 'Pass' },
    };
    setupMock([eventLayer], { singleFeature: feature });

    const res = await request(app).get('/api/v1/collections/events/items/event-1');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('application/geo+json');
    expect(res.body).toEqual(feature);

    setupMock([eventLayer]);
    const missing = await request(app).get('/api/v1/collections/events/items/no-such-id');

    expect(missing.status).toBe(404);
    expect(missing.headers['content-type']).toContain('application/problem+json');
    expect(missing.body.title).toBe('Not Found');
    expect(missing.body.detail).toContain('no-such-id');
    expect(missing.body.error).toContain('no-such-id');
  });

  test('GET /api/v1/collections/events/queryables — JSON Schema 2020-12 且排除几何列', async () => {
    setupMock([eventLayer], {
      columns: [
        { column_name: 'event_id', data_type: 'text', udt_name: 'text', is_nullable: 'NO' },
        { column_name: 'match_id', data_type: 'integer', udt_name: 'int4', is_nullable: 'NO' },
        { column_name: 'minute', data_type: 'integer', udt_name: 'int4', is_nullable: 'NO' },
        { column_name: 'xg', data_type: 'double precision', udt_name: 'float8', is_nullable: 'YES' },
        { column_name: 'has_360_frame', data_type: 'boolean', udt_name: 'bool', is_nullable: 'YES' },
        { column_name: 'event_params', data_type: 'jsonb', udt_name: 'jsonb', is_nullable: 'YES' },
        { column_name: 'start_geom', data_type: 'USER-DEFINED', udt_name: 'geometry', is_nullable: 'YES' },
      ],
    });

    const res = await request(app).get('/api/v1/collections/events/queryables');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('application/schema+json');
    expect(res.body.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
    expect(res.body.$id).toBe('/api/v1/collections/events/queryables');
    expect(res.body.type).toBe('object');
    expect(res.body.additionalProperties).toBe(false);
    expect(res.body.properties.event_id).toEqual({ title: 'event_id', type: 'string' });
    expect(res.body.properties.match_id.type).toBe('integer');
    expect(res.body.properties.xg.type).toBe('number');
    expect(res.body.properties.has_360_frame.type).toBe('boolean');
    expect(res.body.properties.event_params.type).toBe('object');
    expect(res.body.properties.start_geom).toBeUndefined();

    setupMock([]);
    const missing = await request(app).get('/api/v1/collections/nope/queryables');

    expect(missing.status).toBe(404);
    expect(missing.headers['content-type']).toContain('application/problem+json');
  });

  test('GET /api/v1/collections/pitch/items?match_id=1 — 不支持的过滤条件返回 400', async () => {
    setupMock([pitchLayer]);

    const res = await request(app)
      .get('/api/v1/collections/pitch/items')
      .query({ match_id: '1' });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain('does not support match_id');
  });

  test('GET /api/v1/collections — 数据库异常返回 500', async () => {
    mockQuery.mockRejectedValueOnce(new Error('catalog query failed'));

    const res = await request(app).get('/api/v1/collections');

    expect(res.status).toBe(500);
    expect(res.body.error).toContain('catalog query failed');
  });
});
