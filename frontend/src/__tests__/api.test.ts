import { describe, test, expect, vi, beforeEach } from 'vitest';
import {
  fetchMatches, fetchMatchById, fetchMatchEvents,
  fetchVoronoi, fetchSpatialMetrics, fetchPassingNetwork,
  fetchPlayerPositions, fetchMatchTimeline,
  checkHealth, fetchCollectionItems,
  buildCollectionTileUrl, fetchCollectionTileJson,
} from '../services/api';

describe('API Service — fetch 接口单元测试', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('checkHealth', () => {
    test('返回健康状态', async () => {
      const mockResponse = { status: 'ok', timestamp: '2024-01-01T00:00:00Z' };
      globalThis.fetch = vi.fn().mockResolvedValue({
        json: vi.fn().mockResolvedValue(mockResponse),
      });

      const result = await checkHealth();
      expect(result.status).toBe('ok');
    });
  });

  describe('fetchMatches', () => {
    test('带分页参数', async () => {
      const mockData = { data: [], pagination: { page: 1, limit: 20, total_items: 0 } };
      globalThis.fetch = vi.fn().mockResolvedValue({
        json: vi.fn().mockResolvedValue(mockData),
      });

      const result = await fetchMatches(1, 20);
      expect(result.pagination.page).toBe(1);
      expect(result.pagination.limit).toBe(20);

      const calls = (globalThis.fetch as any).mock.calls[0];
      expect(calls[0]).toContain('page=1');
      expect(calls[0]).toContain('limit=20');
    });

    test('默认参数', async () => {
      const mockData = { data: [], pagination: { page: 1, limit: 20, total_items: 0 } };
      globalThis.fetch = vi.fn().mockResolvedValue({
        json: vi.fn().mockResolvedValue(mockData),
      });

      await fetchMatches();
      const calls = (globalThis.fetch as any).mock.calls[0];
      expect(calls[0]).toContain('page=1');
      expect(calls[0]).toContain('limit=20');
    });

    test('fetch 失败应抛出异常', async () => {
      globalThis.fetch = vi.fn().mockRejectedValue(new Error('Network error'));
      await expect(fetchMatches()).rejects.toThrow('Network error');
    });
  });

  describe('fetchMatchById', () => {
    test('正确调用 URL', async () => {
      const mockData = { data: { match_id: 1, competition_name: 'Test', season_name: '2024', match_date: '2024-01-01', home_team: { team_id: 1, name: 'A' }, away_team: { team_id: 2, name: 'B' }, home_score: 0, away_score: 0, has_360_data: false } };
      globalThis.fetch = vi.fn().mockResolvedValue({
        json: vi.fn().mockResolvedValue(mockData),
      });

      const result = await fetchMatchById(3869685);
      expect(result.data.match_id).toBe(1);

      const calls = (globalThis.fetch as any).mock.calls[0];
      expect(calls[0]).toContain('/matches/3869685');
    });
  });

  describe('fetchMatchEvents', () => {
    test('不带类型过滤', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        json: vi.fn().mockResolvedValue({ data: [] }),
      });

      await fetchMatchEvents(1);
      const calls = (globalThis.fetch as any).mock.calls[0];
      expect(calls[0]).not.toContain('type=');
    });

    test('带类型过滤', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        json: vi.fn().mockResolvedValue({ data: [] }),
      });

      await fetchMatchEvents(1, 'Shot');
      const calls = (globalThis.fetch as any).mock.calls[0];
      expect(calls[0]).toContain('type=Shot');
    });
  });

  describe('fetchVoronoi', () => {
    test('正确调用', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        json: vi.fn().mockResolvedValue({ data: { features: [], summary: { homeControlRatio: 0.5, awayControlRatio: 0.5 } } }),
      });

      const result = await fetchVoronoi(3869685, 'evt-001');
      expect(result.data.summary.homeControlRatio).toBe(0.5);

      const calls = (globalThis.fetch as any).mock.calls[0];
      expect(calls[0]).toContain('event_uuid=evt-001');
    });
  });

  describe('fetchSpatialMetrics', () => {
    test('返回空间指标结构完整', async () => {
      const metrics = {
        matchId: 1, homeTeam: { controlRatio: 55, avgPassLength: 18.5, xg: 2.3 },
        awayTeam: { controlRatio: 45, avgPassLength: 22.1, xg: 1.1 },
        timeline: [{ minute: 10, homeControl: 0.6, awayControl: 0.4 }],
      };
      globalThis.fetch = vi.fn().mockResolvedValue({
        json: vi.fn().mockResolvedValue({ data: metrics }),
      });

      const result = await fetchSpatialMetrics(1);
      expect(result.data.homeTeam.controlRatio).toBe(55);
      expect(result.data.timeline).toHaveLength(1);
    });
  });

  describe('fetchPassingNetwork', () => {
    test('返回传球网络结构完整', async () => {
      const network = {
        matchId: 1,
        nodes: [{ playerId: 100, playerName: 'Messi', teamType: 'home', avgX: 60, avgY: 50, passCount: 50, receiveCount: 45, totalPasses: 200 }],
        links: [{ fromPlayerId: 100, fromPlayerName: 'Messi', toPlayerId: 101, toPlayerName: 'Suarez', fromTeamType: 'home', toTeamType: 'home', passCount: 25, avgX: 60, avgY: 50, avgEndX: 70, avgEndY: 45, avgDistance: 12, successRate: 92 }],
        teamStats: { home: { totalPasses: 200, successRate: 88, avgDistance: 15 }, away: { totalPasses: 180, successRate: 80, avgDistance: 18 } },
      };
      globalThis.fetch = vi.fn().mockResolvedValue({
        json: vi.fn().mockResolvedValue({ data: network }),
      });

      const result = await fetchPassingNetwork(1);
      expect(result.data.nodes[0].playerName).toBe('Messi');
      expect(result.data.links[0].passCount).toBe(25);
    });
  });

  describe('fetchPlayerPositions', () => {
    test('不带 eventUuid', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        json: vi.fn().mockResolvedValue({ data: [{ player_id: 100, player_name: 'Messi', x: 50, y: 60, team_type: 'home', is_keeper: false }] }),
      });

      const result = await fetchPlayerPositions(1);
      expect(result.data[0].player_name).toBe('Messi');
    });

    test('带 eventUuid', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        json: vi.fn().mockResolvedValue({ data: [] }),
      });

      await fetchPlayerPositions(1, 'evt-001');
      const calls = (globalThis.fetch as any).mock.calls[0];
      expect(calls[0]).toContain('event_uuid=evt-001');
    });
  });

  describe('fetchMatchTimeline', () => {
    test('返回时间轴事件', async () => {
      const events = [{ event_id: 'e1', event_type: 'Pass', event_subtype: null, minute: 1, second: 0, player_id: 100, player_name: 'Messi', team_type: 'home' }];
      globalThis.fetch = vi.fn().mockResolvedValue({
        json: vi.fn().mockResolvedValue({ data: events }),
      });

      const result = await fetchMatchTimeline(1);
      expect(result.data).toHaveLength(1);
      expect(result.data[0].player_name).toBe('Messi');
    });
  });

  describe('fetchCollectionItems — OGC API Features 要素查询', () => {
    test('无参数时请求 /collections/:layerId/items', async () => {
      const collection = { type: 'FeatureCollection', features: [], numberReturned: 0 };
      globalThis.fetch = vi.fn().mockResolvedValue({
        json: vi.fn().mockResolvedValue(collection),
      });

      const result = await fetchCollectionItems('pitch');
      expect(result.type).toBe('FeatureCollection');

      const calls = (globalThis.fetch as any).mock.calls[0];
      expect(calls[0]).toBe('/api/v1/collections/pitch/items');
    });

    test('带 match_id 与 limit 参数并返回 GeoJSON 要素', async () => {
      const collection = {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            id: 1,
            geometry: { type: 'Point', coordinates: [60, 40] },
            properties: { player_name: 'Messi', team_type: 'home', pass_count: 30 },
          },
        ],
        numberReturned: 1,
      };
      globalThis.fetch = vi.fn().mockResolvedValue({
        json: vi.fn().mockResolvedValue(collection),
      });

      const result = await fetchCollectionItems('pass_network_nodes', { match_id: 3869685, limit: 1000 });
      expect(result.features).toHaveLength(1);
      expect(result.features[0].geometry.type).toBe('Point');
      expect(result.features[0].properties.pass_count).toBe(30);

      const calls = (globalThis.fetch as any).mock.calls[0];
      expect(calls[0]).toContain('/collections/pass_network_nodes/items');
      expect(calls[0]).toContain('match_id=3869685');
      expect(calls[0]).toContain('limit=1000');
    });

    test('支持 bbox / offset / event_uuid 参数', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        json: vi.fn().mockResolvedValue({ type: 'FeatureCollection', features: [] }),
      });

      await fetchCollectionItems('pass_network_edges', {
        match_id: 1,
        event_uuid: 'evt-001',
        bbox: '0,0,60,40',
        limit: 2,
        offset: 5,
      });

      const calls = (globalThis.fetch as any).mock.calls[0];
      expect(calls[0]).toContain('event_uuid=evt-001');
      expect(calls[0]).toContain('bbox=0%2C0%2C60%2C40');
      expect(calls[0]).toContain('offset=5');
    });

    test('fetch 失败应抛出异常', async () => {
      globalThis.fetch = vi.fn().mockRejectedValue(new Error('Network error'));
      await expect(fetchCollectionItems('pass_network_nodes', { match_id: 1 })).rejects.toThrow('Network error');
    });
  });

  describe('buildCollectionTileUrl / fetchCollectionTileJson — MVT 矢量瓦片', () => {
    test('无过滤参数时生成 z/x/y.mvt 路径', () => {
      expect(buildCollectionTileUrl('events', { z: 2, x: 1, y: 3 })).toBe(
        '/api/v1/collections/events/tiles/2/1/3.mvt'
      );
    });

    test('附加 match_id 与 event_uuid 查询参数', () => {
      const url = buildCollectionTileUrl('voronoi_cells', { z: 0, x: 0, y: 0 }, {
        match_id: 3869685,
        event_uuid: 'evt-001',
      });
      expect(url).toBe('/api/v1/collections/voronoi_cells/tiles/0/0/0.mvt?match_id=3869685&event_uuid=evt-001');
    });

    test('fetchCollectionTileJson 请求图层 TileJSON', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        json: vi.fn().mockResolvedValue({ tilejson: '3.0.0', bounds: [0, 0, 120, 80] }),
      });

      const result = await fetchCollectionTileJson('events');
      expect(result.tilejson).toBe('3.0.0');
      const calls = (globalThis.fetch as any).mock.calls[0];
      expect(calls[0]).toBe('/api/v1/collections/events/tiles');
    });
  });
});
