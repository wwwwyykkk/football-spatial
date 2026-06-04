import { mockPool, mockQuery, resetAllMocks } from '../../../__mocks__/pg';
import { PostgresSpatialRepository } from '../../../src/repositories/PostgresSpatialRepository';

describe('PostgresSpatialRepository 白盒单元测试', () => {
  let repository: PostgresSpatialRepository;

  beforeEach(() => {
    resetAllMocks();
    repository = new PostgresSpatialRepository();
  });

  describe('calculateVoronoi - 白盒测试', () => {
    
    test('UT-VOR-001: 语句覆盖 - 正常缓存命中', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{
          player_id: 1,
          player_name: 'Player 1',
          team_type: 'home',
          area: 100,
          result_data: {
            playerId: 1,
            playerName: 'Player 1',
            teamType: 'home',
            area: 100,
            geometry: [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]]
          }
        }]
      });

      const result = await repository.calculateVoronoi(3869685, 'test-uuid');
      
      expect(result).toHaveLength(1);
      expect(mockQuery).toHaveBeenCalledTimes(1);
    });

    test('UT-VOR-002: 判定覆盖 - 无缓存且球员数量=0', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      mockQuery.mockResolvedValueOnce({ rows: [] });
      
      const mockClient = {
        query: jest.fn(),
        release: jest.fn()
      };
      (mockPool as any).connect = jest.fn().mockResolvedValue(mockClient);
      
      mockClient.query
        .mockResolvedValueOnce({ rows: [] });

      const result = await repository.calculateVoronoi(3869685, 'test-uuid');
      
      expect(result).toHaveLength(0);
    });

    test('UT-VOR-003: 判定覆盖 - 无缓存且球员数量=1', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      
      const mockClient = {
        query: jest.fn(),
        release: jest.fn()
      };
      (mockPool as any).connect = jest.fn().mockResolvedValue(mockClient);
      
      mockClient.query
        .mockResolvedValueOnce({
          rows: [{
            player_id: 1,
            player_name: 'Player 1',
            team_type: 'home',
            x: 60,
            y: 40,
            point_geom: {}
          }]
        });

      const result = await repository.calculateVoronoi(3869685, 'test-uuid');
      
      expect(result).toHaveLength(1);
      expect(result[0].area).toBe(9600);
    });

    test('UT-VOR-004: 判定覆盖 - 空间连接成功路径', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      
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
        .mockResolvedValueOnce({
          rows: [
            {
              player_id: 1,
              player_name: 'Player 1',
              team_type: 'home',
              voronoi_idx: 0,
              clipped_geom: JSON.stringify({ coordinates: [[[0, 0], [60, 0], [60, 80], [0, 80], [0, 0]]] }),
              area: 4800
            },
            {
              player_id: 2,
              player_name: 'Player 2',
              team_type: 'away',
              voronoi_idx: 1,
              clipped_geom: JSON.stringify({ coordinates: [[[60, 0], [120, 0], [120, 80], [60, 80], [60, 0]]] }),
              area: 4800
            }
          ]
        })
        .mockResolvedValueOnce({})
        .mockResolvedValueOnce({})
        .mockResolvedValueOnce({});

      const result = await repository.calculateVoronoi(3869685, 'test-uuid');
      
      expect(result).toHaveLength(2);
    });

    test('UT-VOR-005: 判定覆盖 - 空间连接失败使用降级方案', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      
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
        .mockRejectedValueOnce(new Error('Voronoi spatial join failed'))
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

    test('UT-VOR-006: 条件覆盖 - 有球员有缓存', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{
          player_id: 1,
          player_name: 'Player 1',
          team_type: 'home',
          area: 100,
          result_data: {
            playerId: 1,
            playerName: 'Player 1',
            teamType: 'home',
            area: 100,
            geometry: [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]]
          }
        }]
      });

      const result = await repository.calculateVoronoi(3869685, 'test-uuid');
      
      expect(result).toHaveLength(1);
      expect(mockQuery).toHaveBeenCalledTimes(1);
    });

    test('UT-VOR-007: 条件覆盖 - 无球员无缓存', async () => {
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

    test('UT-VOR-008: 基本路径测试 - 完整路径无缓存→有球员→空间连接成功→保存缓存', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      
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
        .mockResolvedValueOnce({
          rows: [
            {
              player_id: 1,
              player_name: 'Player 1',
              team_type: 'home',
              voronoi_idx: 0,
              clipped_geom: JSON.stringify({ coordinates: [[[0, 0], [60, 0], [60, 80], [0, 80], [0, 0]]] }),
              area: 4800
            },
            {
              player_id: 2,
              player_name: 'Player 2',
              team_type: 'away',
              voronoi_idx: 1,
              clipped_geom: JSON.stringify({ coordinates: [[[60, 0], [120, 0], [120, 80], [60, 80], [60, 0]]] }),
              area: 4800
            }
          ]
        })
        .mockResolvedValueOnce({})
        .mockResolvedValueOnce({})
        .mockResolvedValueOnce({});

      const result = await repository.calculateVoronoi(3869685, 'test-uuid');
      
      expect(result).toHaveLength(2);
      expect(mockClient.query).toHaveBeenCalledTimes(5);
    });

    test('UT-VOR-009: 基本路径测试 - 完整路径无缓存→有球员→空间连接失败→降级方案', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      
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
        .mockRejectedValueOnce(new Error('Voronoi spatial join failed'))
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

    test('UT-VOR-010: 条件组合覆盖 - 各种边界条件组合', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      
      const mockClient = {
        query: jest.fn(),
        release: jest.fn()
      };
      (mockPool as any).connect = jest.fn().mockResolvedValue(mockClient);
      
      mockClient.query
        .mockResolvedValueOnce({
          rows: [
            { player_id: 1000000, player_name: 'Test Player', team_type: 'home', x: 0, y: 0, point_geom: {} },
            { player_id: 9999999, player_name: 'Test Player 2', team_type: 'away', x: 120, y: 80, point_geom: {} }
          ]
        })
        .mockRejectedValueOnce(new Error('Invalid geometry'))
        .mockResolvedValueOnce({
          rows: [
            { idx: 0, clipped_geom: null },
            { idx: 1, clipped_geom: 'invalid-json' }
          ]
        })
        .mockResolvedValueOnce({})
        .mockResolvedValueOnce({})
        .mockResolvedValueOnce({});

      const result = await repository.calculateVoronoi(3869685, 'test-uuid');
      
      expect(result).toHaveLength(2);
    });
  });

  describe('getControlMetrics - 白盒测试', () => {
    
    test('UT-CTRL-001: 语句覆盖 - 有 Voronoi 缓存基于面积计算', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [
          { result_data: { playerId: 1, teamType: 'home', area: 3000 } },
          { result_data: { playerId: 2, teamType: 'away', area: 2000 } }
        ]
      });

      const result = await repository.getControlMetrics(3869685, 'test-uuid');
      
      expect(result.homeControlRatio).toBe(0.6);
      expect(result.awayControlRatio).toBe(0.4);
    });

    test('UT-CTRL-002: 判定覆盖 - 无 Voronoi 缓存基于球员数量计算', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      mockQuery.mockResolvedValueOnce({
        rows: [
          { team_type: 'home', count: 5 },
          { team_type: 'away', count: 5 }
        ]
      });

      const result = await repository.getControlMetrics(3869685, 'test-uuid');
      
      expect(result.homeControlRatio).toBe(0.5);
      expect(result.awayControlRatio).toBe(0.5);
    });

    test('UT-CTRL-003: 条件覆盖 - 主队球员=0, 客队球员=11', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      mockQuery.mockResolvedValueOnce({
        rows: [{ team_type: 'away', count: 11 }]
      });

      const result = await repository.getControlMetrics(3869685, 'test-uuid');
      
      expect(result.homeControlRatio).toBe(0);
      expect(result.awayControlRatio).toBe(1);
    });

    test('UT-CTRL-004: 条件覆盖 - 主队球员=11, 客队球员=0', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      mockQuery.mockResolvedValueOnce({
        rows: [{ team_type: 'home', count: 11 }]
      });

      const result = await repository.getControlMetrics(3869685, 'test-uuid');
      
      expect(result.homeControlRatio).toBe(1);
      expect(result.awayControlRatio).toBe(0);
    });

    test('UT-CTRL-005: 条件覆盖 - 主队球员=5, 客队球员=5', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      mockQuery.mockResolvedValueOnce({
        rows: [
          { team_type: 'home', count: 5 },
          { team_type: 'away', count: 5 }
        ]
      });

      const result = await repository.getControlMetrics(3869685, 'test-uuid');
      
      expect(result.homeControlRatio).toBe(0.5);
      expect(result.awayControlRatio).toBe(0.5);
    });

    test('UT-CTRL-006: 判定覆盖 - 总面积=0的边界情况', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [
          { result_data: { playerId: 1, teamType: 'home', area: 0 } },
          { result_data: { playerId: 2, teamType: 'away', area: 0 } }
        ]
      });

      const result = await repository.getControlMetrics(3869685, 'test-uuid');
      
      expect(result.homeControlRatio).toBe(0.5);
      expect(result.awayControlRatio).toBe(0.5);
    });
  });
});
