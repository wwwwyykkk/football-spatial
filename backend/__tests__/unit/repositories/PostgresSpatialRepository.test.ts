/**
 * PostgresSpatialRepository 白盒单元测试
 * 
 * 覆盖方法: calculateVoronoi, getVoronoiForEvent, saveVoronoiResult,
 *           savePlayerPositions, getControlMetrics, getPlayerPositions
 *
 * 白盒测试方法:
 *   - 语句覆盖: 所有语句至少执行一次
 *   - 判定覆盖: 每个判定的真假分支都执行
 *   - 条件覆盖: 每个条件的真假值都执行
 *   - 基本路径: 覆盖 V(G)=4 的4条独立路径
 *
 * 控制流图基本路径:
 *   BP-01: 入口 → 缓存命中 → 返回缓存
 *   BP-02: 入口 → 缓存未命中 → 查询 → 位置数<2 → 返回整个球场
 *   BP-03: 入口 → 缓存未命中 → 查询 → 位置数>=2 → 空间连接成功 → 保存 → 返回
 *   BP-04: 入口 → 缓存未命中 → 查询 → 位置数>=2 → 空间连接失败 → 降级 → 返回
 */

import { mockPool, mockQuery, mockConnect, mockRelease, resetAllMocks } from '../../../__mocks__/pg';
import { PostgresSpatialRepository } from '../../../src/repositories/PostgresSpatialRepository';

const mockClient = {
  query: mockQuery,
  release: mockRelease,
};

describe('PostgresSpatialRepository 白盒单元测试', () => {
  let repo: PostgresSpatialRepository;

  beforeEach(() => {
    resetAllMocks();
    mockConnect.mockResolvedValue(mockClient);
    repo = new PostgresSpatialRepository();
  });

  // ================================================================
  // 判定覆盖测试: getVoronoiForEvent — cached.length > 0
  // ================================================================
  describe('getVoronoiForEvent — 缓存查询判定覆盖', () => {

    test('TC-D01: 判定=true — 缓存命中(有数据)', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{
          player_id: 100,
          player_name: 'Test Player',
          team_type: 'home',
          area_sqm: 500,
          geom_json: JSON.stringify({
            type: 'Polygon',
            coordinates: [[[0, 0], [120, 0], [120, 80], [0, 80], [0, 0]]]
          })
        }]
      });

      const result = await repo.getVoronoiForEvent(3869685, 'test-uuid');

      expect(result).toHaveLength(1);
      expect(result[0].playerId).toBe(100);
      expect(result[0].playerName).toBe('Test Player');
      expect(result[0].teamType).toBe('home');
    });

    test('TC-D02: 判定=false — 缓存未命中(空数组)', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });

      const result = await repo.getVoronoiForEvent(3869685, 'test-uuid');

      expect(result).toHaveLength(0);
    });

    test('TC-D03: 判定=false — 缓存数据解析异常应降级', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{
          geom_json: 'INVALID_JSON{{{'
        }]
      });

      const result = await repo.getVoronoiForEvent(3869685, 'test-uuid');

      expect(result).toHaveLength(1);
      expect(result[0].geometry).toBeDefined();
    });
  });

  // ================================================================
  // 基本路径测试: calculateVoronoi — 4条独立路径
  // ================================================================
  describe('calculateVoronoi — 基本路径测试 (V(G)=4)', () => {

    test('BP-01: 缓存命中路径 (入口→缓存命中→返回缓存)', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{
          player_id: 100,
          player_name: 'Cached Player',
          team_type: 'home',
          area_sqm: 500,
          geom_json: JSON.stringify({
            type: 'Polygon',
            coordinates: [[[0, 0], [120, 0], [120, 80], [0, 80], [0, 0]]]
          })
        }]
      });

      const result = await repo.calculateVoronoi(3869685, 'cached-uuid');

      expect(result).toHaveLength(1);
      expect(result[0].playerName).toBe('Cached Player');
      expect(mockConnect).not.toHaveBeenCalled();
    });

    test('BP-02: 球员数不足路径 (入口→未命中→查询→数<2→返回整个球场)', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });  // 缓存未命中
      mockConnect.mockResolvedValue({
        query: mockQuery,
        release: mockRelease,
      });

      const pointsResult = {
        rows: [
          { player_id: 100, player_name: 'Solo Player', team_type: 'home', x: 60, y: 40, point_geom: {} }
        ]
      };

      mockQuery.mockResolvedValueOnce(pointsResult);  // connect后第一次调用

      const result = await repo.calculateVoronoi(3869685, 'solo-player-uuid');

      expect(result).toHaveLength(1);
      expect(result[0].playerId).toBe(100);
      expect(result[0].area).toBe(9600);
      expect(result[0].geometry).toEqual([[[0, 0], [120, 0], [120, 80], [0, 80], [0, 0]]]);
    });

    test('BP-03: 正常计算路径 (入口→未命中→查询→≥2→空间连接成功→保存)', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });  // 缓存未命中

      const mockClient = {
        query: mockQuery,
        release: mockRelease,
      };
      mockConnect.mockResolvedValue(mockClient);

      const pointsResult = {
        rows: [
          { player_id: 100, player_name: 'Player A', team_type: 'home', x: 30, y: 40, point_geom: {} },
          { player_id: 200, player_name: 'Player B', team_type: 'away', x: 90, y: 40, point_geom: {} },
        ]
      };

      const voronoiResult = {
        rows: [
          {
            player_id: 100, player_name: 'Player A', team_type: 'home',
            voronoi_idx: 1,
            clipped_geom: JSON.stringify({ type: 'Polygon', coordinates: [[[0, 0], [60, 0], [60, 80], [0, 80], [0, 0]]] }),
            area: '4800'
          },
          {
            player_id: 200, player_name: 'Player B', team_type: 'away',
            voronoi_idx: 2,
            clipped_geom: JSON.stringify({ type: 'Polygon', coordinates: [[[60, 0], [120, 0], [120, 80], [60, 80], [60, 0]]] }),
            area: '4800'
          },
        ]
      };

      mockQuery
        .mockResolvedValueOnce(pointsResult)       // 查询球员位置
        .mockResolvedValueOnce(voronoiResult);     // 空间连接查询

      const result = await repo.calculateVoronoi(3869685, 'normal-uuid');

      expect(result).toHaveLength(2);
      expect(result[0].playerName).toBe('Player A');
      expect(result[0].teamType).toBe('home');
      expect(result[1].playerName).toBe('Player B');
      expect(result[1].teamType).toBe('away');
    });

    test('BP-04: 降级路径 (入口→未命中→查询→≥2→空间连接失败→降级)', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });  // 缓存未命中

      const mockClient = {
        query: mockQuery,
        release: mockRelease,
      };
      mockConnect.mockResolvedValue(mockClient);

      const pointsResult = {
        rows: [
          { player_id: 100, player_name: 'Player A', team_type: 'home', x: 30, y: 40, point_geom: {} },
          { player_id: 200, player_name: 'Player B', team_type: 'away', x: 90, y: 40, point_geom: {} },
        ]
      };

      const voronoiResult = { rows: [] };  // 空结果触发降级
      const fallbackResult = {
        rows: [
          { idx: 1, clipped_geom: JSON.stringify({ type: 'Polygon', coordinates: [[[0, 0], [60, 0], [60, 80], [0, 80], [0, 0]]] }) },
          { idx: 2, clipped_geom: JSON.stringify({ type: 'Polygon', coordinates: [[[60, 0], [120, 0], [120, 80], [60, 80], [60, 0]]] }) },
        ]
      };

      mockQuery
        .mockResolvedValueOnce(pointsResult)       // 查询球员位置
        .mockResolvedValueOnce(voronoiResult)      // 空间连接(空)
        .mockResolvedValueOnce(fallbackResult);    // 降级查询

      const result = await repo.calculateVoronoi(3869685, 'fallback-uuid');

      expect(result).toHaveLength(2);
    });

    test('BP-05: 无位置数据路径 (入口→未命中→查询→空数组→返回[])', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });  // 缓存未命中

      const mockClient = {
        query: mockQuery,
        release: mockRelease,
      };
      mockConnect.mockResolvedValue(mockClient);

      mockQuery.mockResolvedValueOnce({ rows: [] });   // 查询球员位置（空）

      const result = await repo.calculateVoronoi(3869685, 'empty-uuid');

      expect(result).toHaveLength(0);
    });
  });

  // ================================================================
  // 判定覆盖测试: getControlMetrics — cached.length > 0
  // ================================================================
  describe('getControlMetrics — 判定覆盖 (基于面积 vs 基于数量)', () => {

    test('TC-D06: 判定=true — 基于Voronoi面积计算控制率', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{ total_area: '9600', home_area: '5000', away_area: '4600' }]
      });

      const result = await repo.getControlMetrics(3869685, 'test-uuid');

      expect(result.homeControlRatio).toBeCloseTo(5000 / 9600, 2);
      expect(result.awayControlRatio).toBeCloseTo(4600 / 9600, 2);
      expect(result.homeControlRatio + result.awayControlRatio).toBeCloseTo(1.0, 1);
    });

    test('TC-D07: 判定=false — 无缓存时先计算 Voronoi 再按面积汇总', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{ total_area: '0', home_area: '0', away_area: '0' }]
      });
      mockQuery.mockResolvedValueOnce({
        rows: [{ total_area: '9300', home_area: '6300', away_area: '3000' }]
      });
      const calculateSpy = jest.spyOn(repo, 'calculateVoronoi').mockResolvedValue([
        { playerId: 1, playerName: 'H1', teamType: 'home', area: 3300, geometry: [] },
        { playerId: 2, playerName: 'H2', teamType: 'home', area: 3000, geometry: [] },
        { playerId: 3, playerName: 'A1', teamType: 'away', area: 3000, geometry: [] },
      ]);

      const result = await repo.getControlMetrics(3869685, 'test-uuid-no-cache');

      expect(calculateSpy).toHaveBeenCalledWith(3869685, 'test-uuid-no-cache');
      expect(result.homeControlRatio).toBeCloseTo(6300 / 9300, 2);
      expect(result.awayControlRatio).toBeCloseTo(3000 / 9300, 2);
      expect(result.homeControlRatio + result.awayControlRatio).toBeCloseTo(1.0, 1);
      calculateSpy.mockRestore();
    });
  });

  // ================================================================
  // 整场控域率: getMatchControlMetrics — 采样帧 Voronoi 面积聚合
  // ================================================================
  describe('getMatchControlMetrics — 采样帧面积聚合', () => {

    test('按帧/球队面积汇总整场比例，并按事件分钟归入 10 分钟桶', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [
          { event_uuid: 'frame-1', minute: 5, team_type: 'home', area: '5000' },
          { event_uuid: 'frame-1', minute: 5, team_type: 'away', area: '4600' },
          { event_uuid: 'frame-2', minute: 65, team_type: 'home', area: '4000' },
          { event_uuid: 'frame-2', minute: 65, team_type: 'away', area: '5600' },
        ],
      });

      const result = await repo.getMatchControlMetrics(3869685);

      expect(result.sampleFrames).toBe(2);
      expect(result.homeRatio).toBeCloseTo(9000 / 19200, 5);
      expect(result.awayRatio).toBeCloseTo(10200 / 19200, 5);
      expect(result.buckets).toHaveLength(10);
      expect(result.buckets[0]).toEqual({
        minute: 0,
        homeRatio: 5000 / 9600,
        awayRatio: 4600 / 9600,
      });
      expect(result.buckets[6].minute).toBe(60);
      expect(result.buckets[6].homeRatio).toBeCloseTo(4000 / 9600, 5);
      expect(result.buckets[6].awayRatio).toBeCloseTo(5600 / 9600, 5);
      // 无采样帧的桶回退 0.5/0.5
      expect(result.buckets[1]).toEqual({ minute: 10, homeRatio: 0.5, awayRatio: 0.5 });

      const sql = mockQuery.mock.calls[0][0] as string;
      expect(sql).toContain('ST_VoronoiPolygons');
      expect(sql).toContain('ST_MakeEnvelope(0, 0, 120, 80, 0)');
      expect(sql).toContain('NTILE');
      expect(sql).toContain('INSERT INTO voronoi_cells');
      expect(sql).toContain('ON CONFLICT (match_id, event_uuid, player_id)');
      expect(mockQuery.mock.calls[0][1]).toEqual([3869685, 20]);
    });

    test('无 360 帧时 sampleFrames=0，比例与桶均为 0.5', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });

      const result = await repo.getMatchControlMetrics(3869685);

      expect(result.sampleFrames).toBe(0);
      expect(result.homeRatio).toBe(0.5);
      expect(result.awayRatio).toBe(0.5);
      expect(result.buckets).toHaveLength(10);
      result.buckets.forEach((bucket) => {
        expect(bucket.homeRatio).toBe(0.5);
        expect(bucket.awayRatio).toBe(0.5);
      });
    });

    test('minute 超过 99 归入 90 分钟桶；minute 为空只计入整场比例', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [
          { event_uuid: 'frame-1', minute: 92, team_type: 'home', area: '6000' },
          { event_uuid: 'frame-1', minute: 92, team_type: 'away', area: '3600' },
          { event_uuid: 'frame-2', minute: null, team_type: 'away', area: '2400' },
        ],
      });

      const result = await repo.getMatchControlMetrics(3869685);

      expect(result.sampleFrames).toBe(2);
      expect(result.homeRatio).toBeCloseTo(6000 / 12000, 5);
      expect(result.buckets[9].minute).toBe(90);
      expect(result.buckets[9].homeRatio).toBeCloseTo(6000 / 9600, 5);
      expect(result.buckets[9].awayRatio).toBeCloseTo(3600 / 9600, 5);
    });

    test('数据库异常向上传播', async () => {
      mockQuery.mockRejectedValueOnce(new Error('Voronoi query failed'));

      await expect(repo.getMatchControlMetrics(3869685)).rejects.toThrow('Voronoi query failed');
    });
  });

  // ================================================================
  // 条件覆盖: savePlayerPositions — 事务成功/失败
  // ================================================================
  describe('savePlayerPositions — 事务覆盖', () => {

    test('事务成功: COMMIT 路径', async () => {
      const positions = [
        { playerId: 100, teamType: 'home' as const, isActor: false, isKeeper: false, x: 30, y: 40 },
        { playerId: 200, teamType: 'away' as const, isActor: false, isKeeper: true, x: 5, y: 40 },
      ];

      const mockClient = {
        query: mockQuery,
        release: mockRelease,
      };
      mockConnect.mockResolvedValue(mockClient);

      await repo.savePlayerPositions(positions, 3869685, 'test-uuid');

      expect(mockQuery).toHaveBeenCalled();  // DELETE + INSERT + COMMIT
    });

    test('事务失败: ROLLBACK 路径', async () => {
      const positions = [
        { playerId: 100, teamType: 'home' as const, isActor: false, isKeeper: false, x: 30, y: 40 },
      ];

      mockQuery.mockRejectedValueOnce(new Error('Database error'));
      const mockClient = {
        query: mockQuery,
        release: mockRelease,
      };
      mockConnect.mockResolvedValue(mockClient);

      await expect(
        repo.savePlayerPositions(positions, 3869685, 'test-uuid')
      ).rejects.toThrow('Database error');
    });
  });

  // ================================================================
  // 边界条件: saveVoronoiResult — 空cells / 无效geometry
  // ================================================================
  describe('saveVoronoiResult — 边界条件', () => {

    test('边界: cells为空数组', async () => {
      const mockClient = {
        query: mockQuery,
        release: mockRelease,
      };
      mockConnect.mockResolvedValue(mockClient);

      await repo.saveVoronoiResult(3869685, 'test-uuid', []);

      expect(mockRelease).toHaveBeenCalled();
    });

    test('边界: geometry为字符串JSON', async () => {
      const cells = [{
        playerId: 100, playerName: 'Test', teamType: 'home' as const, area: 500,
        geometry: [[[0, 0], [60, 0], [60, 80], [0, 80], [0, 0]]] as number[][][]
      }];

      const mockClient = {
        query: mockQuery,
        release: mockRelease,
      };
      mockConnect.mockResolvedValue(mockClient);

      await repo.saveVoronoiResult(3869685, 'test-uuid', cells);

      expect(mockRelease).toHaveBeenCalled();
    });
  });

  // ================================================================
  // 模块接口边界: matchId 边界值
  // ================================================================
  describe('模块接口边界值测试', () => {

    test('matchId=0 — 边界下值', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      const result = await repo.getVoronoiForEvent(0, 'test-uuid');
      expect(Array.isArray(result)).toBe(true);
    });

    test('matchId=2147483647 — 边界上值(MAX_INT32)', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      const result = await repo.getVoronoiForEvent(2147483647, 'test-uuid');
      expect(Array.isArray(result)).toBe(true);
    });

    test('matchId=999999 — 不存在的ID应返回空', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      const result = await repo.getVoronoiForEvent(999999, 'test-uuid');
      expect(result).toHaveLength(0);
    });
  });
});
