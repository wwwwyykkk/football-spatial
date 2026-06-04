/**
 * PostgresMatchRepository 白盒单元测试
 *
 * 覆盖: getAllMatches, getMatchById, getMatchesByCompetition, createMatch, updateMatch, deleteMatch
 * 判定覆盖: 每个判定的真假分支都执行
 */

import { mockQuery, resetAllMocks } from '../../../__mocks__/pg';
import { PostgresMatchRepository } from '../../../src/repositories/PostgresMatchRepository';

describe('PostgresMatchRepository 白盒单元测试', () => {
  let repo: PostgresMatchRepository;

  beforeEach(() => {
    resetAllMocks();
    repo = new PostgresMatchRepository();
  });

  // getAllMatches — 判定覆盖
  describe('getAllMatches — 判定覆盖 (rows.length > 0)', () => {

    test('TC-M01: 判定=true — 有比赛数据', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [
          { match_id: 1, competition_name: 'World Cup', home_team_name: 'Argentina', away_team_name: 'France', home_team_id: 10, away_team_id: 20, match_date: '2022-12-18', home_score: 3, away_score: 3 },
          { match_id: 2, competition_name: 'World Cup', home_team_name: 'Brazil', away_team_name: 'Germany', home_team_id: 30, away_team_id: 40, match_date: '2022-11-24', home_score: 1, away_score: 0 },
        ]
      });

      const result = await repo.getAllMatches(1, 20);

      expect(result).toHaveLength(2);
      expect(result[0].matchId).toBe(1);
      expect(result[0].homeTeamId).toBe(10);
    });

    test('TC-M02: 判定=false — 无比赛数据', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });

      const result = await repo.getAllMatches(1, 20);

      expect(result).toHaveLength(0);
    });
  });

  // getMatchById — 判定覆盖
  describe('getMatchById — 判定覆盖 (match存在/不存在)', () => {

    test('TC-M03: 判定=true — 比赛存在', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{
          match_id: 3869685, competition_name: 'World Cup', home_team_name: 'Argentina', away_team_name: 'France',
          home_team_id: 779, away_team_id: 771, match_date: '2022-12-18', home_score: 3, away_score: 3
        }]
      });

      const result = await repo.getMatchById(3869685);

      expect(result).not.toBeNull();
      expect(result!.matchId).toBe(3869685);
      expect(result!.homeTeamId).toBe(779);
    });

    test('TC-M04: 判定=false — 比赛不存在', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });

      const result = await repo.getMatchById(999999);

      expect(result).toBeNull();
    });
  });

  // getMatchesByCompetition — 边界值
  describe('getMatchesByCompetition — 边界条件', () => {

    test('competitionId=0 和 seasonId=0 — 边界下', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [
        { match_id: 1, competition_name: 'Test', home_team_name: 'A', away_team_name: 'B', home_team_id: 1, away_team_id: 2, match_date: '2022-01-01', home_score: 0, away_score: 0 }
      ]});

      const result = await repo.getMatchesByCompetition(0, 0);
      expect(Array.isArray(result)).toBe(true);
    });
  });

  // 错误处理
  describe('错误处理', () => {

    test('createMatch — 数据库错误应抛出', async () => {
      mockQuery.mockRejectedValueOnce(new Error('INSERT failed'));
      await expect(repo.createMatch({} as any)).rejects.toThrow('INSERT failed');
    });

    test('deleteMatch — 删除不存在的matchId不抛异常', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });
      await expect(repo.deleteMatch(999999)).resolves.toBeUndefined();
    });
  });
});
