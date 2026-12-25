/**
 * 集成测试 — Spatial API
 *
 * 测试模块: SpatialController 所有端点
 * 关注重点: HTTP 状态码、错误响应格式、参数校验
 * 深层业务逻辑由单元测试覆盖 (PassNetworkService/SpatialCalculationService)
 */
import { mockQuery, mockConnect, mockRelease, resetAllMocks } from '../../../__mocks__/pg';
import { app } from '../../../src/app';
import request from 'supertest';

const mockClient = { query: mockQuery, release: mockRelease };

describe('Spatial API 集成测试', () => {
  beforeEach(() => {
    resetAllMocks();
    mockConnect.mockResolvedValue(mockClient);
  });

  describe('GET /api/v1/matches/:id/voronoi', () => {
    test('400 — event_uuid 缺失', async () => {
      const res = await request(app).get('/api/v1/matches/3869685/voronoi');
      expect(res.status).toBe(400);
      expect(res.body.error).toContain('event_uuid');
    });

    test('500 — 数据库错误', async () => {
      mockQuery.mockRejectedValueOnce(new Error('DB Error'));
      const res = await request(app).get('/api/v1/matches/3869685/voronoi').query({ event_uuid: 'evt-001' });
      expect(res.status).toBe(500);
      expect(res.body.error).toContain('DB Error');
    });
  });

  describe('GET /api/v1/matches/:id/pitch-control', () => {
    test('501 — 真实模型未接入，不再返回伪控制网格', async () => {
      const res = await request(app).get('/api/v1/matches/3869685/pitch-control');
      expect(res.status).toBe(501);
      expect(res.body.error).toContain('pitch-control model not implemented');
    });
  });

  describe('GET /api/v1/matches/:id/heatmap', () => {
    test('400 — team 参数非法', async () => {
      const res = await request(app).get('/api/v1/matches/3869685/heatmap').query({ team: 'invalid' });
      expect(res.status).toBe(400);
      expect(res.body.error).toContain('team must be home or away');
    });

    test('200 — 返回 80×120 热力矩阵', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{ x: 30, y: 40, cnt: 2 }],
      });
      const res = await request(app).get('/api/v1/matches/3869685/heatmap').query({ team: 'home' });
      expect(res.status).toBe(200);
      expect(res.body.data.heatmap).toHaveLength(80);
      expect(res.body.data.heatmap[40][30]).toBeCloseTo(1, 5);
    });

    test('500 — 数据库错误', async () => {
      mockQuery.mockRejectedValueOnce(new Error('Heatmap error'));
      const res = await request(app).get('/api/v1/matches/3869685/heatmap');
      expect(res.status).toBe(500);
    });
  });

  describe('GET /api/v1/matches/:id/spatial-metrics', () => {
    test('500 — 数据库错误', async () => {
      mockConnect.mockRejectedValue(new Error('Connection failed'));
      const res = await request(app).get('/api/v1/matches/3869685/spatial-metrics');
      expect(res.status).toBe(500);
    });
  });

  describe('GET /api/v1/matches/:id/passing-network', () => {
    test('500 — 数据库错误', async () => {
      mockConnect.mockRejectedValue(new Error('Pass query failed'));
      const res = await request(app).get('/api/v1/matches/3869685/passing-network');
      expect(res.status).toBe(500);
    });
  });
});
