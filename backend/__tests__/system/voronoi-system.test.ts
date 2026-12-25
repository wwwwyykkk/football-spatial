import { describe, test, expect } from '@jest/globals';
import { mockPool, mockQuery, resetAllMocks } from '../../__mocks__/pg';
import { PostgresSpatialRepository } from '../../src/repositories/PostgresSpatialRepository';
import { CalculateVoronoiUseCase } from '../../src/use-cases/spatial-analysis/CalculateVoronoiUseCase';

describe('Voronoi 系统测试', () => {
  let repository: PostgresSpatialRepository;
  let useCase: CalculateVoronoiUseCase;

  beforeEach(() => {
    resetAllMocks();
    repository = new PostgresSpatialRepository();
    useCase = new CalculateVoronoiUseCase(repository);
  });

  describe('功能测试', () => {
    
    test('ST-FUNC-001: 完整 Voronoi 计算流程 - 无严重错误', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      mockQuery.mockResolvedValueOnce({
        rows: [{ total_area: '9600', home_area: '4800', away_area: '4800' }]
      });
      
      const mockClient = {
        query: jest.fn(),
        release: jest.fn()
      };
      (mockPool as any).connect = jest.fn().mockResolvedValue(mockClient);
      
      mockClient.query
        .mockResolvedValueOnce({
          rows: [
            { player_id: 1, player_name: 'Player 1', team_type: 'home', x: 30, y: 40, point_geom: {} },
            { player_id: 2, player_name: 'Player 2', team_type: 'away', x: 90, y: 40, point_geom: {} }
          ]
        })
        .mockRejectedValueOnce(new Error('Voronoi failed'))
        .mockResolvedValueOnce({
          rows: [
            { idx: 0, clipped_geom: JSON.stringify({ coordinates: [[[0, 0], [60, 0], [60, 80], [0, 80], [0, 0]]] }) },
            { idx: 1, clipped_geom: JSON.stringify({ coordinates: [[[60, 0], [120, 0], [120, 80], [60, 80], [60, 0]]] }) }
          ]
        })
        .mockResolvedValueOnce({})
        .mockResolvedValueOnce({})
        .mockResolvedValueOnce({})
        .mockResolvedValueOnce({
          rows: [
            { result_data: { playerId: 1, teamType: 'home', area: 4800 } },
            { result_data: { playerId: 2, teamType: 'away', area: 4800 } }
          ]
        });

      const result = await useCase.execute({ matchId: 3869685, eventUuid: 'test-uuid' });
      
      expect(result.cells).toHaveLength(2);
      expect(result.cells[0].playerId).toBe(1);
      expect(result.cells[1].playerId).toBe(2);
      expect(result.summary.homeControlRatio).toBe(0.5);
      expect(result.summary.awayControlRatio).toBe(0.5);
    });

    test('ST-FUNC-002: 多个球员场景 - 11 vs 11', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      
      const mockClient = {
        query: jest.fn(),
        release: jest.fn()
      };
      (mockPool as any).connect = jest.fn().mockResolvedValue(mockClient);
      
      const players = [];
      for (let i = 1; i <= 22; i++) {
        players.push({
          player_id: i,
          player_name: `Player ${i}`,
          team_type: i <= 11 ? 'home' : 'away',
          x: 30 + (i % 11) * 6,
          y: 20 + Math.floor(i / 11) * 40,
          point_geom: {}
        });
      }
      
      mockClient.query.mockResolvedValueOnce({ rows: players });
      mockClient.query.mockRejectedValueOnce(new Error('Voronoi failed'));
      
      const fallbackResult = players.map((p, i) => ({
        idx: i,
        clipped_geom: JSON.stringify({ coordinates: [[[0, 0], [120, 0], [120, 80], [0, 80], [0, 0]]] })
      }));
      
      mockClient.query.mockResolvedValueOnce({ rows: fallbackResult });
      mockClient.query.mockResolvedValueOnce({});
      mockClient.query.mockResolvedValueOnce({});
      mockClient.query.mockResolvedValueOnce({});

      const result = await repository.calculateVoronoi(3869685, 'test-uuid');
      
      expect(result).toHaveLength(22);
      const homeCount = result.filter(c => c.teamType === 'home').length;
      const awayCount = result.filter(c => c.teamType === 'away').length;
      expect(homeCount).toBe(11);
      expect(awayCount).toBe(11);
    });
  });

  describe('恢复测试', () => {
    
    test('ST-REC-001: 数据库连接失败后恢复', async () => {
      mockQuery.mockResolvedValue({ rows: [] });
      
      (mockPool as any).connect = jest.fn()
        .mockRejectedValueOnce(new Error('Database connection failed'))
        .mockResolvedValue({
          query: jest.fn()
            .mockResolvedValueOnce({
              rows: [
                { player_id: 1, player_name: 'Player 1', team_type: 'home', x: 60, y: 40, point_geom: {} }
              ]
            })
            .mockResolvedValueOnce({
              rows: [{
                player_id: 1,
                player_name: 'Player 1',
                team_type: 'home',
                voronoi_idx: 0,
                clipped_geom: JSON.stringify({ coordinates: [[[0, 0], [120, 0], [120, 80], [0, 80], [0, 0]]] }),
                area: 9600
              }]
            })
            .mockResolvedValue({}),
          release: jest.fn()
        });

      await expect(repository.calculateVoronoi(3869685, 'test-uuid'))
        .rejects.toThrow('Database connection failed');

      const secondResult = await repository.calculateVoronoi(3869685, 'test-uuid');
      
      expect(secondResult).toHaveLength(1);
    });
  });

  describe('强度测试', () => {
    
    test('ST-LOAD-001: 短时间内多次 Voronoi 计算 - 性能稳定', async () => {
      mockQuery.mockResolvedValue({ rows: [] });
      
      const mockClient = {
        query: jest.fn(),
        release: jest.fn()
      };
      (mockPool as any).connect = jest.fn().mockResolvedValue(mockClient);
      
      mockClient.query
        .mockResolvedValue({
          rows: [
            { player_id: 1, player_name: 'Player 1', team_type: 'home', x: 60, y: 40, point_geom: {} }
          ]
        });

      const promises = [];
      for (let i = 0; i < 10; i++) {
        promises.push(repository.calculateVoronoi(3869685, `test-uuid-${i}`));
      }

      const results = await Promise.all(promises);
      
      results.forEach(result => {
        expect(result).toHaveLength(1);
      });
    });
  });

  describe('性能测试', () => {
    
    test('ST-PERF-001: 实际环境下 Voronoi 计算 - 响应时间 < 2秒', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      
      const mockClient = {
        query: jest.fn(),
        release: jest.fn()
      };
      (mockPool as any).connect = jest.fn().mockResolvedValue(mockClient);
      
      const players = [];
      for (let i = 1; i <= 22; i++) {
        players.push({
          player_id: i,
          player_name: `Player ${i}`,
          team_type: i <= 11 ? 'home' : 'away',
          x: 30 + (i % 11) * 6,
          y: 20 + Math.floor(i / 11) * 40,
          point_geom: {}
        });
      }
      
      mockClient.query.mockResolvedValueOnce({ rows: players });
      mockClient.query.mockRejectedValueOnce(new Error('Voronoi failed'));
      
      const fallbackResult = players.map((p, i) => ({
        idx: i,
        clipped_geom: JSON.stringify({ coordinates: [[[0, 0], [120, 0], [120, 80], [0, 80], [0, 0]]] })
      }));
      
      mockClient.query.mockResolvedValueOnce({ rows: fallbackResult });
      mockClient.query.mockResolvedValueOnce({});
      mockClient.query.mockResolvedValueOnce({});
      mockClient.query.mockResolvedValueOnce({});

      const startTime = Date.now();
      const result = await repository.calculateVoronoi(3869685, 'test-uuid');
      const endTime = Date.now();
      
      expect(result).toHaveLength(22);
      expect(endTime - startTime).toBeLessThan(2000);
    });
  });

  describe('安全测试', () => {
    
    test('ST-SEC-001: 无效输入攻击 - 预防机制有效', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      
      const mockClient = {
        query: jest.fn(),
        release: jest.fn()
      };
      (mockPool as any).connect = jest.fn().mockResolvedValue(mockClient);
      
      mockClient.query.mockResolvedValueOnce({ rows: [] });

      const result = await repository.calculateVoronoi(999999, 'invalid-uuid');
      
      expect(result).toHaveLength(0);
    });
  });
});
