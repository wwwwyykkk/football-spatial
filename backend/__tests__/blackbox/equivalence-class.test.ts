/**
 * 黑盒确认测试 — 等价类划分 + 因果图
 *
 * 等价类划分:
 *   - matchId: 有效(>=0) / 无效(<0 / 不存在)
 *   - events: 空 / 非空
 *   - eventType: Pass / Shot / Duel / 未知
 *   - shot_outcome: Goal / Saved / Blocked / 缺失
 *   - Voronoi teamType: home / away / 混合
 *
 * 因果图:
 *   因1: matchId >= 0 且 match存在
 *   因2: events 不为空
 *   因3: eventType === 'Shot'
 *   因4: shot_outcome === 'Goal'
 *
 *   果1: summary.totalEvents > 0  (因2)
 *   果2: summary.shots > 0       (因2 AND 因3)
 *   果3: summary.goals > 0       (因2 AND 因3 AND 因4)
 *   果4: Match not found error   (NOT 因1)
 */
import { GetMatchAnalysisUseCase } from '../../src/use-cases/match-analysis/GetMatchAnalysisUseCase';
import { CalculateVoronoiUseCase } from '../../src/use-cases/spatial-analysis/CalculateVoronoiUseCase';
import { ISpatialRepository } from '../../src/interfaces/repositories/ISpatialRepository';
import { Match } from '../../src/domain/entities/Match';
import { Event } from '../../src/domain/entities/Event';
import { VoronoiCell } from '../../src/domain/value-objects/VoronoiCell';

function createCell(overrides: any = {}): VoronoiCell {
  return new VoronoiCell(
    overrides.playerId ?? 100, overrides.playerName ?? 'Player',
    overrides.teamType ?? 'home', overrides.area ?? 500,
    [[[0, 0], [60, 0], [60, 80], [0, 80], [0, 0]]]
  );
}

function createMatch(matchId: number): Match {
  return new Match(matchId, 11, 'La Liga', 1, '2024/2025',
    new Date('2024-12-01'), '20:00', 1, 2, 0, 0, 'Camp Nou', 'Referee', 120, 80, false);
}

function createRepos() {
  const mr = { getAllMatches: jest.fn(), getMatchById: jest.fn(), getMatchesByCompetition: jest.fn(), createMatch: jest.fn(), updateMatch: jest.fn(), deleteMatch: jest.fn() };
  const er = { getEventsByMatch: jest.fn(), getEventsByType: jest.fn(), getEventById: jest.fn(), createEvent: jest.fn(), bulkCreateEvents: jest.fn(), getPlayerPositions: jest.fn() };
  return { mr, er };
}

function createSpatialRepo(): jest.Mocked<ISpatialRepository> {
  return {
    getPlayerPositions: jest.fn(), getVoronoiForEvent: jest.fn(),
    savePlayerPositions: jest.fn(), saveVoronoiResult: jest.fn(),
    calculateVoronoi: jest.fn(), getControlMetrics: jest.fn(),
    getMatchControlMetrics: jest.fn(),
  };
}

// ================================================================
// 因果图验证
// ================================================================

describe('黑盒 — 因果图验证', () => {

  describe('因果图: matchId + events + Shot + Goal', () => {

    test('因1真 因2真 因3真 因4真 => totalEvents=1 shots=1 goals=1', async () => {
      const { mr, er } = createRepos();
      mr.getMatchById.mockResolvedValue(createMatch(1));
      er.getEventsByMatch.mockResolvedValue([
        new Event('e1', 1, 1, 1, '00:01:00.000', 1, 0, 'Shot', undefined, 100, 1, undefined, 80, 50, 90, 40, { shot_outcome: 'Goal' }, undefined, undefined, false),
      ]);
      const uc = new GetMatchAnalysisUseCase(mr, er);
      const result = await uc.execute(1);
      expect(result.summary.totalEvents).toBe(1);
      expect(result.summary.shots).toBe(1);
      expect(result.summary.goals).toBe(1);
    });

    test('因1真 因2真 因3真 因4假 => shots=1 goals=0', async () => {
      const { mr, er } = createRepos();
      mr.getMatchById.mockResolvedValue(createMatch(1));
      er.getEventsByMatch.mockResolvedValue([
        new Event('e1', 1, 1, 1, '00:01:00.000', 1, 0, 'Shot', undefined, 100, 1, undefined, 80, 50, 90, 40, { shot_outcome: 'Saved' }, undefined, undefined, false),
      ]);
      const uc = new GetMatchAnalysisUseCase(mr, er);
      const result = await uc.execute(1);
      expect(result.summary.shots).toBe(1);
      expect(result.summary.goals).toBe(0);
    });

    test('因1真 因2真 因3假 => passes=1 shots=0 goals=0', async () => {
      const { mr, er } = createRepos();
      mr.getMatchById.mockResolvedValue(createMatch(1));
      er.getEventsByMatch.mockResolvedValue([
        new Event('e1', 1, 1, 1, '00:01:00.000', 1, 0, 'Pass', undefined, 100, 1, undefined, 50, 40, 70, 35, {}, undefined, undefined, false),
      ]);
      const uc = new GetMatchAnalysisUseCase(mr, er);
      const result = await uc.execute(1);
      expect(result.summary.totalEvents).toBe(1);
      expect(result.summary.passes).toBe(1);
      expect(result.summary.shots).toBe(0);
      expect(result.summary.goals).toBe(0);
    });

    test('因1真 因2假 => totalEvents=0', async () => {
      const { mr, er } = createRepos();
      mr.getMatchById.mockResolvedValue(createMatch(1));
      er.getEventsByMatch.mockResolvedValue([]);
      const uc = new GetMatchAnalysisUseCase(mr, er);
      const result = await uc.execute(1);
      expect(result.summary.totalEvents).toBe(0);
    });

    test('因1假 (match不存在) => 异常', async () => {
      const { mr, er } = createRepos();
      mr.getMatchById.mockResolvedValue(null);
      const uc = new GetMatchAnalysisUseCase(mr, er);
      await expect(uc.execute(999)).rejects.toThrow('Match not found');
    });
  });
});

// ================================================================
// 等价类划分
// ================================================================

describe('黑盒 — 等价类划分', () => {

  describe('matchId 等价类', () => {
    test('有效: matchId=0 (零)', async () => {
      const { mr, er } = createRepos();
      mr.getMatchById.mockResolvedValue(createMatch(0));
      er.getEventsByMatch.mockResolvedValue([]);
      const uc = new GetMatchAnalysisUseCase(mr, er);
      const result = await uc.execute(0);
      expect(result.match.matchId).toBe(0);
    });

    test('有效: matchId=5000 (常规值)', async () => {
      const { mr, er } = createRepos();
      mr.getMatchById.mockResolvedValue(createMatch(5000));
      er.getEventsByMatch.mockResolvedValue([]);
      const uc = new GetMatchAnalysisUseCase(mr, er);
      const result = await uc.execute(5000);
      expect(result.match.matchId).toBe(5000);
    });

    test('有效: matchId=3869685 (StatsBomb ID)', async () => {
      const { mr, er } = createRepos();
      mr.getMatchById.mockResolvedValue(createMatch(3869685));
      er.getEventsByMatch.mockResolvedValue([]);
      const uc = new GetMatchAnalysisUseCase(mr, er);
      const result = await uc.execute(3869685);
      expect(result.match.matchId).toBe(3869685);
    });

    test('无效: matchId=-1 (负数)', async () => {
      const { mr, er } = createRepos();
      mr.getMatchById.mockResolvedValue(null);
      const uc = new GetMatchAnalysisUseCase(mr, er);
      await expect(uc.execute(-1)).rejects.toThrow();
    });

    test('无效: matchId 不存在于数据库', async () => {
      const { mr, er } = createRepos();
      mr.getMatchById.mockResolvedValue(null);
      const uc = new GetMatchAnalysisUseCase(mr, er);
      await expect(uc.execute(99999999)).rejects.toThrow('Match not found');
    });
  });

  describe('eventType 等价类', () => {
    test('Pass => passes 计数增加', async () => {
      const { mr, er } = createRepos();
      mr.getMatchById.mockResolvedValue(createMatch(1));
      er.getEventsByMatch.mockResolvedValue([
        new Event('e1', 1, 1, 1, '00:01:00.000', 1, 0, 'Pass', undefined, 100, 1, undefined, 50, 40, 70, 35, {}, undefined, undefined, false),
      ]);
      const uc = new GetMatchAnalysisUseCase(mr, er);
      const result = await uc.execute(1);
      expect(result.summary.passes).toBe(1);
    });

    test('Shot => shots 计数增加', async () => {
      const { mr, er } = createRepos();
      mr.getMatchById.mockResolvedValue(createMatch(1));
      er.getEventsByMatch.mockResolvedValue([
        new Event('e1', 1, 1, 1, '00:01:00.000', 1, 0, 'Shot', undefined, 100, 1, undefined, 80, 50, 90, 40, {}, undefined, undefined, false),
      ]);
      const uc = new GetMatchAnalysisUseCase(mr, er);
      const result = await uc.execute(1);
      expect(result.summary.shots).toBe(1);
    });

    test('Duel => 不计入 Pass/Shot', async () => {
      const { mr, er } = createRepos();
      mr.getMatchById.mockResolvedValue(createMatch(1));
      er.getEventsByMatch.mockResolvedValue([
        new Event('e1', 1, 1, 1, '00:01:00.000', 1, 0, 'Duel', undefined, 100, 1, undefined, 50, 40, 55, 42, {}, undefined, undefined, false),
      ]);
      const uc = new GetMatchAnalysisUseCase(mr, er);
      const result = await uc.execute(1);
      expect(result.summary.passes).toBe(0);
      expect(result.summary.shots).toBe(0);
    });

    test('未知类型 => 计入 totalEvents 但不分类', async () => {
      const { mr, er } = createRepos();
      mr.getMatchById.mockResolvedValue(createMatch(1));
      er.getEventsByMatch.mockResolvedValue([
        new Event('e1', 1, 1, 1, '00:01:00.000', 1, 0, 'UnknownType', undefined, 100, 1, undefined, 50, 40, 55, 42, {}, undefined, undefined, false),
      ]);
      const uc = new GetMatchAnalysisUseCase(mr, er);
      const result = await uc.execute(1);
      expect(result.summary.totalEvents).toBe(1);
      expect(result.summary.passes).toBe(0);
      expect(result.summary.shots).toBe(0);
      expect(result.summary.goals).toBe(0);
    });
  });

  describe('Voronoi teamType 等价类', () => {
    test('所有 home => homeControlRatio=1', async () => {
      const sr = createSpatialRepo();
      sr.calculateVoronoi.mockResolvedValue([createCell({ playerId: 100, teamType: 'home', area: 5000 })]);
      sr.getControlMetrics.mockResolvedValue({ homeControlRatio: 1, awayControlRatio: 0 });
      const uc = new CalculateVoronoiUseCase(sr);
      const result = await uc.execute({ matchId: 1, eventUuid: 'evt' });
      expect(result.summary.homeControlRatio).toBe(1);
      expect(result.summary.awayControlRatio).toBe(0);
    });

    test('所有 away => awayControlRatio=1', async () => {
      const sr = createSpatialRepo();
      sr.calculateVoronoi.mockResolvedValue([createCell({ playerId: 200, teamType: 'away', area: 5000 })]);
      sr.getControlMetrics.mockResolvedValue({ homeControlRatio: 0, awayControlRatio: 1 });
      const uc = new CalculateVoronoiUseCase(sr);
      const result = await uc.execute({ matchId: 1, eventUuid: 'evt' });
      expect(result.summary.homeControlRatio).toBe(0);
      expect(result.summary.awayControlRatio).toBe(1);
    });

    test('home/away 混合 => 合理比率', async () => {
      const sr = createSpatialRepo();
      sr.calculateVoronoi.mockResolvedValue([
        createCell({ playerId: 100, teamType: 'home', area: 3000 }),
        createCell({ playerId: 200, teamType: 'away', area: 2000 }),
      ]);
      sr.getControlMetrics.mockResolvedValue({ homeControlRatio: 0.6, awayControlRatio: 0.4 });
      const uc = new CalculateVoronoiUseCase(sr);
      const result = await uc.execute({ matchId: 1, eventUuid: 'evt' });
      expect(result.summary.homeControlRatio).toBe(0.6);
      expect(result.summary.awayControlRatio).toBe(0.4);
    });
  });
});
