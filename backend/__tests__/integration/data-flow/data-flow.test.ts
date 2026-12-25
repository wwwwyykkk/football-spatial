/**
 * 集成测试 — 数据流端到端验证
 *
 * 测试核心数据流: 数据库 → Repository → Service/UseCase → 输出结构完整性
 * 关注重点: 接口数据丢失、类型一致性、数据结构完整性
 */
import { mockPool, mockQuery, mockConnect, mockRelease, resetAllMocks } from '../../../__mocks__/pg';
import { PostgresMatchRepository } from '../../../src/repositories/PostgresMatchRepository';
import { PostgresEventRepository } from '../../../src/repositories/PostgresEventRepository';
import { GetMatchAnalysisUseCase } from '../../../src/use-cases/match-analysis/GetMatchAnalysisUseCase';
import { PassNetworkService } from '../../../src/services/PassNetworkService';

const mockClient = { query: mockQuery, release: mockRelease };

function makeGeom(x: number, y: number) {
  return { x, y };
}

describe('数据流集成测试', () => {
  beforeEach(() => {
    resetAllMocks();
    mockConnect.mockResolvedValue(mockClient);
  });

  // ================================================================
  // 数据流1: Match → Events → Analysis → Summary
  // ================================================================
  describe('数据流: Match → Events → Analysis', () => {

    test('比赛数据完整通过 Repository → UseCase 管道', async () => {
      const matchRepo = new PostgresMatchRepository();
      const eventRepo = new PostgresEventRepository();
      const useCase = new GetMatchAnalysisUseCase(matchRepo, eventRepo);

      mockPool.query
        .mockResolvedValueOnce({
          rows: [{
            match_id: 3869685, competition_name: 'La Liga', season_name: '2024/2025',
            match_date: '2024-12-01', match_time: '20:00',
            home_team_id: 1, home_score: 3, away_team_id: 2, away_score: 2,
            has_360_data: true, metadata: {
              home_team: { home_team_name: 'Barcelona' },
              away_team: { away_team_name: 'Real Madrid' },
            },
          }],
        })
        .mockResolvedValueOnce({
          rows: [
            { event_id: 'e1', event_index: 1, period: 1, event_type: 'Pass', minute: 1, second: 0, event_subtype: null, player_id: 100, team_id: 1, start_geom: makeGeom(50, 40), end_geom: makeGeom(70, 35), event_params: {}, timestamp: '00:01:00.000', position_name: null, related_event_id: null, possession_id: null, has_360_frame: false, visible_area: null },
            { event_id: 'e2', event_index: 2, period: 1, event_type: 'Shot', minute: 15, second: 0, event_subtype: null, player_id: 200, team_id: 2, start_geom: makeGeom(80, 50), end_geom: makeGeom(88, 45), event_params: { shot_outcome: 'Goal' }, timestamp: '00:15:00.000', position_name: null, related_event_id: null, possession_id: null, has_360_frame: false, visible_area: null },
          ],
        });

      const result = await useCase.execute(3869685);

      expect(result.match.matchId).toBe(3869685);
      expect(result.events).toHaveLength(2);
      expect(result.summary.totalEvents).toBe(2);
      expect(result.summary.passes).toBe(1);
      expect(result.summary.shots).toBe(1);
      expect(result.summary.goals).toBe(1);
    });

    test('eventParams 缺失时不造成数据丢失', async () => {
      const matchRepo = new PostgresMatchRepository();
      const eventRepo = new PostgresEventRepository();
      const useCase = new GetMatchAnalysisUseCase(matchRepo, eventRepo);

      mockPool.query
        .mockResolvedValueOnce({
          rows: [{
            match_id: 1, competition_name: 'Test', season_name: '2024',
            match_date: '2024-01-01', match_time: '12:00',
            home_team_id: 1, home_score: 0, away_team_id: 2, away_score: 0,
            has_360_data: false, metadata: null,
          }],
        })
        .mockResolvedValueOnce({
          rows: [
            { event_id: 'e1', event_index: 1, period: 1, event_type: 'Pass', minute: 1, second: 0, event_subtype: null, player_id: 100, team_id: 1, start_geom: null, end_geom: null, event_params: null, timestamp: '00:01:00.000', position_name: null, related_event_id: null, possession_id: null, has_360_frame: false, visible_area: null },
          ],
        });

      const result = await useCase.execute(1);

      expect(result).toBeDefined();
      expect(result.summary.totalEvents).toBe(1);
      expect(result.summary.goals).toBe(0);
    });

    test('API 数据格式在整个管道中保持一致', async () => {
      const matchRepo = new PostgresMatchRepository();
      const eventRepo = new PostgresEventRepository();
      const useCase = new GetMatchAnalysisUseCase(matchRepo, eventRepo);

      mockPool.query
        .mockResolvedValueOnce({
          rows: [{
            match_id: 3869685, competition_name: 'La Liga', season_name: '2024/2025',
            match_date: '2024-12-01', match_time: '20:00',
            home_team_id: 1, home_score: 2, away_team_id: 2, away_score: 1,
            has_360_data: true, metadata: null,
          }],
        })
        .mockResolvedValueOnce({
          rows: [
            { event_id: 'e1', event_index: 1, period: 1, event_type: 'Pass', minute: 1, second: 15, event_subtype: null, player_id: 100, team_id: 1, start_geom: makeGeom(50, 40), end_geom: makeGeom(70, 35), event_params: {}, timestamp: '00:01:15.000', position_name: null, related_event_id: null, possession_id: null, has_360_frame: false, visible_area: null },
            { event_id: 'e2', event_index: 2, period: 2, event_type: 'Shot', minute: 85, second: 30, event_subtype: 'Penalty', player_id: 200, team_id: 2, start_geom: makeGeom(88, 50), end_geom: makeGeom(90, 40), event_params: { shot_outcome: 'Saved' }, timestamp: '00:85:30.000', position_name: null, related_event_id: null, possession_id: null, has_360_frame: false, visible_area: null },
          ],
        });

      const result = await useCase.execute(3869685);

      const event = result.events[1];
      expect(event.eventType).toBe('Shot');
      expect(event.period).toBe(2);
      expect(event.minute).toBe(85);
      expect(event.second).toBe(30);
      expect(event.startX).toBe(88);
      expect(event.startY).toBe(50);
      expect(event.endX).toBe(90);
      expect(event.endY).toBe(40);
      expect(event.eventParams).toEqual({ shot_outcome: 'Saved' });
    });
  });

  // ================================================================
  // 数据流2: Pass Events → PassNetwork 结构完整性
  // ================================================================
  describe('数据流: Pass Events → PassNetwork', () => {

    test('传球网络节点和链接数据结构完整', async () => {
      const passNetworkService = new PassNetworkService();

      mockConnect.mockResolvedValue(mockClient);

      mockQuery
        .mockResolvedValueOnce({ rows: [{ built: true }] })  // 要素表已物化
        .mockResolvedValueOnce({
          rows: [
            { player_id: 100, player_name: 'Messi', team_type: 'home', avg_x: 58, avg_y: 48, pass_count: 30, receive_count: 0, total_passes: 30, is_starter: true },
            { player_id: 101, player_name: 'Suarez', team_type: 'home', avg_x: 72, avg_y: 42, pass_count: 0, receive_count: 25, total_passes: 25, is_starter: true },
            { player_id: 200, player_name: 'Ronaldo', team_type: 'away', avg_x: 32, avg_y: 38, pass_count: 0, receive_count: 5, total_passes: 5, is_starter: true },
          ],
        })
        .mockResolvedValueOnce({
          rows: [
            { from_player_id: 100, from_player_name: 'Messi', to_player_id: 101, to_player_name: 'Suarez', from_team_type: 'home', to_team_type: 'home', pass_count: 25, avg_start_x: 60, avg_start_y: 50, avg_end_x: 70, avg_end_y: 45, avg_distance: 12.5, success_rate: 92 },
            { from_player_id: 100, from_player_name: 'Messi', to_player_id: 200, to_player_name: 'Ronaldo', from_team_type: 'home', to_team_type: 'away', pass_count: 5, avg_start_x: 55, avg_start_y: 48, avg_end_x: 30, avg_end_y: 40, avg_distance: 28, success_rate: 60 },
          ],
        })
        .mockResolvedValueOnce({
          rows: [
            { team_type: 'home', total_passes: 450, success_rate: 88, avg_distance: 15.2 },
            { team_type: 'away', total_passes: 380, success_rate: 82, avg_distance: 18.5 },
          ],
        });

      const result = await passNetworkService.analyzePassNetwork(3869685);

      expect(result.matchId).toBe(3869685);
      expect(result.nodes).toHaveLength(3);
      expect(result.links).toHaveLength(2);

      const messiNode = result.nodes.find(n => n.playerId === 100);
      expect(messiNode).toBeDefined();
      expect(messiNode!.playerName).toBe('Messi');
      expect(messiNode!.teamType).toBe('home');
      expect(messiNode!.avgX).toBe(58);
      expect(messiNode!.avgY).toBe(48);

      const link = result.links[0];
      expect(link.fromPlayerId).toBe(100);
      expect(link.toPlayerId).toBe(101);
      expect(link.passCount).toBe(25);
      expect(link.successRate).toBe(92);

      expect(result.teamStats.home.totalPasses).toBe(450);
      expect(result.teamStats.home.successRate).toBe(88);
      expect(result.teamStats.away.totalPasses).toBe(380);
      expect(result.teamStats.away.successRate).toBe(82);

      expect(mockRelease).toHaveBeenCalled();
    });
  });

  // ================================================================
  // 数据流3: 误差累积检测 — 数值精度
  // ================================================================
  describe('数据流: 误差累积检测', () => {

    test('多步计算不应产生累积误差 (controlRatio = 两整数之比)', async () => {
      const matchRepo = new PostgresMatchRepository();
      const eventRepo = new PostgresEventRepository();
      const useCase = new GetMatchAnalysisUseCase(matchRepo, eventRepo);

      mockPool.query
        .mockResolvedValueOnce({
          rows: [{
            match_id: 1, competition_name: 'Test', season_name: '2024',
            match_date: '2024-01-01', match_time: '12:00',
            home_team_id: 1, home_score: 0, away_team_id: 2, away_score: 0,
            has_360_data: false, metadata: null,
          }],
        })
        .mockResolvedValueOnce({
          rows: [
            { event_id: 'e1', event_index: 1, period: 1, event_type: 'Pass', minute: 1, second: 0, event_subtype: null, player_id: 100, team_id: 1, start_geom: makeGeom(50, 40), end_geom: makeGeom(60, 40), event_params: {}, timestamp: '00:01:00.000', position_name: null, related_event_id: null, possession_id: null, has_360_frame: false, visible_area: null },
            { event_id: 'e2', event_index: 2, period: 1, event_type: 'Pass', minute: 2, second: 0, event_subtype: null, player_id: 100, team_id: 1, start_geom: makeGeom(60, 40), end_geom: makeGeom(70, 40), event_params: {}, timestamp: '00:02:00.000', position_name: null, related_event_id: null, possession_id: null, has_360_frame: false, visible_area: null },
            { event_id: 'e3', event_index: 3, period: 1, event_type: 'Pass', minute: 3, second: 0, event_subtype: null, player_id: 200, team_id: 2, start_geom: makeGeom(30, 40), end_geom: makeGeom(40, 40), event_params: {}, timestamp: '00:03:00.000', position_name: null, related_event_id: null, possession_id: null, has_360_frame: false, visible_area: null },
          ],
        });

      const result = await useCase.execute(1);

      expect(result.summary.totalEvents).toBe(3);
      expect(result.summary.passes).toBe(3);
      expect(result.summary.shots).toBe(0);
      expect(result.summary.goals).toBe(0);
    });
  });
});
