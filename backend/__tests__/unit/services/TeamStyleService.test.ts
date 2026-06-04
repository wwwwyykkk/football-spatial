/**
 * TeamStyleService 白盒单元测试
 * 覆盖: analyzeTeamStyle, compareTeams
 */

import { mockPool, mockQuery, resetAllMocks } from '../../../__mocks__/pg';
import { TeamStyleService } from '../../../src/services/TeamStyleService';

describe('TeamStyleService 白盒单元测试', () => {
  let service: TeamStyleService;

  beforeEach(() => {
    resetAllMocks();
    service = new TeamStyleService();
  });

  describe('analyzeTeamStyle — 判定覆盖', () => {

    test('有完整数据返回6轴指标和archetype', async () => {
      // 模拟4个SQL查询依次返回
      mockQuery
        .mockResolvedValueOnce({ rows: [{ team_name: 'Argentina' }] })
        .mockResolvedValueOnce({
          rows: [{
            total_passes: '600', pass_success_rate: '85', avg_pass_length: '18',
            total_pressures: '200', total_carries: '150', cross_count: '25',
            long_ball_count: '80', dribble_count: '60', foul_count: '15'
          }]
        })
        .mockResolvedValueOnce({
          rows: [{ avg_defensive_distance: '35', possession_pct: '55' }]
        })
        .mockResolvedValueOnce({ rows: [{ transition_speed: '12' }] });

      const result = await service.analyzeTeamStyle(779, 3869685);

      expect(result.teamId).toBe(779);
      expect(result.teamName).toBe('Argentina');
      expect(result.possession).toBeGreaterThan(0);
      expect(result.directness).toBeGreaterThan(0);
      expect(result.pressing).toBeGreaterThan(0);
      expect(result.archetype).toBeDefined();
      expect(result.confidence).toBeGreaterThan(0);
    });

    test('无匹配数据时返回默认值', async () => {
      mockQuery
        .mockResolvedValueOnce({ rows: [{ team_name: 'Unknown' }] })
        .mockResolvedValueOnce({ rows: [{}] })
        .mockResolvedValueOnce({ rows: [{}] })
        .mockResolvedValueOnce({ rows: [{}] });

      const result = await service.analyzeTeamStyle(779);

      expect(result.teamId).toBe(779);
      expect(result.possession).toBe(0);
      expect(result.archetype).toBe('均衡型');
    });

    test('matchId未指定时查询最近比赛', async () => {
      mockQuery
        .mockResolvedValueOnce({ rows: [{ team_name: 'France' }] })
        .mockResolvedValueOnce({
          rows: [{
            total_passes: '400', pass_success_rate: '80', avg_pass_length: '22',
            total_pressures: '150', total_carries: '100', cross_count: '30',
            long_ball_count: '60', dribble_count: '70', foul_count: '20'
          }]
        })
        .mockResolvedValueOnce({ rows: [{ avg_defensive_distance: '40', possession_pct: '45' }] })
        .mockResolvedValueOnce({ rows: [{ transition_speed: '8' }] });

      const result = await service.analyzeTeamStyle(771);

      expect(result.teamId).toBe(771);
      expect(result.teamName).toBe('France');
      expect(result.archetype).toBeDefined();
    });
  });

  describe('compareTeams — 判定覆盖', () => {

    test('两支球队比较返回差异', async () => {
      // Team A
      mockQuery.mockResolvedValueOnce({ rows: [{ team_name: 'Argentina' }] });
      mockQuery.mockResolvedValueOnce({
        rows: [{ total_passes: '600', pass_success_rate: '85', avg_pass_length: '18',
          total_pressures: '200', total_carries: '150', cross_count: '25',
          long_ball_count: '80', dribble_count: '60', foul_count: '15' }]
      });
      mockQuery.mockResolvedValueOnce({ rows: [{ avg_defensive_distance: '35', possession_pct: '55' }] });
      mockQuery.mockResolvedValueOnce({ rows: [{ transition_speed: '12' }] });

      // Team B
      mockQuery.mockResolvedValueOnce({ rows: [{ team_name: 'France' }] });
      mockQuery.mockResolvedValueOnce({
        rows: [{ total_passes: '400', pass_success_rate: '75', avg_pass_length: '22',
          total_pressures: '150', total_carries: '100', cross_count: '30',
          long_ball_count: '90', dribble_count: '80', foul_count: '20' }]
      });
      mockQuery.mockResolvedValueOnce({ rows: [{ avg_defensive_distance: '40', possession_pct: '45' }] });
      mockQuery.mockResolvedValueOnce({ rows: [{ transition_speed: '8' }] });

      const result = await service.compareTeams(779, 771);

      expect(result.teamA).toBeDefined();
      expect(result.teamB).toBeDefined();
      expect(result.differences).toBeDefined();
      expect(Object.keys(result.differences).length).toBeGreaterThan(0);
    });
  });
});
