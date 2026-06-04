/**
 * 集成测试 — Teams API
 *
 * 测试模块: TeamController 所有端点
 * 关注重点: HTTP 状态码、参数校验、错误响应格式
 * 深层业务逻辑由单元测试覆盖 (TeamStyleService)
 */
import { mockQuery, mockConnect, mockRelease, resetAllMocks } from '../../../__mocks__/pg';
import { app } from '../../../src/app';
import request from 'supertest';

const mockClient = { query: mockQuery, release: mockRelease };

describe('Teams API 集成测试', () => {
  beforeEach(() => {
    resetAllMocks();
    mockConnect.mockResolvedValue(mockClient);
  });

  describe('GET /api/v1/teams/:id/style-dna', () => {
    test('500 — 数据库错误', async () => {
      mockQuery.mockRejectedValueOnce(new Error('Style query failed'));
      const res = await request(app).get('/api/v1/teams/1/style-dna');
      expect(res.status).toBe(500);
      expect(res.body.error).toContain('Style query failed');
    });
  });

  describe('GET /api/v1/teams/compare', () => {
    test('400 — team_a 缺失', async () => {
      const res = await request(app).get('/api/v1/teams/compare')
        .query({ team_a: 1 });
      expect(res.status).toBe(400);
      expect(res.body.error).toContain('team_a and team_b');
    });

    test('400 — team_b 缺失', async () => {
      const res = await request(app).get('/api/v1/teams/compare')
        .query({ team_b: 2 });
      expect(res.status).toBe(400);
      expect(res.body.error).toContain('team_a and team_b');
    });

    test('500 — 数据库错误', async () => {
      mockQuery.mockRejectedValueOnce(new Error('Compare query failed'));
      const res = await request(app).get('/api/v1/teams/compare')
        .query({ team_a: 1, team_b: 2 });
      expect(res.status).toBe(500);
    });
  });
});
