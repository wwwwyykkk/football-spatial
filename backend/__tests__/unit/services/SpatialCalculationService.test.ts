/**
 * SpatialCalculationService 单元测试
 * 覆盖: generateHeatmap（PostGIS 网格聚合 + 80×120 矩阵组装）
 */

import { mockQuery, resetAllMocks } from '../../../__mocks__/pg';
import { SpatialCalculationService } from '../../../src/services/SpatialCalculationService';

describe('SpatialCalculationService 单元测试', () => {
  let service: SpatialCalculationService;

  beforeEach(() => {
    resetAllMocks();
    service = new SpatialCalculationService();
  });

  describe('generateHeatmap — 空间聚合与归一化', () => {

    test('按网格计数归一化到 80×120 矩阵', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [
          { x: 30, y: 40, cnt: 2 },
          { x: 60, y: 40, cnt: 1 },
        ],
      });

      const result = await service.generateHeatmap(3869685, 'home');

      expect(result).toHaveLength(80);
      expect(result[0]).toHaveLength(120);
      expect(result[40][30]).toBeCloseTo(2 / 3, 5);
      expect(result[40][60]).toBeCloseTo(1 / 3, 5);
      expect(result[0][0]).toBe(0);

      // 聚合必须在 PostGIS 侧完成
      const sql = mockQuery.mock.calls[0][0] as string;
      expect(sql).toContain('ST_SnapToGrid');
      expect(sql).toContain('GROUP BY cell');
      expect(mockQuery.mock.calls[0][1]).toEqual([3869685, 'home', 120, 80]);
    });

    test('无数据时返回全零矩阵', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });

      const result = await service.generateHeatmap(3869685, 'away');

      expect(result).toHaveLength(80);
      expect(result[0]).toHaveLength(120);
      expect(result[40][40]).toBe(0);
      expect(mockQuery.mock.calls[0][1]).toEqual([3869685, 'away', 120, 80]);
    });

    test('越界网格单元被忽略', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [
          { x: 120, y: 80, cnt: 1 },
          { x: -1, y: 10, cnt: 1 },
          { x: 10, y: 10, cnt: 1 },
        ],
      });

      const result = await service.generateHeatmap(3869685, 'home');

      expect(result[10][10]).toBeGreaterThan(0);
      expect(result[10][10]).toBeLessThanOrEqual(1);
    });
  });
});
