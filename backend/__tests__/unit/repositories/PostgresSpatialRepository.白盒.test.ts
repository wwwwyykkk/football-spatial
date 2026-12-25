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
          area_sqm: 100,
          geom_json: JSON.stringify({
            type: 'Polygon',
            coordinates: [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]]
          })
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
          area_sqm: 100,
          geom_json: JSON.stringify({
            type: 'Polygon',
            coordinates: [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]]
          })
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
      expect(mockClient.query).toHaveBeenCalledTimes(7);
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
        rows: [{ total_area: '5000', home_area: '3000', away_area: '2000' }]
      });

      const result = await repository.getControlMetrics(3869685, 'test-uuid');
      
      expect(result.homeControlRatio).toBe(0.6);
      expect(result.awayControlRatio).toBe(0.4);
    });

    test('UT-CTRL-002: 判定覆盖 - 无 Voronoi 缓存时先计算再按面积汇总', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{ total_area: '0', home_area: '0', away_area: '0' }]
      });
      mockQuery.mockResolvedValueOnce({
        rows: [{ total_area: '5000', home_area: '2500', away_area: '2500' }]
      });
      const calculateSpy = jest.spyOn(repository, 'calculateVoronoi').mockResolvedValue([
        { playerId: 1, playerName: 'H1', teamType: 'home', area: 2500, geometry: [] },
        { playerId: 2, playerName: 'A1', teamType: 'away', area: 2500, geometry: [] }
      ]);

      const result = await repository.getControlMetrics(3869685, 'test-uuid');

      expect(calculateSpy).toHaveBeenCalledTimes(1);
      expect(result.homeControlRatio).toBe(0.5);
      expect(result.awayControlRatio).toBe(0.5);
      calculateSpy.mockRestore();
    });

    test('UT-CTRL-003: 条件覆盖 - 无位置数据时返回 50/50', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{ total_area: '0', home_area: '0', away_area: '0' }]
      });
      mockQuery.mockResolvedValueOnce({
        rows: [{ total_area: '0', home_area: '0', away_area: '0' }]
      });
      const calculateSpy = jest.spyOn(repository, 'calculateVoronoi').mockResolvedValue([]);

      const result = await repository.getControlMetrics(3869685, 'test-uuid');

      expect(result.homeControlRatio).toBe(0.5);
      expect(result.awayControlRatio).toBe(0.5);
      calculateSpy.mockRestore();
    });

    test('UT-CTRL-004: 条件覆盖 - 只有主队面积时主队控制率=1', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{ total_area: '0', home_area: '0', away_area: '0' }]
      });
      mockQuery.mockResolvedValueOnce({
        rows: [{ total_area: '4800', home_area: '4800', away_area: '0' }]
      });
      const calculateSpy = jest.spyOn(repository, 'calculateVoronoi').mockResolvedValue([
        { playerId: 1, playerName: 'H1', teamType: 'home', area: 4800, geometry: [] }
      ]);

      const result = await repository.getControlMetrics(3869685, 'test-uuid');

      expect(result.homeControlRatio).toBe(1);
      expect(result.awayControlRatio).toBe(0);
      calculateSpy.mockRestore();
    });

    test('UT-CTRL-005: 条件覆盖 - 只有客队面积时客队控制率=1', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{ total_area: '0', home_area: '0', away_area: '0' }]
      });
      mockQuery.mockResolvedValueOnce({
        rows: [{ total_area: '4800', home_area: '0', away_area: '4800' }]
      });
      const calculateSpy = jest.spyOn(repository, 'calculateVoronoi').mockResolvedValue([
        { playerId: 1, playerName: 'A1', teamType: 'away', area: 4800, geometry: [] }
      ]);

      const result = await repository.getControlMetrics(3869685, 'test-uuid');

      expect(result.homeControlRatio).toBe(0);
      expect(result.awayControlRatio).toBe(1);
      calculateSpy.mockRestore();
    });

    test('UT-CTRL-006: 判定覆盖 - 总面积=0的边界情况', async () => {
      mockQuery.mockResolvedValue({
        rows: [{ total_area: '0', home_area: '0', away_area: '0' }]
      });
      const calculateSpy = jest.spyOn(repository, 'calculateVoronoi').mockResolvedValue([]);

      const result = await repository.getControlMetrics(3869685, 'test-uuid');
      
      expect(result.homeControlRatio).toBe(0.5);
      expect(result.awayControlRatio).toBe(0.5);
      calculateSpy.mockRestore();
    });
  });
});
