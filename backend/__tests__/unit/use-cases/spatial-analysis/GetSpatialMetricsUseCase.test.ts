/**
 * GetSpatialMetricsUseCase 白盒单元测试
 *
 * 被测模块: GetSpatialMetricsUseCase.execute()
 * 驱动模块: 测试函数本身
 * 桩模块: jest.mock('../../../../src/config/database', ...) + 本地 mockQuery/mockRelease
 *
 * 控制流图 (V(G)=5):
 *   入口 → pool.connect() → homeTeam查询 → awayTeam查询 → xg查询
 *     → [totalEvents > 0?]
 *       ├─ true → homeControl=homeEvents/total
 *       └─ false → homeControl=0.5
 *     → [timeline loop: 0..90 step=10]
 *       → homeMinute查询 → awayMinute查询
 *       → [minuteTotal > 0?] true→ratio | false→0.5
 *     → [xgResult.find(homeTeamId)?] → xg赋值
 *     → client.release() → return
 *
 * 基本路径:
 *   BP-01: 有数据 → 正常计算比率和时间线
 *   BP-02: totalEvents=0 → control=0.5
 *   BP-03: xG 无数据 → xg=0
 *   BP-04: pool.connect 异常 → 异常传播
 *   BP-05: client.query 异常 → 异常传播但 release 仍调用
 *
 * 判定覆盖:
 *   TC-D01: totalEvents > 0 → true
 *   TC-D02: totalEvents > 0 → false
 *   TC-D03: minuteTotal > 0 → true
 *   TC-D04: minuteTotal > 0 → false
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

function useClient() {
  mockConnect.mockResolvedValue({ query: mockQuery, release: mockRelease });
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

  beforeEach(() => {
    jest.clearAllMocks();
    useCase = new GetSpatialMetricsUseCase({} as any);
  });

  // ================================================================
  // 基本路径 BP-01: 正常执行 — 有完整数据
  // ================================================================
  describe('execute — BP-01: 正常计算', () => {

    test('完整空间指标计算流程', async () => {
      useClient();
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

      expect(result.matchId).toBe(3869685);
      expect(result.homeTeam.controlRatio).toBeCloseTo(55, 0);
      expect(result.awayTeam.controlRatio).toBeCloseTo(45, 0);
      expect(result.homeTeam.avgPassLength).toBe(18.5);
      expect(result.awayTeam.avgPassLength).toBe(22.1);
      expect(result.homeTeam.xg).toBe(2.35);
      expect(result.awayTeam.xg).toBe(1.1);
      expect(result.timeline).toHaveLength(10);
      expect(mockRelease).toHaveBeenCalled();
    });
  });

  // ================================================================
  // 基本路径 BP-02: totalEvents=0 → control=0.5
  // ================================================================
  describe('execute — BP-02: totalEvents=0', () => {

    test('两队 events 都为 0 时控制率为 50/50', async () => {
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

      const result = await useCase.execute(3869685);

      expect(result.homeTeam.controlRatio).toBe(50);
      expect(result.awayTeam.controlRatio).toBe(50);
      expect(result.homeTeam.avgPassLength).toBe(0);
      expect(result.awayTeam.avgPassLength).toBe(0);
    });
  });

  // ================================================================
  // 基本路径 BP-03: xG 无数据
  // ================================================================
  describe('execute — BP-03: xG 无数据', () => {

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
  });

  // ================================================================
  // 基本路径 BP-04: 数据库连接异常
  // ================================================================
  describe('execute — BP-04: 数据库连接异常', () => {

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

  // ================================================================
  // 判定覆盖: timeline 中 minuteTotal > 0 vs minuteTotal = 0
  // ================================================================
  describe('execute — timeline 判定覆盖 (minuteTotal)', () => {

    test('TC-D03: minuteTotal > 0 → 计算比率', async () => {
      useClient();
      setupCoreQueries(
        { total_events: '100', passes: '50', avg_pass_length: '10', team_id: '1' },
        { total_events: '100', passes: '50', avg_pass_length: '10', team_id: '2' },
        []
      );
      setupTimelineQueries(
        [10, 0, 15, 0, 20, 0, 0, 0, 0, 0],
        [5, 0, 10, 0, 15, 0, 0, 0, 0, 0]
      );

      const result = await useCase.execute(3869685);

      expect(result.timeline).toHaveLength(10);
      expect(result.timeline[0].homeControl).toBeCloseTo(0.67, 1);
      expect(result.timeline[0].awayControl).toBeCloseTo(0.33, 1);
      expect(result.timeline[1].homeControl).toBe(0.5);
      expect(result.timeline[1].awayControl).toBe(0.5);
    });

    test('TC-D04: minuteTotal=0 → homeControl=0.5', async () => {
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

      const result = await useCase.execute(3869685);

      result.timeline.forEach((point) => {
        expect(point.homeControl).toBe(0.5);
        expect(point.awayControl).toBe(0.5);
      });
    });
  });

  // ================================================================
  // 判定覆盖: avg_pass_length 为 null → 0
  // ================================================================
  describe('execute — avg_pass_length 判定覆盖', () => {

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

  // ================================================================
  // 模块接口边界值
  // ================================================================
  describe('模块接口边界值测试', () => {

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

    test('单队完全控球场景', async () => {
      useClient();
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
    });
  });
});
