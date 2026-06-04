/**
 * GetMatchAnalysisUseCase 白盒单元测试
 *
 * 被测模块: GetMatchAnalysisUseCase.execute()
 * 驱动模块: 测试函数本身
 * 桩模块: jest.fn() 模拟 IMatchRepository + IEventRepository
 *
 * 控制流图:
 *   入口 → matchRepo.getMatchById → [match存在?]
 *     ├─ false → throw Error
 *     └─ true → eventRepo.getEventsByMatch → 计算 summary → return
 *
 * 基本路径:
 *   BP-01: match存在 + events存在 → 正常返回
 *   BP-02: match存在 + events空 → 空summary
 *   BP-03: match不存在 → throw Error('Match not found')
 *
 * 条件覆盖:
 *   TC-C01: eventType === 'Shot' → true
 *   TC-C02: eventType === 'Shot' → false
 *   TC-C03: eventType === 'Pass' → true
 *   TC-C04: eventType === 'Pass' → false
 *   TC-C05: shot_outcome === 'Goal' → true
 *   TC-C06: shot_outcome === 'Goal' → false
 *   TC-C07: eventParams 为 undefined
 *   TC-C08: eventParams 为 null
 *   TC-C09: eventParams['shot_outcome'] 为非 'Goal' 值
 *
 * 判定覆盖:
 *   TC-D01: match !== null → true
 *   TC-D02: match !== null → false
 */
import { GetMatchAnalysisUseCase } from '../../../../src/use-cases/match-analysis/GetMatchAnalysisUseCase';
import { IMatchRepository } from '../../../../src/interfaces/repositories/IMatchRepository';
import { IEventRepository } from '../../../../src/interfaces/repositories/IEventRepository';
import { Match } from '../../../../src/domain/entities/Match';
import { Event } from '../../../../src/domain/entities/Event';

function createMockMatchRepo(): jest.Mocked<IMatchRepository> {
  return {
    getAllMatches: jest.fn(),
    getMatchById: jest.fn(),
    getMatchesByCompetition: jest.fn(),
    createMatch: jest.fn(),
    updateMatch: jest.fn(),
    deleteMatch: jest.fn(),
  };
}

function createMockEventRepo(): jest.Mocked<IEventRepository> {
  return {
    getEventsByMatch: jest.fn(),
    getEventsByType: jest.fn(),
    getEventById: jest.fn(),
    createEvent: jest.fn(),
    bulkCreateEvents: jest.fn(),
    getPlayerPositions: jest.fn(),
  };
}

function createMatch(overrides: Partial<{ matchId: number }> = {}): Match {
  return new Match(
    overrides.matchId ?? 3869685,
    11,
    'La Liga',
    1,
    '2024/2025',
    new Date('2024-12-01'),
    '20:00',
    1,
    2,
    2,
    1,
    'Camp Nou',
    'Referee Name',
    120,
    80,
    false
  );
}

function createEvent(overrides: Partial<{
  eventId: string;
  matchId: number;
  eventIndex: number;
  period: number;
  minute: number;
  second: number;
  eventType: string;
  eventSubtype?: string;
  playerId?: number;
  teamId?: number;
  eventParams?: Record<string, unknown>;
}> = {}): Event {
  return new Event(
    overrides.eventId ?? 'evt-001',
    overrides.matchId ?? 3869685,
    overrides.eventIndex ?? 1,
    overrides.period ?? 1,
    '00:01:00.000',
    overrides.minute ?? 1,
    overrides.second ?? 0,
    overrides.eventType ?? 'Pass',
    overrides.eventSubtype,
    overrides.playerId ?? 100,
    overrides.teamId ?? 1,
    undefined,
    50,
    40,
    70,
    35,
    overrides.eventParams,
    undefined,
    undefined,
    false
  );
}

describe('GetMatchAnalysisUseCase 白盒单元测试', () => {
  let useCase: GetMatchAnalysisUseCase;
  let matchRepo: jest.Mocked<IMatchRepository>;
  let eventRepo: jest.Mocked<IEventRepository>;

  beforeEach(() => {
    matchRepo = createMockMatchRepo();
    eventRepo = createMockEventRepo();
    useCase = new GetMatchAnalysisUseCase(matchRepo, eventRepo);
  });

  // ================================================================
  // 基本路径 BP-01: match存在 + events存在 → 正常返回
  // ================================================================
  describe('execute — BP-01: 正常执行 (match存在且有events)', () => {

    test('返回完整 MatchAnalysisOutput，包含正确的 summary 统计', async () => {
      matchRepo.getMatchById.mockResolvedValue(createMatch());

      const events = [
        createEvent({ eventId: 'evt-001', eventType: 'Pass', eventIndex: 1, minute: 1 }),
        createEvent({ eventId: 'evt-002', eventType: 'Shot', eventIndex: 2, minute: 5, eventParams: { 'shot_outcome': 'Goal' } }),
        createEvent({ eventId: 'evt-003', eventType: 'Pass', eventIndex: 3, minute: 10 }),
        createEvent({ eventId: 'evt-004', eventType: 'Shot', eventIndex: 4, minute: 15, eventParams: { 'shot_outcome': 'Saved' } }),
      ];
      eventRepo.getEventsByMatch.mockResolvedValue(events);

      const result = await useCase.execute(3869685);

      expect(result.match.matchId).toBe(3869685);
      expect(result.events).toHaveLength(4);
      expect(result.summary.totalEvents).toBe(4);
      expect(result.summary.shots).toBe(2);
      expect(result.summary.passes).toBe(2);
      expect(result.summary.goals).toBe(1);
    });
  });

  // ================================================================
  // 基本路径 BP-02: match存在 + events空 → 空summary
  // ================================================================
  describe('execute — BP-02: match存在但无events', () => {

    test('返回零统计 summary', async () => {
      matchRepo.getMatchById.mockResolvedValue(createMatch());
      eventRepo.getEventsByMatch.mockResolvedValue([]);

      const result = await useCase.execute(3869685);

      expect(result.match).toBeDefined();
      expect(result.events).toHaveLength(0);
      expect(result.summary.totalEvents).toBe(0);
      expect(result.summary.shots).toBe(0);
      expect(result.summary.passes).toBe(0);
      expect(result.summary.goals).toBe(0);
    });
  });

  // ================================================================
  // 基本路径 BP-03: match不存在 → throw Error
  // ================================================================
  describe('execute — BP-03: match不存在', () => {

    test('matchRepo.getMatchById 返回 null → throw Error', async () => {
      matchRepo.getMatchById.mockResolvedValue(null);

      await expect(
        useCase.execute(999999)
      ).rejects.toThrow('Match not found');

      expect(eventRepo.getEventsByMatch).not.toHaveBeenCalled();
    });

    test('matchRepo.getMatchById 抛出异常 → 向上传播', async () => {
      matchRepo.getMatchById.mockRejectedValue(new Error('Database error'));

      await expect(
        useCase.execute(3869685)
      ).rejects.toThrow('Database error');
    });
  });

  // ================================================================
  // 条件覆盖: Shot 事件判定 + shot_outcome 条件
  // ================================================================
  describe('execute — 条件覆盖 (eventType 和 shot_outcome)', () => {

    test('TC-C01: eventType === "Shot" → true (Shot 统计增加)', async () => {
      matchRepo.getMatchById.mockResolvedValue(createMatch());
      eventRepo.getEventsByMatch.mockResolvedValue([
        createEvent({ eventId: 'evt-001', eventType: 'Shot', eventIndex: 1 }),
      ]);

      const result = await useCase.execute(3869685);

      expect(result.summary.shots).toBe(1);
      expect(result.summary.passes).toBe(0);
      expect(result.summary.goals).toBe(0);
    });

    test('TC-C04: eventType !== "Pass" → false (分类为 Duel)', async () => {
      matchRepo.getMatchById.mockResolvedValue(createMatch());
      eventRepo.getEventsByMatch.mockResolvedValue([
        createEvent({ eventId: 'evt-001', eventType: 'Duel', eventIndex: 1 }),
        createEvent({ eventId: 'evt-002', eventType: 'Foul', eventIndex: 2 }),
        createEvent({ eventId: 'evt-003', eventType: 'Ball Receipt', eventIndex: 3 }),
      ]);

      const result = await useCase.execute(3869685);

      expect(result.summary.totalEvents).toBe(3);
      expect(result.summary.shots).toBe(0);
      expect(result.summary.passes).toBe(0);
      expect(result.summary.goals).toBe(0);
    });

    test('TC-C05: shot_outcome === "Goal" → true (goals 增加)', async () => {
      matchRepo.getMatchById.mockResolvedValue(createMatch());
      eventRepo.getEventsByMatch.mockResolvedValue([
        createEvent({
          eventId: 'evt-001', eventType: 'Shot', eventIndex: 1,
          eventParams: { 'shot_outcome': 'Goal' }
        }),
        createEvent({
          eventId: 'evt-002', eventType: 'Shot', eventIndex: 2,
          eventParams: { 'shot_outcome': 'Goal' }
        }),
      ]);

      const result = await useCase.execute(3869685);

      expect(result.summary.goals).toBe(2);
    });

    test('TC-C06: shot_outcome !== "Goal" → false', async () => {
      matchRepo.getMatchById.mockResolvedValue(createMatch());
      eventRepo.getEventsByMatch.mockResolvedValue([
        createEvent({
          eventId: 'evt-001', eventType: 'Shot', eventIndex: 1,
          eventParams: { 'shot_outcome': 'Blocked' }
        }),
        createEvent({
          eventId: 'evt-002', eventType: 'Shot', eventIndex: 2,
          eventParams: { 'shot_outcome': 'Wayward' }
        }),
      ]);

      const result = await useCase.execute(3869685);

      expect(result.summary.shots).toBe(2);
      expect(result.summary.goals).toBe(0);
    });

    test('TC-C09: shot_outcome 为 "Saved" — 非 Goal 应不统计', async () => {
      matchRepo.getMatchById.mockResolvedValue(createMatch());
      eventRepo.getEventsByMatch.mockResolvedValue([
        createEvent({
          eventId: 'evt-001', eventType: 'Shot', eventIndex: 1,
          eventParams: { 'shot_outcome': 'Saved' }
        }),
      ]);

      const result = await useCase.execute(3869685);

      expect(result.summary.shots).toBe(1);
      expect(result.summary.goals).toBe(0);
    });
  });

  // ================================================================
  // 条件覆盖: eventParams 为 null / undefined
  // ================================================================
  describe('execute — 条件覆盖 (eventParams 为 null/undefined)', () => {

    test('TC-C07: Shot 事件 eventParams 为 undefined → goals=0', async () => {
      matchRepo.getMatchById.mockResolvedValue(createMatch());
      eventRepo.getEventsByMatch.mockResolvedValue([
        createEvent({ eventId: 'evt-001', eventType: 'Shot', eventIndex: 1, eventParams: undefined }),
      ]);

      const result = await useCase.execute(3869685);

      expect(result.summary.shots).toBe(1);
      expect(result.summary.goals).toBe(0);
    });

    test('Shot 事件 eventParams 为空对象 → goals=0', async () => {
      matchRepo.getMatchById.mockResolvedValue(createMatch());
      eventRepo.getEventsByMatch.mockResolvedValue([
        createEvent({ eventId: 'evt-001', eventType: 'Shot', eventIndex: 1, eventParams: {} }),
      ]);

      const result = await useCase.execute(3869685);

      expect(result.summary.shots).toBe(1);
      expect(result.summary.goals).toBe(0);
    });

    test('Shot 事件 eventParams 有无关字段 → goals=0', async () => {
      matchRepo.getMatchById.mockResolvedValue(createMatch());
      eventRepo.getEventsByMatch.mockResolvedValue([
        createEvent({
          eventId: 'evt-001', eventType: 'Shot', eventIndex: 1,
          eventParams: { 'shot_technique': 'Volley' }
        }),
      ]);

      const result = await useCase.execute(3869685);

      expect(result.summary.shots).toBe(1);
      expect(result.summary.goals).toBe(0);
    });
  });

  // ================================================================
  // 条件组合覆盖: 多种事件类型混合
  // ================================================================
  describe('execute — 条件组合覆盖 (多类型混合)', () => {

    test('混合事件: Pass + Shot(Goal) + Pass + Shot(Saved)', async () => {
      matchRepo.getMatchById.mockResolvedValue(createMatch());
      eventRepo.getEventsByMatch.mockResolvedValue([
        createEvent({ eventId: 'evt-001', eventType: 'Pass', eventIndex: 1, minute: 1 }),
        createEvent({ eventId: 'evt-002', eventType: 'Shot', eventIndex: 2, minute: 5, eventParams: { 'shot_outcome': 'Goal' } }),
        createEvent({ eventId: 'evt-003', eventType: 'Pass', eventIndex: 3, minute: 10 }),
        createEvent({ eventId: 'evt-004', eventType: 'Shot', eventIndex: 4, minute: 15, eventParams: { 'shot_outcome': 'Saved' } }),
        createEvent({ eventId: 'evt-005', eventType: 'Duel', eventIndex: 5, minute: 20 }),
      ]);

      const result = await useCase.execute(3869685);

      expect(result.summary.totalEvents).toBe(5);
      expect(result.summary.passes).toBe(2);
      expect(result.summary.shots).toBe(2);
      expect(result.summary.goals).toBe(1);
    });

    test('所有 Shot 事件都是 Goal → goals == shots', async () => {
      matchRepo.getMatchById.mockResolvedValue(createMatch());
      eventRepo.getEventsByMatch.mockResolvedValue([
        createEvent({ eventId: 'evt-001', eventType: 'Shot', eventIndex: 1, eventParams: { 'shot_outcome': 'Goal' } }),
        createEvent({ eventId: 'evt-002', eventType: 'Shot', eventIndex: 2, eventParams: { 'shot_outcome': 'Goal' } }),
        createEvent({ eventId: 'evt-003', eventType: 'Shot', eventIndex: 3, eventParams: { 'shot_outcome': 'Goal' } }),
      ]);

      const result = await useCase.execute(3869685);

      expect(result.summary.shots).toBe(3);
      expect(result.summary.goals).toBe(3);
    });

    test('全 Pass 事件，无 Shot', async () => {
      matchRepo.getMatchById.mockResolvedValue(createMatch());
      eventRepo.getEventsByMatch.mockResolvedValue([
        createEvent({ eventId: 'evt-001', eventType: 'Pass', eventIndex: 1 }),
        createEvent({ eventId: 'evt-002', eventType: 'Pass', eventIndex: 2 }),
        createEvent({ eventId: 'evt-003', eventType: 'Pass', eventIndex: 3 }),
      ]);

      const result = await useCase.execute(3869685);

      expect(result.summary.passes).toBe(3);
      expect(result.summary.shots).toBe(0);
      expect(result.summary.goals).toBe(0);
    });
  });

  // ================================================================
  // 模块接口边界值测试
  // ================================================================
  describe('模块接口边界值测试', () => {

    test('matchId=0 — 下边界', async () => {
      matchRepo.getMatchById.mockResolvedValue(null);

      await expect(useCase.execute(0)).rejects.toThrow('Match not found');

      expect(matchRepo.getMatchById).toHaveBeenCalledWith(0);
    });

    test('matchId=2147483647 — INT32 上边界', async () => {
      matchRepo.getMatchById.mockResolvedValue(null);

      await expect(useCase.execute(2147483647)).rejects.toThrow('Match not found');

      expect(matchRepo.getMatchById).toHaveBeenCalledWith(2147483647);
    });

    test('大量 events (10000+) 仍应正确统计', async () => {
      matchRepo.getMatchById.mockResolvedValue(createMatch());

      const events = Array.from({ length: 10000 }, (_, i) => {
        const type = i % 3 === 0 ? 'Pass' : i % 3 === 1 ? 'Shot' : 'Duel';
        const isGoal = type === 'Shot' && i % 10 === 0;
        return createEvent({
          eventId: `evt-${i}`, eventType: type, eventIndex: i,
          eventParams: isGoal ? { 'shot_outcome': 'Goal' } : undefined,
        });
      });
      eventRepo.getEventsByMatch.mockResolvedValue(events);

      const result = await useCase.execute(3869685);

      expect(result.summary.totalEvents).toBe(10000);
      expect(result.summary.passes).toBeGreaterThan(0);
      expect(result.summary.shots).toBeGreaterThan(0);
      expect(result.summary.goals).toBeGreaterThan(0);
    });
  });
});
