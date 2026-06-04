import { describe, test, expect } from '@jest/globals';
import { mockPool, mockQuery, resetAllMocks } from '../../__mocks__/pg';
import { PostgresSpatialRepository } from '../../src/repositories/PostgresSpatialRepository';

describe('Voronoi 黑盒测试', () => {
  let repository: PostgresSpatialRepository;

  beforeEach(() => {
    resetAllMocks();
    repository = new PostgresSpatialRepository();
  });

  describe('边界值分析测试 (BVA)', () => {
    
    test('BVA-VOR-001: 球员数量最小值 - 0 个球员', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      mockQuery.mockResolvedValueOnce({ rows: [] });
      
      const mockClient = {
        query: jest.fn(),
        release: jest.fn()
      };
      (mockPool as any).connect = jest.fn().mockResolvedValue(mockClient);
      
      mockClient.query.mockResolvedValueOnce({ rows: [] });

      const result = await repository.calculateVoronoi(3869685, 'test-uuid');
      
      expect(result).toHaveLength(0);
    });

    test('BVA-VOR-002: 球员数量最小值 +1 - 1 个球员', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      
      const mockClient = {
        query: jest.fn(),
        release: jest.fn()
      };
      (mockPool as any).connect = jest.fn().mockResolvedValue(mockClient);
      
      mockClient.query
        .mockResolvedValueOnce({
          rows: [
            { player_id: 1, player_name: 'Player 1', team_type: 'home', x: 60, y: 40, point_geom: {} }
          ]
        });

      const result = await repository.calculateVoronoi(3869685, 'test-uuid');
      
      expect(result).toHaveLength(1);
      expect(result[0].area).toBe(9600);
    });

    test('BVA-VOR-003: 球员数量正常值 - 22 个球员 (11 vs 11)', async () => {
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
    });

    test('BVA-VOR-004: 坐标边界值 - x=0, y=0', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      
      const mockClient = {
        query: jest.fn(),
        release: jest.fn()
      };
      (mockPool as any).connect = jest.fn().mockResolvedValue(mockClient);
      
      mockClient.query
        .mockResolvedValueOnce({
          rows: [
            { player_id: 1, player_name: 'Player 1', team_type: 'home', x: 0, y: 0, point_geom: {} },
            { player_id: 2, player_name: 'Player 2', team_type: 'away', x: 120, y: 80, point_geom: {} }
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
        .mockResolvedValueOnce({});

      const result = await repository.calculateVoronoi(3869685, 'test-uuid');
      
      expect(result).toHaveLength(2);
    });

    test('BVA-VOR-005: 坐标边界值 - x=120, y=80', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      
      const mockClient = {
        query: jest.fn(),
        release: jest.fn()
      };
      (mockPool as any).connect = jest.fn().mockResolvedValue(mockClient);
      
      mockClient.query
        .mockResolvedValueOnce({
          rows: [
            { player_id: 1, player_name: 'Player 1', team_type: 'home', x: 120, y: 80, point_geom: {} }
          ]
        });

      const result = await repository.calculateVoronoi(3869685, 'test-uuid');
      
      expect(result).toHaveLength(1);
      expect(result[0].area).toBe(9600);
    });

    test('BVA-VOR-006: 坐标边界值 +1 - x=121, y=81', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      
      const mockClient = {
        query: jest.fn(),
        release: jest.fn()
      };
      (mockPool as any).connect = jest.fn().mockResolvedValue(mockClient);
      
      mockClient.query
        .mockResolvedValueOnce({
          rows: [
            { player_id: 1, player_name: 'Player 1', team_type: 'home', x: 121, y: 81, point_geom: {} }
          ]
        });

      const result = await repository.calculateVoronoi(3869685, 'test-uuid');
      
      expect(result).toHaveLength(1);
    });

    test('BVA-VOR-007: 面积边界值 - 面积 = 0', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{
          result_data: { playerId: 1, teamType: 'home', area: 0, geometry: [[[0, 0], [120, 0], [120, 80], [0, 80], [0, 0]]] }
        }]
      });

      const result = await repository.getControlMetrics(3869685, 'test-uuid');
      
      expect(result.homeControlRatio).toBe(0.5);
      expect(result.awayControlRatio).toBe(0.5);
    });

    test('BVA-VOR-008: 面积边界值 - 面积 = 9600 (球场总面积)', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{
          result_data: { playerId: 1, teamType: 'home', area: 9600, geometry: [[[0, 0], [120, 0], [120, 80], [0, 80], [0, 0]]] }
        }]
      });

      const result = await repository.getControlMetrics(3869685, 'test-uuid');
      
      expect(result.homeControlRatio).toBe(1);
      expect(result.awayControlRatio).toBe(0);
    });
  });

  describe('等价类划分测试 (EC)', () => {
    
    test('EC-VOR-001: 有效完整比赛 - 22 个球员位置', async () => {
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
    });

    test('EC-VOR-002: 有效部分比赛 - 10 个球员位置', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      
      const mockClient = {
        query: jest.fn(),
        release: jest.fn()
      };
      (mockPool as any).connect = jest.fn().mockResolvedValue(mockClient);
      
      const players = [];
      for (let i = 1; i <= 10; i++) {
        players.push({
          player_id: i,
          player_name: `Player ${i}`,
          team_type: 'home',
          x: 30 + i * 6,
          y: 40,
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
      
      expect(result).toHaveLength(10);
    });

    test('EC-VOR-003: 无效空数据 - 0 个球员', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      mockQuery.mockResolvedValueOnce({ rows: [] });
      
      const mockClient = {
        query: jest.fn(),
        release: jest.fn()
      };
      (mockPool as any).connect = jest.fn().mockResolvedValue(mockClient);
      
      mockClient.query.mockResolvedValueOnce({ rows: [] });

      const result = await repository.calculateVoronoi(3869685, 'test-uuid');
      
      expect(result).toHaveLength(0);
    });

    test('EC-VOR-004: 无效单球员 - 1 个球员', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      
      const mockClient = {
        query: jest.fn(),
        release: jest.fn()
      };
      (mockPool as any).connect = jest.fn().mockResolvedValue(mockClient);
      
      mockClient.query.mockResolvedValueOnce({
        rows: [
          { player_id: 1, player_name: 'Player 1', team_type: 'home', x: 60, y: 40, point_geom: {} }
        ]
      });

      const result = await repository.calculateVoronoi(3869685, 'test-uuid');
      
      expect(result).toHaveLength(1);
      expect(result[0].area).toBe(9600);
    });

    test('EC-VOR-005: 主队类型等价类', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      
      const mockClient = {
        query: jest.fn(),
        release: jest.fn()
      };
      (mockPool as any).connect = jest.fn().mockResolvedValue(mockClient);
      
      mockClient.query.mockResolvedValueOnce({
        rows: [
          { player_id: 1, player_name: 'Player 1', team_type: 'home', x: 60, y: 40, point_geom: {} }
        ]
      });

      const result = await repository.calculateVoronoi(3869685, 'test-uuid');
      
      expect(result[0].teamType).toBe('home');
    });

    test('EC-VOR-006: 客队类型等价类', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      
      const mockClient = {
        query: jest.fn(),
        release: jest.fn()
      };
      (mockPool as any).connect = jest.fn().mockResolvedValue(mockClient);
      
      mockClient.query.mockResolvedValueOnce({
        rows: [
          { player_id: 1, player_name: 'Player 1', team_type: 'away', x: 60, y: 40, point_geom: {} }
        ]
      });

      const result = await repository.calculateVoronoi(3869685, 'test-uuid');
      
      expect(result[0].teamType).toBe('away');
    });

    test('EC-API-001: 有效 matchId', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      
      const mockClient = {
        query: jest.fn(),
        release: jest.fn()
      };
      (mockPool as any).connect = jest.fn().mockResolvedValue(mockClient);
      
      mockClient.query.mockResolvedValueOnce({
        rows: [
          { player_id: 1, player_name: 'Player 1', team_type: 'home', x: 60, y: 40, point_geom: {} }
        ]
      });

      const result = await repository.calculateVoronoi(3869685, 'test-uuid');
      
      expect(result).toHaveLength(1);
    });
  });
});
