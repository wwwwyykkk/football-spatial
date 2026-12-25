/**
 * 黑盒确认测试 — 边界值分析
 *
 * 测试方法: 边界值分析法
 * 原则:
 *   - 输入值范围选边界值和刚超过边界值的数据
 *   - 选最大最小及加/减1
 *   - 有序集合选首尾元素
 *
 * 被测模块: GetMatchAnalysisUseCase, CalculateVoronoiUseCase
 */
import { GetMatchAnalysisUseCase } from '../../src/use-cases/match-analysis/GetMatchAnalysisUseCase';
import { CalculateVoronoiUseCase } from '../../src/use-cases/spatial-analysis/CalculateVoronoiUseCase';
import { IMatchRepository } from '../../src/interfaces/repositories/IMatchRepository';
import { IEventRepository } from '../../src/interfaces/repositories/IEventRepository';
import { ISpatialRepository } from '../../src/interfaces/repositories/ISpatialRepository';
import { Match } from '../../src/domain/entities/Match';
import { Event } from '../../src/domain/entities/Event';
import { VoronoiCell } from '../../src/domain/value-objects/VoronoiCell';

function createEventData(eventId: string, matchId: number, eventIndex: number, type: string, minute: number, startX: number, startY: number, endX: number, endY: number, eventParams?: any): Event {
  return new Event(eventId, matchId, eventIndex, 1, '00:01:00.000', minute, 0, type, undefined, 100 + eventIndex, 1, undefined, startX, startY, endX, endY, eventParams ?? {}, undefined, undefined, false);
}

function createCell(overrides: any = {}): VoronoiCell {
  return new VoronoiCell(
    overrides.playerId ?? 100, overrides.playerName ?? 'Player',
    overrides.teamType ?? 'home', overrides.area ?? 500,
    [[[0, 0], [60, 0], [60, 80], [0, 80], [0, 0]]]
  );
}

function createMatch(matchId: number): Match {
  return new Match(matchId, 11, 'La Liga', 1, '2024/2025', new Date('2024-12-01'), '20:00', 1, 2, 0, 0, 'Camp Nou', 'Referee', 120, 80, false);
}

// ================================================================
// matchId 边界值分析
// 有效域: [0, 2147483647] (INT32)
// 边界点: 0, 1, 2147483646, 2147483647
// 刚超过边界: -1
// ================================================================

describe('黑盒 — 边界值分析', () => {

  describe('matchId 输入边界值', () => {

    function createRepos() {
      const mr = { getAllMatches: jest.fn(), getMatchById: jest.fn(), getMatchesByCompetition: jest.fn(), createMatch: jest.fn(), updateMatch: jest.fn(), deleteMatch: jest.fn() };
      const er = { getEventsByMatch: jest.fn(), getEventsByType: jest.fn(), getEventById: jest.fn(), createEvent: jest.fn(), bulkCreateEvents: jest.fn(), getPlayerPositions: jest.fn() };
      return { mr, er };
    }

    test('matchId=0 (下边界最小值)', async () => {
      const { mr, er } = createRepos();
      mr.getMatchById.mockResolvedValue(createMatch(0));
      er.getEventsByMatch.mockResolvedValue([]);
      const uc = new GetMatchAnalysisUseCase(mr, er);
      const result = await uc.execute(0);
      expect(result.match.matchId).toBe(0);
    });

    test('matchId=1 (下边界+1)', async () => {
      const { mr, er } = createRepos();
      mr.getMatchById.mockResolvedValue(createMatch(1));
      er.getEventsByMatch.mockResolvedValue([]);
      const uc = new GetMatchAnalysisUseCase(mr, er);
      const result = await uc.execute(1);
      expect(result.match.matchId).toBe(1);
    });

    test('matchId=2147483646 (上边界-1)', async () => {
      const { mr, er } = createRepos();
      mr.getMatchById.mockResolvedValue(createMatch(2147483646));
      er.getEventsByMatch.mockResolvedValue([]);
      const uc = new GetMatchAnalysisUseCase(mr, er);
      const result = await uc.execute(2147483646);
      expect(result.match.matchId).toBe(2147483646);
    });

    test('matchId=2147483647 (上边界 INT32_MAX)', async () => {
      const { mr, er } = createRepos();
      mr.getMatchById.mockResolvedValue(createMatch(2147483647));
      er.getEventsByMatch.mockResolvedValue([]);
      const uc = new GetMatchAnalysisUseCase(mr, er);
      const result = await uc.execute(2147483647);
      expect(result.match.matchId).toBe(2147483647);
    });

    test('matchId=-1 (刚超过下边界)', async () => {
      const { mr, er } = createRepos();
      mr.getMatchById.mockResolvedValue(null);
      const uc = new GetMatchAnalysisUseCase(mr, er);
      await expect(uc.execute(-1)).rejects.toThrow('Match not found');
    });

    test('matchId=1000 (正常值)', async () => {
      const { mr, er } = createRepos();
      mr.getMatchById.mockResolvedValue(createMatch(1000));
      er.getEventsByMatch.mockResolvedValue([]);
      const uc = new GetMatchAnalysisUseCase(mr, er);
      const result = await uc.execute(1000);
      expect(result.match.matchId).toBe(1000);
    });
  });

  // ================================================================
  // 事件数量边界值
  // 有效域: [0, ∞)
  // 边界点: 0, 1
  // ================================================================

  describe('events 数量边界值', () => {

    function createRepos() {
      const mr = { getAllMatches: jest.fn(), getMatchById: jest.fn(), getMatchesByCompetition: jest.fn(), createMatch: jest.fn(), updateMatch: jest.fn(), deleteMatch: jest.fn() };
      const er = { getEventsByMatch: jest.fn(), getEventsByType: jest.fn(), getEventById: jest.fn(), createEvent: jest.fn(), bulkCreateEvents: jest.fn(), getPlayerPositions: jest.fn() };
      return { mr, er };
    }

    test('事件数=0 (空比赛)', async () => {
      const { mr, er } = createRepos();
      mr.getMatchById.mockResolvedValue(createMatch(1));
      er.getEventsByMatch.mockResolvedValue([]);
      const uc = new GetMatchAnalysisUseCase(mr, er);
      const result = await uc.execute(1);
      expect(result.summary.totalEvents).toBe(0);
      expect(result.summary.shots).toBe(0);
      expect(result.summary.passes).toBe(0);
    });

    test('事件数=1 (最小非空)', async () => {
      const { mr, er } = createRepos();
      mr.getMatchById.mockResolvedValue(createMatch(1));
      er.getEventsByMatch.mockResolvedValue([
        createEventData('e1', 1, 1, 'Pass', 1, 50, 40, 70, 35),
      ]);
      const uc = new GetMatchAnalysisUseCase(mr, er);
      const result = await uc.execute(1);
      expect(result.summary.totalEvents).toBe(1);
      expect(result.summary.passes).toBe(1);
    });
  });

  // ================================================================
  // Voronoi 球员数边界值
  // 有效域: [0, ∞)
  // 边界点: 0, 1, 22 (标准足球 11v11)
  // ================================================================

  describe('Voronoi players 数量边界值', () => {

    function createSpatialRepo(): jest.Mocked<ISpatialRepository> {
      return {
        getPlayerPositions: jest.fn(), getVoronoiForEvent: jest.fn(),
        savePlayerPositions: jest.fn(), saveVoronoiResult: jest.fn(),
        calculateVoronoi: jest.fn(), getControlMetrics: jest.fn(),
        getMatchControlMetrics: jest.fn(),
      };
    }

    test('球员数=0 (空场地)', async () => {
      const sr = createSpatialRepo();
      sr.calculateVoronoi.mockResolvedValue([]);
      sr.getControlMetrics.mockResolvedValue({ homeControlRatio: 0.5, awayControlRatio: 0.5 });
      const uc = new CalculateVoronoiUseCase(sr);
      const result = await uc.execute({ matchId: 1, eventUuid: 'evt' });
      expect(result.cells).toHaveLength(0);
    });

    test('球员数=1 (单个球员)', async () => {
      const sr = createSpatialRepo();
      sr.calculateVoronoi.mockResolvedValue([createCell({ playerId: 100, teamType: 'home', area: 7140 })]);
      sr.getControlMetrics.mockResolvedValue({ homeControlRatio: 1, awayControlRatio: 0 });
      const uc = new CalculateVoronoiUseCase(sr);
      const result = await uc.execute({ matchId: 1, eventUuid: 'evt' });
      expect(result.cells).toHaveLength(1);
      expect(result.summary.homeControlRatio).toBe(1);
    });

    test('球员数=22 (标准 11v11)', async () => {
      const sr = createSpatialRepo();
      const cells = Array.from({ length: 22 }, (_, i) =>
        createCell({ playerId: 100 + i, playerName: `P${i + 1}`, teamType: i < 11 ? 'home' : 'away', area: 300 + i * 10 })
      );
      sr.calculateVoronoi.mockResolvedValue(cells);
      sr.getControlMetrics.mockResolvedValue({ homeControlRatio: 0.5, awayControlRatio: 0.5 });
      const uc = new CalculateVoronoiUseCase(sr);
      const result = await uc.execute({ matchId: 1, eventUuid: 'evt' });
      expect(result.cells).toHaveLength(22);
    });
  });

  // ================================================================
  // eventUuid 边界值
  // 有效域: 任意字符串
  // 边界点: "", 超长字符串
  // ================================================================

  describe('eventUuid 边界值', () => {

    function createSpatialRepo(): jest.Mocked<ISpatialRepository> {
      return {
        getPlayerPositions: jest.fn(), getVoronoiForEvent: jest.fn(),
        savePlayerPositions: jest.fn(), saveVoronoiResult: jest.fn(),
        calculateVoronoi: jest.fn(), getControlMetrics: jest.fn(),
        getMatchControlMetrics: jest.fn(),
      };
    }

    test('eventUuid="" (空字符串)', async () => {
      const sr = createSpatialRepo();
      sr.calculateVoronoi.mockResolvedValue([]);
      sr.getControlMetrics.mockResolvedValue({ homeControlRatio: 0.5, awayControlRatio: 0.5 });
      const uc = new CalculateVoronoiUseCase(sr);
      const result = await uc.execute({ matchId: 1, eventUuid: '' });
      expect(result.eventUuid).toBe('');
    });

    test('eventUuid=超长字符串 (1000字符)', async () => {
      const sr = createSpatialRepo();
      const longUuid = 'a'.repeat(1000);
      sr.calculateVoronoi.mockResolvedValue([]);
      sr.getControlMetrics.mockResolvedValue({ homeControlRatio: 0.5, awayControlRatio: 0.5 });
      const uc = new CalculateVoronoiUseCase(sr);
      const result = await uc.execute({ matchId: 1, eventUuid: longUuid });
      expect(result.eventUuid).toBe(longUuid);
    });
  });

  // ================================================================
  // shot_outcome 有序集合边界
  // 有序集合: [Goal, Saved, Blocked, Wayward, ...]
  // 首: "Goal" (成功)
  // ================================================================

  describe('shot_outcome 有序集合边界', () => {

    function createRepos() {
      const mr = { getAllMatches: jest.fn(), getMatchById: jest.fn(), getMatchesByCompetition: jest.fn(), createMatch: jest.fn(), updateMatch: jest.fn(), deleteMatch: jest.fn() };
      const er = { getEventsByMatch: jest.fn(), getEventsByType: jest.fn(), getEventById: jest.fn(), createEvent: jest.fn(), bulkCreateEvents: jest.fn(), getPlayerPositions: jest.fn() };
      return { mr, er };
    }

    test('shot_outcome="Goal" (有序集合之首)', async () => {
      const { mr, er } = createRepos();
      mr.getMatchById.mockResolvedValue(createMatch(1));
      er.getEventsByMatch.mockResolvedValue([
        new Event('e1', 1, 1, 1, '00:01:00.000', 1, 0, 'Shot', undefined, 100, 1, undefined, 80, 50, 90, 40, { shot_outcome: 'Goal' }, undefined, undefined, false),
      ]);
      const uc = new GetMatchAnalysisUseCase(mr, er);
      const result = await uc.execute(1);
      expect(result.summary.goals).toBe(1);
    });
  });
});
