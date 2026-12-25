/**
 * 集成测试 — GIS 要素服务（OGC API - Features 风格）
 * 覆盖: /api/v1/collections, /collections/:layerId, /collections/:layerId/items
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

function setupMock(layers: any[], options: { features?: any[]; stats?: Record<string, any> } = {}) {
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
    expect(res.body.error).toContain('limit');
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
