/**
 * SpatialCalculationService 白盒单元测试
 * 覆盖: computeVoronoi, calculatePitchControl, generateHeatmap
 */

import { mockPool, mockQuery, resetAllMocks } from '../../../__mocks__/pg';
import { SpatialCalculationService } from '../../../src/services/SpatialCalculationService';

describe('SpatialCalculationService 白盒单元测试', () => {
  let service: SpatialCalculationService;

  beforeEach(() => {
    resetAllMocks();
    service = new SpatialCalculationService();
  });

  describe('computeVoronoi — 判定覆盖', () => {

    test('传入22个球员返回22个Voronoi多边形', () => {
      const players: Array<{ playerId: number; x: number; y: number }> = [];
      for (let i = 0; i < 11; i++) {
        players.push({ playerId: 100 + i, x: 10 + i * 5, y: 20 + i * 3 });
        players.push({ playerId: 200 + i, x: 110 - i * 5, y: 60 - i * 3 });
      }

      const result = service.computeVoronoi(players);

      expect(result).toHaveLength(22);
      result.forEach((cell, i) => {
        expect(cell.playerId).toBe(players[i].playerId);
        expect(cell.area).toBeGreaterThan(0);
        expect(cell.geometry).toBeDefined();
        expect(cell.geometry.length).toBeGreaterThan(0);
      });
    });

    test('传入空数组返回空', () => {
      const result = service.computeVoronoi([]);
      expect(result).toHaveLength(0);
    });

    test('传入单个球员', () => {
      const result = service.computeVoronoi([
        { playerId: 100, x: 60, y: 40 }
      ]);
      expect(result).toHaveLength(1);
      expect(result[0].playerId).toBe(100);
    });
  });

  describe('calculatePitchControl — 判定覆盖', () => {

    test('有事件数据返回120x80网格', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [
          { geom: '{"type":"Point","coordinates":[30,40]}', event_type: 'Pass' },
          { geom: '{"type":"Point","coordinates":[60,40]}', event_type: 'Pass' },
          { geom: '{"type":"Point","coordinates":[90,40]}', event_type: 'Shot' },
        ]
      });

      const result = await service.calculatePitchControl(3869685, 30);

      expect(result).toBeDefined();
      expect(Array.isArray(result)).toBe(true);
      expect(result.length).toBe(80);
    });

    test('无事件数据时返回空网格', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });

      const result = await service.calculatePitchControl(3869685, 30);

      expect(result).toBeDefined();
      expect(Array.isArray(result)).toBe(true);
    });
  });

  describe('generateHeatmap — 球队参数判定覆盖', () => {

    test('teamType=home', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [
        { geom: '{"type":"Point","coordinates":[30,40]}' },
        { geom: '{"type":"Point","coordinates":[35,45]}' },
        { geom: '{"type":"Point","coordinates":[40,50]}' },
      ]});

      const result = await service.generateHeatmap(3869685, 'home');

      expect(result).toBeInstanceOf(Array);
      expect(result.length).toBe(80);
      expect(result[0].length).toBe(120);
    });

    test('teamType=away', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });

      const result = await service.generateHeatmap(3869685, 'away');

      expect(result).toBeInstanceOf(Array);
      expect(result.length).toBe(80);
      expect(result[0].length).toBe(120);
    });
  });
});
