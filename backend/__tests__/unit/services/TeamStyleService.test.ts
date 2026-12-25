/**
 * TeamStyleService 白盒单元测试
 * 覆盖: analyzeTeamStyle, compareTeams
 */

import { mockPool, mockQuery, resetAllMocks } from '../../../__mocks__/pg';
import { TeamStyleService } from '../../../src/services/TeamStyleService';

function mockTeamQueries(
  teamName: string,
  events: { total_events: string; passes: string; shots: string; pressures: string; recoveries: string },
  passes: { total_passes: string; avg_pass_length: string | null; progressive_passes_ratio: string | null },
  positions: { avg_x: string | null; stddev_x: string | null }
) {
  mockQuery
    .mockResolvedValueOnce({ rows: [events] })
    .mockResolvedValueOnce({ rows: [passes] })
    .mockResolvedValueOnce({ rows: [positions] })
    .mockResolvedValueOnce({ rows: [{ team_name: teamName }] });
}

describe('TeamStyleService 白盒单元测试', () => {
  let service: TeamStyleService;

  beforeEach(() => {
    resetAllMocks();
    service = new TeamStyleService();
  });

  describe('analyzeTeamStyle — 判定覆盖', () => {

    test('有完整数据返回6轴指标和archetype', async () => {
      mockTeamQueries(
        'Argentina',
        { total_events: '800', passes: '600', shots: '20', pressures: '200', recoveries: '80' },
        { total_passes: '600', avg_pass_length: '28', progressive_passes_ratio: '0.25' },
        { avg_x: '55', stddev_x: '18' }
      );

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
      mockTeamQueries(
        'Unknown',
        { total_events: '0', passes: '0', shots: '0', pressures: '0', recoveries: '0' },
        { total_passes: '0', avg_pass_length: null, progressive_passes_ratio: null },
        { avg_x: null, stddev_x: null }
      );

      const result = await service.analyzeTeamStyle(779);

      expect(result.teamId).toBe(779);
      expect(result.possession).toBe(0);
      expect(result.archetype).toBe('均衡型');
    });

    test('matchId未指定时查询最近比赛', async () => {
      mockTeamQueries(
        'France',
        { total_events: '600', passes: '400', shots: '12', pressures: '150', recoveries: '60' },
        { total_passes: '400', avg_pass_length: '22', progressive_passes_ratio: '0.2' },
        { avg_x: '50', stddev_x: '15' }
      );

      const result = await service.analyzeTeamStyle(771);

      expect(result.teamId).toBe(771);
      expect(result.teamName).toBe('France');
      expect(result.archetype).toBeDefined();
    });
  });

  describe('compareTeams — 判定覆盖', () => {

    test('两支球队比较返回差异', async () => {
      mockTeamQueries(
        'Argentina',
        { total_events: '800', passes: '600', shots: '20', pressures: '200', recoveries: '80' },
        { total_passes: '600', avg_pass_length: '28', progressive_passes_ratio: '0.25' },
        { avg_x: '55', stddev_x: '18' }
      );
      mockTeamQueries(
        'France',
        { total_events: '700', passes: '420', shots: '15', pressures: '150', recoveries: '70' },
        { total_passes: '420', avg_pass_length: '22', progressive_passes_ratio: '0.15' },
        { avg_x: '52', stddev_x: '16' }
      );

      const result = await service.compareTeams(779, 771);

      expect(result.teamA.teamName).toBe('Argentina');
      expect(result.teamB.teamName).toBe('France');
      expect(Object.keys(result.differences).length).toBe(6);
      expect(typeof result.differences.possession).toBe('number');
    });
  });
});
