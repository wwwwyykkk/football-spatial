/**
 * 集成测试 — Matches API
 *
 * 测试模块: MatchController 所有端点
 * 组装方式: 自底向上 (pg mock → Repository → UseCase/Service → Controller → Express route)
 * 关注重点: 接口数据丢失、功能影响、全局数据结构、误差积累
 */
import { mockQuery, mockConnect, mockRelease, resetAllMocks } from '../../../__mocks__/pg';
import { app } from '../../../src/app';
import request from 'supertest';

const mockClient = { query: mockQuery, release: mockRelease };

function makeGeom(x: number, y: number) {
  return { x, y };
}

describe('Matches API 集成测试', () => {
  beforeEach(() => {
    resetAllMocks();
    mockConnect.mockResolvedValue(mockClient);
  });

  describe('GET /api/v1/matches', () => {
    test('200 — 正常返回比赛列表', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{
          match_id: 3869685, match_name: 'Barcelona vs Real Madrid',
          competition_name: 'La Liga', season_name: '2024/2025',
          match_date: '2024-12-01', match_time: '20:00',
          home_team_id: 1, home_score: 3, away_team_id: 2, away_score: 2,
          has_360_data: true, metadata: {
            home_team: { home_team_name: 'Barcelona' },
            away_team: { away_team_name: 'Real Madrid' },
          },
        }],
      });

      const res = await request(app).get('/api/v1/matches').query({ page: 1, limit: 10 });

      expect(res.status).toBe(200);
      expect(res.body.data).toBeInstanceOf(Array);
      expect(res.body.data[0].match_id).toBe(3869685);
      expect(res.body.data[0].home_team.name).toBe('Barcelona');
      expect(res.body.pagination).toEqual({ page: 1, limit: 10, total_items: 1 });
    });

    test('200 — 空比赛列表', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      const res = await request(app).get('/api/v1/matches');
      expect(res.status).toBe(200);
      expect(res.body.data).toEqual([]);
    });

    test('page/limit 使用默认值', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      const res = await request(app).get('/api/v1/matches');
      expect(res.body.pagination.page).toBe(1);
      expect(res.body.pagination.limit).toBe(20);
    });

    test('500 — 数据库错误', async () => {
      mockQuery.mockRejectedValueOnce(new Error('Query timeout'));
      const res = await request(app).get('/api/v1/matches');
      expect(res.status).toBe(500);
      expect(res.body.error).toContain('Query timeout');
    });
  });

  describe('GET /api/v1/matches/:id', () => {
    test('200 — 返回指定比赛', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{
          match_id: 3869685, competition_name: 'La Liga', season_name: '2024/2025',
          match_date: '2024-12-01', match_time: '20:00',
          home_team_id: 1, home_score: 3, away_team_id: 2, away_score: 2,
          has_360_data: true,
          metadata: { home_team: { home_team_name: 'Barcelona' }, away_team: { away_team_name: 'Real Madrid' } },
        }],
      });
      const res = await request(app).get('/api/v1/matches/3869685');
      expect(res.status).toBe(200);
      expect(res.body.data.home_team.name).toBe('Barcelona');
      expect(res.body.data.home_score).toBe(3);
    });

    test('404 — 比赛不存在', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      const res = await request(app).get('/api/v1/matches/999999');
      expect(res.status).toBe(404);
      expect(res.body.error).toBe('Match not found');
    });

    test('metadata 缺失时使用默认队名', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{
          match_id: 3869685, competition_name: 'La Liga', season_name: '2024/2025',
          match_date: '2024-12-01', match_time: '20:00',
          home_team_id: 1, home_score: 0, away_team_id: 2, away_score: 0,
          has_360_data: false, metadata: null,
        }],
      });
      const res = await request(app).get('/api/v1/matches/3869685');
      expect(res.status).toBe(200);
      expect(res.body.data.home_team.name).toBe('Home Team');
    });
  });

  describe('GET /api/v1/matches/:id/events', () => {
    test('200 — 返回全部事件', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{
          event_id: 'evt-001', event_index: 1, period: 1, event_type: 'Pass',
          minute: 1, second: 0, event_subtype: null, player_id: 100, team_id: 1,
          start_geom: makeGeom(50, 40), end_geom: makeGeom(70, 35),
          event_params: {}, timestamp: '00:01:00.000', position_name: null,
          related_event_id: null, possession_id: null, has_360_frame: false, visible_area: null,
        }, {
          event_id: 'evt-002', event_index: 2, period: 1, event_type: 'Shot',
          minute: 15, second: 30, event_subtype: 'Open Play', player_id: 200, team_id: 2,
          start_geom: makeGeom(80, 50), end_geom: makeGeom(88, 45),
          event_params: { shot_outcome: 'Goal' }, timestamp: '00:15:30.000', position_name: null,
          related_event_id: null, possession_id: null, has_360_frame: false, visible_area: null,
        }],
      });
      const res = await request(app).get('/api/v1/matches/3869685/events');
      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(2);
      expect(res.body.data[0].event_type).toBe('Pass');
      expect(res.body.data[0].position).toEqual({ x: 50, y: 40 });
      expect(res.body.data[0].end_position).toEqual({ x: 70, y: 35 });
    });

    test('200 — 按类型过滤事件', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{
          event_id: 'evt-001', event_index: 1, period: 1, event_type: 'Shot',
          minute: 15, second: 0, event_subtype: null, player_id: 100, team_id: 1,
          start_geom: makeGeom(80, 50), end_geom: makeGeom(88, 45),
          event_params: {}, timestamp: '00:15:00.000', position_name: null,
          related_event_id: null, possession_id: null, has_360_frame: false, visible_area: null,
        }],
      });
      const res = await request(app).get('/api/v1/matches/3869685/events').query({ type: 'Shot' });
      expect(res.status).toBe(200);
      expect(res.body.data[0].event_type).toBe('Shot');
    });

    test('500 — 数据库错误', async () => {
      mockQuery.mockRejectedValueOnce(new Error('Internal error'));
      const res = await request(app).get('/api/v1/matches/3869685/events');
      expect(res.status).toBe(500);
    });
  });

  describe('GET /api/v1/matches/:id/analysis', () => {
    test('200 — 返回比赛分析', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{
          match_id: 3869685, competition_name: 'La Liga', season_name: '2024/2025',
          match_date: '2024-12-01', match_time: '20:00',
          home_team_id: 1, home_score: 2, away_team_id: 2, away_score: 1,
          has_360_data: true, metadata: null,
        }],
      });
      mockQuery.mockResolvedValueOnce({
        rows: [
          { event_id: 'e1', event_index: 1, period: 1, event_type: 'Pass', minute: 1, second: 0, event_subtype: null, player_id: 100, team_id: 1, start_geom: makeGeom(50, 40), end_geom: makeGeom(70, 35), event_params: {}, timestamp: '00:01:00.000', position_name: null, related_event_id: null, possession_id: null, has_360_frame: false, visible_area: null },
          { event_id: 'e2', event_index: 2, period: 1, event_type: 'Shot', minute: 5, second: 0, event_subtype: null, player_id: 200, team_id: 2, start_geom: makeGeom(80, 50), end_geom: makeGeom(88, 45), event_params: { shot_outcome: 'Goal' }, timestamp: '00:05:00.000', position_name: null, related_event_id: null, possession_id: null, has_360_frame: false, visible_area: null },
        ],
      });
      const res = await request(app).get('/api/v1/matches/3869685/analysis');
      expect(res.status).toBe(200);
      expect(res.body.data.summary.totalEvents).toBe(2);
      expect(res.body.data.summary.shots).toBe(1);
      expect(res.body.data.summary.goals).toBe(1);
    });

    test('500 — 比赛不存在', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      const res = await request(app).get('/api/v1/matches/999999/analysis');
      expect(res.status).toBe(500);
    });
  });

  describe('GET /api/v1/matches/:id/timeline', () => {
    test('200 — 返回时间轴含坐标', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [
          { event_id: 'e1', event_index: 1, period: 1, event_type: 'Pass', minute: 1, second: 30, event_subtype: null, player_id: 100, team_id: 1, start_geom: makeGeom(50, 40), end_geom: makeGeom(70, 35), event_params: { player_name: 'Messi', team_type: 'home' }, timestamp: '00:01:30.000', position_name: null, related_event_id: null, possession_id: null, has_360_frame: false, visible_area: null },
          { event_id: 'e2', event_index: 2, period: 1, event_type: 'Shot', minute: 15, second: 0, event_subtype: 'Open Play', player_id: 200, team_id: 2, start_geom: makeGeom(80, 50), end_geom: makeGeom(88, 45), event_params: { player_name: 'Ronaldo', team_type: 'away' }, timestamp: '00:15:00.000', position_name: null, related_event_id: null, possession_id: null, has_360_frame: false, visible_area: null },
        ],
      });
      const res = await request(app).get('/api/v1/matches/3869685/timeline');
      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(2);
      expect(res.body.data[0].x).toBe(50);
      expect(res.body.data[0].y).toBe(40);
      expect(res.body.data[0].end_x).toBe(70);
      expect(res.body.data[0].end_y).toBe(35);
    });

    test('200 — Keep 类型被过滤', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [
          { event_id: 'e1', event_index: 1, period: 1, event_type: 'Keep', minute: 0, second: 0, event_subtype: null, player_id: 100, team_id: 1, start_geom: makeGeom(0, 0), end_geom: makeGeom(0, 0), event_params: {}, timestamp: '00:00:00.000', position_name: null, related_event_id: null, possession_id: null, has_360_frame: false, visible_area: null },
          { event_id: 'e2', event_index: 2, period: 1, event_type: 'Pass', minute: 1, second: 0, event_subtype: null, player_id: 101, team_id: 1, start_geom: makeGeom(50, 40), end_geom: makeGeom(70, 35), event_params: {}, timestamp: '00:01:00.000', position_name: null, related_event_id: null, possession_id: null, has_360_frame: false, visible_area: null },
        ],
      });
      const res = await request(app).get('/api/v1/matches/3869685/timeline');
      expect(res.body.data).toHaveLength(1);
    });

    test('200 — 按时间排序', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [
          { event_id: 'e2', event_index: 2, period: 1, event_type: 'Shot', minute: 15, second: 0, event_subtype: null, player_id: 200, team_id: 2, start_geom: makeGeom(80, 50), end_geom: makeGeom(88, 45), event_params: {}, timestamp: '00:15:00.000', position_name: null, related_event_id: null, possession_id: null, has_360_frame: false, visible_area: null },
          { event_id: 'e1', event_index: 1, period: 1, event_type: 'Pass', minute: 1, second: 0, event_subtype: null, player_id: 100, team_id: 1, start_geom: makeGeom(50, 40), end_geom: makeGeom(70, 35), event_params: {}, timestamp: '00:01:00.000', position_name: null, related_event_id: null, possession_id: null, has_360_frame: false, visible_area: null },
        ],
      });
      const res = await request(app).get('/api/v1/matches/3869685/timeline');
      expect(res.body.data[0].minute).toBe(1);
    });
  });

  describe('GET /api/v1/matches/:id/player-positions', () => {
    test('200 — 返回球员位置', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [
          { player_id: '100', player_name: 'Messi', x: 50.5, y: 60.2, team_type: 'home', is_keeper: false },
          { player_id: '200', player_name: 'Ronaldo', x: 30.1, y: 40.5, team_type: 'away', is_keeper: false },
        ],
      });
      const res = await request(app).get('/api/v1/matches/3869685/player-positions');
      expect(res.status).toBe(200);
      expect(res.body.data[0].player_name).toBe('Messi');
      expect(res.body.data[0].x).toBe(50.5);
    });

    test('200 — 带 eventUuid 过滤', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{ player_id: '100', player_name: 'Messi', x: 50, y: 60, team_type: 'home', is_keeper: false }],
      });
      const res = await request(app).get('/api/v1/matches/3869685/player-positions').query({ event_uuid: 'evt-001' });
      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
    });
  });
});
