import { mockPool, mockQuery, resetAllMocks } from '../../__mocks__/pg';
import { PostgresSpatialRepository } from '../../src/repositories/PostgresSpatialRepository';
import { CalculateVoronoiUseCase } from '../../src/use-cases/spatial-analysis/CalculateVoronoiUseCase';

describe('Voronoi 集成测试', () => {
  let repository: PostgresSpatialRepository;
  let useCase: CalculateVoronoiUseCase;

  beforeEach(() => {
    resetAllMocks();
    repository = new PostgresSpatialRepository();
    useCase = new CalculateVoronoiUseCase(repository);
  });

  describe('仓储层 + 用例层集成测试', () => {
    
    test('IT-VOR-001: 仓储层 + 用例层 - Voronoi 数据和控制率正确返回', async () => {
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
        .mockResolvedValueOnce({})
        .mockResolvedValueOnce({
          rows: [
            { result_data: { playerId: 1, teamType: 'home', area: 4800 } },
            { result_data: { playerId: 2, teamType: 'away', area: 4800 } }
          ]
        });

      const result = await useCase.execute({ matchId: 3869685, eventUuid: 'test-uuid' });
      
      expect(result.cells).toHaveLength(2);
      expect(result.summary.homeControlRatio).toBe(0.5);
      expect(result.summary.awayControlRatio).toBe(0.5);
    });

    test('IT-VOR-004: 缓存集成测试 - 多次调用 calculateVoronoi', async () => {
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

      const firstResult = await repository.calculateVoronoi(3869685, 'test-uuid');
      
      mockQuery.mockClear();
      mockQuery.mockResolvedValueOnce({
        rows: [
          {
            player_id: 1,
            player_name: 'Player 1',
            team_type: 'home',
            area_sqm: 4800,
            geom_json: JSON.stringify({ type: 'Polygon', coordinates: [[[0, 0], [60, 0], [60, 80], [0, 80], [0, 0]]] })
          },
          {
            player_id: 2,
            player_name: 'Player 2',
            team_type: 'away',
            area_sqm: 4800,
            geom_json: JSON.stringify({ type: 'Polygon', coordinates: [[[60, 0], [120, 0], [120, 80], [60, 80], [60, 0]]] })
          }
        ]
      });

      const secondResult = await repository.calculateVoronoi(3869685, 'test-uuid');
      
      expect(firstResult).toHaveLength(2);
      expect(secondResult).toHaveLength(2);
      expect(mockQuery).toHaveBeenCalledTimes(1);
    });

    test('IT-VOR-006: 错误处理集成 - 数据库连接失败', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      
      (mockPool as any).connect = jest.fn().mockRejectedValueOnce(new Error('Database connection failed'));

      await expect(repository.calculateVoronoi(3869685, 'test-uuid'))
        .rejects.toThrow('Database connection failed');
    });
  });

  describe('数据一致性测试', () => {
    
    test('IT-VOR-005: 球员位置数据变化后缓存正确失效', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      
      const mockClient = {
        query: jest.fn(),
        release: jest.fn()
      };
      (mockPool as any).connect = jest.fn().mockResolvedValue(mockClient);
      
      mockClient.query
        .mockResolvedValueOnce({
          rows: [
            { player_id: 1, player_name: 'Player 1', team_type: 'home', x: 30, y: 40, point_geom: {} }
          ]
        })
        .mockResolvedValueOnce({
          rows: [
            {
              player_id: 1,
              player_name: 'Player 1',
              team_type: 'home',
              voronoi_idx: 0,
              clipped_geom: JSON.stringify({ coordinates: [[[0, 0], [120, 0], [120, 80], [0, 80], [0, 0]]] }),
              area: 9600
            }
          ]
        })
        .mockResolvedValueOnce({})
        .mockResolvedValueOnce({})
        .mockResolvedValueOnce({});

      await repository.savePlayerPositions(
        [{ playerId: 1, teamType: 'home', isActor: false, isKeeper: false, x: 60, y: 40 }],
        3869685,
        'test-uuid'
      );

      expect(mockClient.query).toHaveBeenCalledWith(
        expect.stringContaining('DELETE FROM voronoi_cells'),
        expect.anything()
      );
    });
  });
});
