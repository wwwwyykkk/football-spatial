/**
 * CalculateVoronoiUseCase 白盒单元测试
 *
 * 被测模块: CalculateVoronoiUseCase.execute()
 * 驱动模块: 测试函数本身
 * 桩模块: jest.fn() 模拟 ISpatialRepository
 *
 * 基本路径:
 *   BP-01: spatialRepo.calculateVoronoi 成功 + getControlMetrics 成功 → 正常返回
 *   BP-02: calculateVoronoi 抛出异常 → 异常传播
 *   BP-03: getControlMetrics 抛出异常 → 异常传播
 *
 * 判定覆盖:
 *   无显式判定语句，主要验证 delegate 调用链
 *
 * 条件覆盖:
 *   无显式条件分支
 */
import { CalculateVoronoiUseCase } from '../../../../src/use-cases/spatial-analysis/CalculateVoronoiUseCase';
import { ISpatialRepository } from '../../../../src/interfaces/repositories/ISpatialRepository';
import { VoronoiCell } from '../../../../src/domain/value-objects/VoronoiCell';

function createMockSpatialRepo(): jest.Mocked<ISpatialRepository> {
  return {
    getPlayerPositions: jest.fn(),
    getVoronoiForEvent: jest.fn(),
    savePlayerPositions: jest.fn(),
    saveVoronoiResult: jest.fn(),
    calculateVoronoi: jest.fn(),
    getControlMetrics: jest.fn(),
    getMatchControlMetrics: jest.fn(),
  };
}

function createCell(overrides: Partial<{
  playerId: number;
  playerName: string;
  teamType: 'home' | 'away';
  area: number;
}> = {}): VoronoiCell {
  return new VoronoiCell(
    overrides.playerId ?? 100,
    overrides.playerName ?? 'Test Player',
    overrides.teamType ?? 'home',
    overrides.area ?? 500,
    [[[0, 0], [60, 0], [60, 80], [0, 80], [0, 0]]]
  );
}

describe('CalculateVoronoiUseCase 白盒单元测试', () => {
  let useCase: CalculateVoronoiUseCase;
  let spatialRepo: jest.Mocked<ISpatialRepository>;

  beforeEach(() => {
    spatialRepo = createMockSpatialRepo();
    useCase = new CalculateVoronoiUseCase(spatialRepo);
  });

  // ================================================================
  // 基本路径 BP-01: 正常执行路径
  // ================================================================
  describe('execute — BP-01: 正常执行', () => {

    test('完整 Voronoi 计算流程，包含 cells 和 summary', async () => {
      const cells = [
        createCell({ playerId: 100, playerName: 'Player H1', teamType: 'home', area: 3000 }),
        createCell({ playerId: 101, playerName: 'Player H2', teamType: 'home', area: 2000 }),
        createCell({ playerId: 200, playerName: 'Player A1', teamType: 'away', area: 4600 }),
      ];

      const metrics = { homeControlRatio: 0.52, awayControlRatio: 0.48 };

      spatialRepo.calculateVoronoi.mockResolvedValue(cells);
      spatialRepo.getControlMetrics.mockResolvedValue(metrics);

      const result = await useCase.execute({ matchId: 3869685, eventUuid: 'event-001' });

      expect(result.eventUuid).toBe('event-001');
      expect(result.cells).toHaveLength(3);
      expect(result.cells[0].playerName).toBe('Player H1');
      expect(result.cells[2].playerName).toBe('Player A1');
      expect(result.summary.homeControlRatio).toBe(0.52);
      expect(result.summary.awayControlRatio).toBe(0.48);

      expect(spatialRepo.calculateVoronoi).toHaveBeenCalledWith(3869685, 'event-001');
      expect(spatialRepo.getControlMetrics).toHaveBeenCalledWith(3869685, 'event-001');
    });

    test('空 cells 数组返回空', async () => {
      spatialRepo.calculateVoronoi.mockResolvedValue([]);
      spatialRepo.getControlMetrics.mockResolvedValue({ homeControlRatio: 0.5, awayControlRatio: 0.5 });

      const result = await useCase.execute({ matchId: 3869685, eventUuid: 'event-empty' });

      expect(result.cells).toHaveLength(0);
      expect(result.summary.homeControlRatio).toBe(0.5);
    });

    test('大量 cells (22 名球员) 正常处理', async () => {
      const cells = Array.from({ length: 22 }, (_, i) =>
        createCell({
          playerId: 100 + i,
          playerName: `Player ${i + 1}`,
          teamType: i < 11 ? 'home' : 'away',
          area: 400 + i * 10,
        })
      );

      spatialRepo.calculateVoronoi.mockResolvedValue(cells);
      spatialRepo.getControlMetrics.mockResolvedValue({ homeControlRatio: 0.5, awayControlRatio: 0.5 });

      const result = await useCase.execute({ matchId: 1, eventUuid: 'full-squad' });

      expect(result.cells).toHaveLength(22);
    });
  });

  // ================================================================
  // 基本路径 BP-02: calculateVoronoi 异常传播
  // ================================================================
  describe('execute — BP-02: calculateVoronoi 异常路径', () => {

    test('calculateVoronoi 抛出异常应向上传播', async () => {
      const dbError = new Error('Database connection refused');
      spatialRepo.calculateVoronoi.mockRejectedValue(dbError);

      await expect(
        useCase.execute({ matchId: 3869685, eventUuid: 'event-err' })
      ).rejects.toThrow('Database connection refused');

      expect(spatialRepo.getControlMetrics).not.toHaveBeenCalled();
    });

    test('calculateVoronoi 抛出 TypeError', async () => {
      spatialRepo.calculateVoronoi.mockRejectedValue(new TypeError('Cannot read property of undefined'));

      await expect(
        useCase.execute({ matchId: 3869685, eventUuid: 'event-typeerr' })
      ).rejects.toThrow(TypeError);

      expect(spatialRepo.getControlMetrics).not.toHaveBeenCalled();
    });
  });

  // ================================================================
  // 基本路径 BP-03: getControlMetrics 异常传播
  // ================================================================
  describe('execute — BP-03: getControlMetrics 异常路径', () => {

    test('getControlMetrics 抛出异常应向上传播', async () => {
      spatialRepo.calculateVoronoi.mockResolvedValue([createCell()]);
      spatialRepo.getControlMetrics.mockRejectedValue(new Error('Metrics query failed'));

      await expect(
        useCase.execute({ matchId: 3869685, eventUuid: 'event-metrics-err' })
      ).rejects.toThrow('Metrics query failed');

      expect(spatialRepo.calculateVoronoi).toHaveBeenCalledTimes(1);
    });
  });

  // ================================================================
  // 模块接口边界值测试
  // ================================================================
  describe('模块接口边界值测试', () => {

    test('matchId=0 — 下边界', async () => {
      spatialRepo.calculateVoronoi.mockResolvedValue([]);
      spatialRepo.getControlMetrics.mockResolvedValue({ homeControlRatio: 0, awayControlRatio: 0 });

      const result = await useCase.execute({ matchId: 0, eventUuid: 'test-uuid' });

      expect(spatialRepo.calculateVoronoi).toHaveBeenCalledWith(0, 'test-uuid');
      expect(result.eventUuid).toBe('test-uuid');
    });

    test('matchId=2147483647 — INT32 上边界', async () => {
      spatialRepo.calculateVoronoi.mockResolvedValue([]);
      spatialRepo.getControlMetrics.mockResolvedValue({ homeControlRatio: 0, awayControlRatio: 0 });

      const result = await useCase.execute({ matchId: 2147483647, eventUuid: 'test-uuid' });

      expect(spatialRepo.calculateVoronoi).toHaveBeenCalledWith(2147483647, 'test-uuid');
      expect(result.eventUuid).toBe('test-uuid');
    });

    test('eventUuid="" — 空字符串 boundary', async () => {
      spatialRepo.calculateVoronoi.mockResolvedValue([]);
      spatialRepo.getControlMetrics.mockResolvedValue({ homeControlRatio: 0, awayControlRatio: 0 });

      const result = await useCase.execute({ matchId: 3869685, eventUuid: '' });

      expect(spatialRepo.calculateVoronoi).toHaveBeenCalledWith(3869685, '');
      expect(result.eventUuid).toBe('');
    });

    test('eventUuid 包含特殊字符', async () => {
      spatialRepo.calculateVoronoi.mockResolvedValue([]);
      spatialRepo.getControlMetrics.mockResolvedValue({ homeControlRatio: 0, awayControlRatio: 0 });

      const uuid = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
      const result = await useCase.execute({ matchId: 3869685, eventUuid: uuid });

      expect(spatialRepo.calculateVoronoi).toHaveBeenCalledWith(3869685, uuid);
      expect(result.eventUuid).toBe(uuid);
    });
  });
});
