/**
 * GetSpatialMetricsUseCase 白盒单元测试
 *
 * 控制率口径（统一后）:
 *   controlRatio / timeline.homeControl  → Voronoi 面积口径（spatialRepo.getMatchControlMetrics）
 *   eventShare / timeline.homeEventShare → 事件计数口径（仅作对照）
 *
 * 桩模块: spatialRepo.getMatchControlMetrics + pool.connect/client.query
 */

let mockQuery: jest.Mock;
let mockConnect: jest.Mock;
let mockRelease: jest.Mock;

jest.mock('../../../../src/config/database', () => {
  mockQuery = jest.fn();
  mockConnect = jest.fn();
  mockRelease = jest.fn();
  return {
    pool: {
      query: mockQuery,
      connect: mockConnect,
    },
    getClient: jest.fn(),
  };
});

import { GetSpatialMetricsUseCase } from '../../../../src/use-cases/spatial-analysis/GetSpatialMetricsUseCase';
import { MatchControlMetrics } from '../../../../src/interfaces/repositories/ISpatialRepository';

function useClient() {
  mockConnect.mockResolvedValue({ query: mockQuery, release: mockRelease });
}

function makeBuckets(overrides: Record<number, { homeRatio: number; awayRatio: number }> = {}) {
  return Array.from({ length: 10 }, (_, i) => {
    const minute = i * 10;
    const override = overrides[minute];
    return override ? { minute, ...override } : { minute, homeRatio: 0.5, awayRatio: 0.5 };
  });
}

function makeControl(overrides: Partial<MatchControlMetrics> = {}): MatchControlMetrics {
  return {
    homeRatio: 0.42,
    awayRatio: 0.58,
    sampleFrames: 20,
    buckets: makeBuckets({
      0: { homeRatio: 0.6, awayRatio: 0.4 },
      60: { homeRatio: 0.4, awayRatio: 0.6 },
    }),
    ...overrides,
  };
}

function setupCoreQueries(homeRow: any, awayRow: any, xgRows: any[]) {
  mockQuery
    .mockResolvedValueOnce({ rows: [homeRow] })
    .mockResolvedValueOnce({ rows: [awayRow] })
    .mockResolvedValueOnce({ rows: xgRows });
}

function setupTimelineQueries(homeCounts: number[], awayCounts: number[]) {
  for (let i = 0; i < homeCounts.length; i++) {
    mockQuery.mockResolvedValueOnce({ rows: [{ count: String(homeCounts[i]) }] });
    mockQuery.mockResolvedValueOnce({ rows: [{ count: String(awayCounts[i]) }] });
  }
}

describe('GetSpatialMetricsUseCase 白盒单元测试', () => {
  let useCase: GetSpatialMetricsUseCase;
  let controlMetrics: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    controlMetrics = jest.fn().mockResolvedValue(makeControl());
    useCase = new GetSpatialMetricsUseCase({ getMatchControlMetrics: controlMetrics } as any);
  });

  describe('execute — 控制率统一为 Voronoi 面积口径', () => {

    test('controlRatio / timeline 使用 Voronoi 面积口径，事件计数降级为 eventShare', async () => {
      useClient();
      controlMetrics.mockResolvedValue(makeControl());
      setupCoreQueries(
        { total_events: '350', passes: '200', avg_pass_length: '18.53', team_id: '1' },
        { total_events: '290', passes: '180', avg_pass_length: '22.10', team_id: '2' },
        [{ team_id: 1, total_xg: '2.35' }, { team_id: 2, total_xg: '1.10' }]
      );
      setupTimelineQueries(
        [15, 20, 25, 18, 22, 30, 28, 15, 25, 20],
        [10, 15, 18, 12, 20, 25, 22, 10, 20, 18]
      );

      const result = await useCase.execute(3869685);

      expect(controlMetrics).toHaveBeenCalledWith(3869685);
      expect(result.matchId).toBe(3869685);
      expect(result.controlSource).toBe('voronoi_area');
      expect(result.controlSampleFrames).toBe(20);

      // 面积口径：0.42 → 42%，客队互补 58%
      expect(result.homeTeam.controlRatio).toBe(42);
      expect(result.awayTeam.controlRatio).toBe(58);
      // 事件口径单独保留：350 / 640 ≈ 55%
      expect(result.homeTeam.eventShare).toBe(55);
      expect(result.awayTeam.eventShare).toBe(45);

      expect(result.homeTeam.avgPassLength).toBe(18.5);
      expect(result.awayTeam.avgPassLength).toBe(22.1);
      expect(result.homeTeam.xg).toBe(2.35);
      expect(result.awayTeam.xg).toBe(1.1);
      expect(result.timeline).toHaveLength(10);
      expect(mockRelease).toHaveBeenCalled();

      // 回归保护：主客队聚合查询必须带出 team_id 才能匹配 xG
      const homeSql = mockQuery.mock.calls[0][0] as string;
      expect(homeSql).toContain('team_id');
      expect(homeSql).toContain('GROUP BY team_id');
    });

    test('timeline 控域率来自采样帧 10 分钟桶，事件占比单独计算', async () => {
      useClient();
      setupCoreQueries(
        { total_events: '100', passes: '50', avg_pass_length: '10', team_id: '1' },
        { total_events: '100', passes: '50', avg_pass_length: '10', team_id: '2' },
        []
      );
      // bucket 0: 主队 10 客队 5 → 事件占比 0.667；bucket 10: 无帧、无事件 → 0.5；bucket 60: 面积 0.4
      setupTimelineQueries(
        [10, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [5, 0, 0, 0, 0, 0, 0, 0, 0, 0]
      );

      const result = await useCase.execute(3869685);

      expect(result.timeline[0].homeControl).toBeCloseTo(0.6, 5);
      expect(result.timeline[0].awayControl).toBeCloseTo(0.4, 5);
      expect(result.timeline[0].homeEventShare).toBeCloseTo(0.67, 1);
      expect(result.timeline[0].awayEventShare).toBeCloseTo(0.33, 1);

      expect(result.timeline[1].homeControl).toBe(0.5);
      expect(result.timeline[1].awayControl).toBe(0.5);
      expect(result.timeline[1].homeEventShare).toBe(0.5);
      expect(result.timeline[1].awayEventShare).toBe(0.5);

      expect(result.timeline[6].homeControl).toBeCloseTo(0.4, 5);
      expect(result.timeline[6].awayControl).toBeCloseTo(0.6, 5);
    });

    test('面积占比四舍五入后主客队之和恒为 100', async () => {
      useClient();
      controlMetrics.mockResolvedValue(makeControl({ homeRatio: 0.416, awayRatio: 0.584, buckets: [] }));
      setupCoreQueries(
        { total_events: '1', passes: '0', avg_pass_length: null, team_id: '1' },
        { total_events: '2', passes: '0', avg_pass_length: null, team_id: '2' },
        []
      );
      setupTimelineQueries(
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
      );

      const result = await useCase.execute(3869685);

      expect(result.homeTeam.controlRatio).toBe(42);
      expect(result.awayTeam.controlRatio).toBe(58);
      expect(result.homeTeam.eventShare + result.awayTeam.eventShare).toBe(100);
    });

    test('该场无 360 帧时 controlSource=unavailable，控制率回退 50/50', async () => {
      useClient();
      controlMetrics.mockResolvedValue({
        homeRatio: 0.7,
        awayRatio: 0.3,
        sampleFrames: 0,
        buckets: [],
      });
      setupCoreQueries(
        { total_events: '120', passes: '60', avg_pass_length: '14.0', team_id: '1' },
        { total_events: '80', passes: '40', avg_pass_length: '13.0', team_id: '2' },
        []
      );
      setupTimelineQueries(
        [10, 10, 10, 10, 10, 10, 10, 10, 10, 10],
        [8, 8, 8, 8, 8, 8, 8, 8, 8, 8]
      );

      const result = await useCase.execute(3869685);

      expect(result.controlSource).toBe('unavailable');
      expect(result.controlSampleFrames).toBe(0);
      expect(result.homeTeam.controlRatio).toBe(50);
      expect(result.awayTeam.controlRatio).toBe(50);
      // 事件占比仍然可用
      expect(result.homeTeam.eventShare).toBe(60);
      expect(result.awayTeam.eventShare).toBe(40);
      result.timeline.forEach((point) => {
        expect(point.homeControl).toBe(0.5);
        expect(point.awayControl).toBe(0.5);
      });
    });
  });

  describe('execute — xG / avgPassLength 判定覆盖', () => {

    test('xgResult 为空时 xg=0', async () => {
      useClient();
      setupCoreQueries(
        { total_events: '200', passes: '120', avg_pass_length: '15.0', team_id: '1' },
        { total_events: '180', passes: '100', avg_pass_length: '12.0', team_id: '2' },
        []
      );
      setupTimelineQueries(
        [10, 10, 10, 10, 10, 10, 10, 10, 10, 10],
        [8, 8, 8, 8, 8, 8, 8, 8, 8, 8]
      );

      const result = await useCase.execute(3869685);

      expect(result.homeTeam.xg).toBe(0);
      expect(result.awayTeam.xg).toBe(0);
    });

    test('xg 仅主队有数据', async () => {
      useClient();
      setupCoreQueries(
        { total_events: '200', passes: '120', avg_pass_length: '15.0', team_id: '1' },
        { total_events: '180', passes: '100', avg_pass_length: '12.0', team_id: '2' },
        [{ team_id: 1, total_xg: '3.50' }]
      );
      setupTimelineQueries(
        [10, 10, 10, 10, 10, 10, 10, 10, 10, 10],
        [8, 8, 8, 8, 8, 8, 8, 8, 8, 8]
      );

      const result = await useCase.execute(3869685);

      expect(result.homeTeam.xg).toBe(3.5);
      expect(result.awayTeam.xg).toBe(0);
    });

    test('avg_pass_length 为 null → 回退为 0', async () => {
      useClient();
      setupCoreQueries(
        { total_events: '100', passes: '0', avg_pass_length: null, team_id: '1' },
        { total_events: '100', passes: '0', avg_pass_length: null, team_id: '2' },
        []
      );
      setupTimelineQueries(
        [5, 5, 5, 5, 5, 5, 5, 5, 5, 5],
        [5, 5, 5, 5, 5, 5, 5, 5, 5, 5]
      );

      const result = await useCase.execute(3869685);

      expect(result.homeTeam.avgPassLength).toBe(0);
      expect(result.awayTeam.avgPassLength).toBe(0);
    });
  });

  describe('execute — 异常传播', () => {

    test('Voronoi 控域率查询异常 → 异常传播且不连接 events 库', async () => {
      controlMetrics.mockRejectedValue(new Error('Voronoi control failed'));
      await expect(useCase.execute(3869685)).rejects.toThrow('Voronoi control failed');
      expect(mockConnect).not.toHaveBeenCalled();
    });

    test('pool.connect 失败 → 异常传播', async () => {
      mockConnect.mockRejectedValue(new Error('Connection refused'));

      await expect(useCase.execute(3869685)).rejects.toThrow('Connection refused');
    });

    test('client.query 失败后仍调用 release', async () => {
      useClient();
      mockQuery.mockRejectedValue(new Error('Query error'));

      await expect(useCase.execute(3869685)).rejects.toThrow('Query error');

      expect(mockRelease).toHaveBeenCalled();
    });
  });

  describe('execute — 边界值', () => {

    test('单队完全控球场景（面积 100%）', async () => {
      useClient();
      controlMetrics.mockResolvedValue(makeControl({ homeRatio: 1, awayRatio: 0, buckets: makeBuckets() }));
      setupCoreQueries(
        { total_events: '500', passes: '400', avg_pass_length: '20.0', team_id: '1' },
        { total_events: '0', passes: '0', avg_pass_length: null, team_id: '2' },
        [{ team_id: 1, total_xg: '5.00' }]
      );
      setupTimelineQueries(
        [50, 50, 50, 50, 50, 50, 50, 50, 50, 50],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
      );

      const result = await useCase.execute(3869685);

      expect(result.homeTeam.controlRatio).toBe(100);
      expect(result.awayTeam.controlRatio).toBe(0);
      expect(result.homeTeam.eventShare).toBe(100);
      expect(result.awayTeam.eventShare).toBe(0);
    });

    test('matchId=0 — 下边界', async () => {
      useClient();
      setupCoreQueries(
        { total_events: '0', passes: '0', avg_pass_length: null, team_id: '1' },
        { total_events: '0', passes: '0', avg_pass_length: null, team_id: '2' },
        []
      );
      setupTimelineQueries(
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
      );

      const result = await useCase.execute(0);

      expect(result.matchId).toBe(0);
      expect(result.homeTeam.eventShare).toBe(50);
      expect(result.awayTeam.eventShare).toBe(50);
      expect(mockRelease).toHaveBeenCalled();
    });

    test('matchId=2147483647 — INT32 上边界', async () => {
      useClient();
      setupCoreQueries(
        { total_events: '0', passes: '0', avg_pass_length: null, team_id: '1' },
        { total_events: '0', passes: '0', avg_pass_length: null, team_id: '2' },
        []
      );
      setupTimelineQueries(
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
      );

      const result = await useCase.execute(2147483647);

      expect(result.matchId).toBe(2147483647);
      expect(mockRelease).toHaveBeenCalled();
    });
  });
});
