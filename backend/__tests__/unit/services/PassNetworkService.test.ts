/**
 * PassNetworkService 白盒单元测试
 *
 * 流程:
 *   1. 检查要素表是否已物化（pass_network_nodes 是否存在该 match_id）
 *   2. 未物化 → 从 events 聚合，事务内写入 pass_network_nodes / pass_network_edges
 *   3. 从要素表读取 nodes / links，并计算 teamStats
 */

import { mockPool, mockQuery, mockConnect, mockRelease, resetAllMocks } from '../../../__mocks__/pg';
import { PassNetworkService } from '../../../src/services/PassNetworkService';

const mockClient = { query: mockQuery, release: mockRelease };

const nodeRows = [
  { player_id: 100, player_name: 'Lionel Messi', team_type: 'home', avg_x: '40', avg_y: '40', pass_count: 30, receive_count: 15, total_passes: 45, is_starter: true },
  { player_id: 200, player_name: 'Angel Di Maria', team_type: 'home', avg_x: '75', avg_y: '50', pass_count: 15, receive_count: 25, total_passes: 40, is_starter: true },
  { player_id: 300, player_name: 'Kylian Mbappe', team_type: 'away', avg_x: '80', avg_y: '40', pass_count: 18, receive_count: 0, total_passes: 18, is_starter: true },
  { player_id: 400, player_name: 'Antoine Griezmann', team_type: 'away', avg_x: '60', avg_y: '35', pass_count: 0, receive_count: 23, total_passes: 23, is_starter: false },
];

const linkRows = [
  { from_player_id: 100, from_player_name: 'Lionel Messi', to_player_id: 200, to_player_name: 'Angel Di Maria', from_team_type: 'home', to_team_type: 'home', pass_count: 25, avg_start_x: 40, avg_start_y: 40, avg_end_x: 75, avg_end_y: 50, avg_distance: 35, success_rate: '85.00' },
  { from_player_id: 200, from_player_name: 'Angel Di Maria', to_player_id: 100, to_player_name: 'Lionel Messi', from_team_type: 'home', to_team_type: 'home', pass_count: 15, avg_start_x: 75, avg_start_y: 50, avg_end_x: 40, avg_end_y: 40, avg_distance: 35, success_rate: '80.00' },
  { from_player_id: 300, from_player_name: 'Kylian Mbappe', to_player_id: 400, to_player_name: 'Antoine Griezmann', from_team_type: 'away', to_team_type: 'away', pass_count: 18, avg_start_x: 80, avg_start_y: 40, avg_end_x: 60, avg_end_y: 35, avg_distance: 20, success_rate: '75.00' },
  { from_player_id: 100, from_player_name: 'Lionel Messi', to_player_id: 400, to_player_name: null, from_team_type: 'home', to_team_type: 'away', pass_count: 5, avg_start_x: 40, avg_start_y: 40, avg_end_x: 60, avg_end_y: 35, avg_distance: 20, success_rate: '60.00' },
];

const teamStatsRows = [
  { team_type: 'home', total_passes: '693', success_rate: '80.81', avg_distance: '18.5' },
  { team_type: 'away', total_passes: '570', success_rate: '76.14', avg_distance: '22.3' },
];

function mockCachedReads(statsRows: any[] = teamStatsRows) {
  mockQuery
    .mockResolvedValueOnce({ rows: [{ built: true }] })  // 命中要素表
    .mockResolvedValueOnce({ rows: nodeRows })           // readNodes
    .mockResolvedValueOnce({ rows: linkRows })           // readLinks
    .mockResolvedValueOnce({ rows: statsRows });         // teamStats
}

describe('PassNetworkService 白盒单元测试', () => {
  let service: PassNetworkService;

  beforeEach(() => {
    resetAllMocks();
    mockConnect.mockResolvedValue(mockClient);
    service = new PassNetworkService();
  });

  describe('analyzePassNetwork — 要素表缓存命中路径', () => {

    test('直接从 pass_network_nodes / pass_network_edges 读取并返回完整结构', async () => {
      mockCachedReads();

      const result = await service.analyzePassNetwork(3869685);

      expect(result.matchId).toBe(3869685);
      expect(result.nodes).toHaveLength(4);
      expect(result.links).toHaveLength(4);
      expect(result.teamStats.home.totalPasses).toBe(693);
      expect(result.teamStats.away.totalPasses).toBe(570);

      const nodesRow = result.nodes[0];
      expect(nodesRow.playerId).toBe(100);
      expect(nodesRow.avgX).toBe(40);
      expect(nodesRow.passCount).toBe(30);
      expect(nodesRow.totalPasses).toBe(45);
      expect(nodesRow.isStarter).toBe(true);
      expect(result.nodes[3].isStarter).toBe(false);

      // 读取节点/边必须走要素表，并用 PostGIS 从几何还原坐标
      const nodeSql = String(mockQuery.mock.calls[1][0]);
      const linkSql = String(mockQuery.mock.calls[2][0]);
      expect(nodeSql).toContain('FROM pass_network_nodes');
      expect(nodeSql).toContain('ST_X(geom)');
      expect(linkSql).toContain('FROM pass_network_edges');
      expect(linkSql).toContain('ST_StartPoint(geom)');
      expect(linkSql).toContain('ST_EndPoint(geom)');

      // 缓存命中时不应写要素表
      const sqls = mockQuery.mock.calls.map((call) => String(call[0]));
      expect(sqls.some((sql) => sql.includes('INSERT INTO pass_network_nodes'))).toBe(false);
      expect(sqls.some((sql) => sql.includes('INSERT INTO pass_network_edges'))).toBe(false);
    });

    test('to_player_name 为 null 时使用 "Player {id}" fallback', async () => {
      mockCachedReads();

      const result = await service.analyzePassNetwork(3869685);

      const linkWithNullName = result.links.find(l => l.toPlayerName?.startsWith('Player '));
      expect(linkWithNullName).toBeDefined();
      expect(linkWithNullName!.toPlayerId).toBe(400);
    });
  });

  describe('analyzePassNetwork — 要素表缓存未命中（首次物化）', () => {

    const aggNodeRows = [
      { player_id: 100, player_name: 'Lionel Messi', team_type: 'home', avg_x: '40', avg_y: '40' },
      { player_id: 200, player_name: 'Angel Di Maria', team_type: 'home', avg_x: '75', avg_y: '50' },
    ];

    test('首次请求从 events 聚合后事务写入要素表，再回读', async () => {
      mockQuery
        .mockResolvedValueOnce({ rows: [{ built: false }] })   // 未物化
        .mockResolvedValueOnce({ rows: linkRows })             // 聚合传球连线
        .mockResolvedValueOnce({ rows: aggNodeRows })          // 聚合球员平均位置
        .mockResolvedValueOnce({ rows: [] })                   // BEGIN
        .mockResolvedValueOnce({ rows: [] })                   // DELETE edges
        .mockResolvedValueOnce({ rows: [] })                   // DELETE nodes
        .mockResolvedValueOnce({ rows: [] })                   // INSERT nodes
        .mockResolvedValueOnce({ rows: [] })                   // INSERT edges
        .mockResolvedValueOnce({ rows: [] })                   // COMMIT
        .mockResolvedValueOnce({ rows: nodeRows })             // readNodes
        .mockResolvedValueOnce({ rows: linkRows })             // readLinks
        .mockResolvedValueOnce({ rows: teamStatsRows });       // teamStats

      const result = await service.analyzePassNetwork(3869685);

      expect(result.nodes).toHaveLength(4);
      expect(result.links).toHaveLength(4);

      const sqls = mockQuery.mock.calls.map((call) => String(call[0]));
      expect(sqls[3]).toBe('BEGIN');
      expect(sqls[6]).toContain('INSERT INTO pass_network_nodes');
      expect(sqls[6]).toContain('ST_SetSRID(ST_MakePoint(r.avg_x, r.avg_y), 0)');
      expect(sqls[6]).toContain('jsonb_to_recordset');
      expect(sqls[7]).toContain('INSERT INTO pass_network_edges');
      expect(sqls[7]).toContain('ST_MakeLine(ST_MakePoint(r.avg_x, r.avg_y), ST_MakePoint(r.avg_end_x, r.avg_end_y))');
      expect(sqls[8]).toBe('COMMIT');

      // 节点写入参数：match_id + 聚合出的 is_starter/pass_count（由 links 计算）
      const nodeInsertParams = mockQuery.mock.calls[6][1] as any[];
      expect(nodeInsertParams[0]).toBe(3869685);
      const nodePayload = JSON.parse(nodeInsertParams[1]);
      expect(nodePayload).toHaveLength(2);
      expect(nodePayload[0]).toMatchObject({
        player_id: 100,
        pass_count: 30,
        receive_count: 15,
        total_passes: 45,
        avg_x: 40,
        avg_y: 40,
      });
      expect(typeof nodePayload[0].is_starter).toBe('boolean');

      // 边写入参数：包含平均起点/终点坐标供 PostGIS 构造 LineString
      const edgePayload = JSON.parse((mockQuery.mock.calls[7][1] as any[])[1]);
      expect(edgePayload).toHaveLength(4);
      expect(edgePayload[0]).toMatchObject({
        from_player_id: 100,
        to_player_id: 200,
        avg_x: 40,
        avg_y: 40,
        avg_end_x: 75,
        avg_end_y: 50,
        pass_count: 25,
      });
    });

    test('写入失败时 ROLLBACK 并抛出错误', async () => {
      mockQuery
        .mockResolvedValueOnce({ rows: [{ built: false }] })
        .mockResolvedValueOnce({ rows: linkRows })
        .mockResolvedValueOnce({ rows: aggNodeRows })
        .mockResolvedValueOnce({ rows: [] })                   // BEGIN
        .mockResolvedValueOnce({ rows: [] })                   // DELETE edges
        .mockResolvedValueOnce({ rows: [] })                   // DELETE nodes
        .mockRejectedValueOnce(new Error('insert nodes failed')) // INSERT nodes 失败
        .mockResolvedValueOnce({ rows: [] });                  // ROLLBACK

      await expect(service.analyzePassNetwork(3869685)).rejects.toThrow('insert nodes failed');

      const sqls = mockQuery.mock.calls.map((call) => String(call[0]));
      expect(sqls).toContain('ROLLBACK');
      expect(sqls).not.toContain('COMMIT');
    });

    test('无传球数据时写入空要素集并返回空 nodes/links', async () => {
      mockQuery
        .mockResolvedValueOnce({ rows: [{ built: false }] })
        .mockResolvedValueOnce({ rows: [] })                  // 聚合 links 空
        .mockResolvedValueOnce({ rows: [] })                  // 聚合 nodes 空
        .mockResolvedValueOnce({ rows: [] })                  // BEGIN
        .mockResolvedValueOnce({ rows: [] })                  // DELETE edges
        .mockResolvedValueOnce({ rows: [] })                  // DELETE nodes
        .mockResolvedValueOnce({ rows: [] })                  // INSERT nodes
        .mockResolvedValueOnce({ rows: [] })                  // INSERT edges
        .mockResolvedValueOnce({ rows: [] })                  // COMMIT
        .mockResolvedValueOnce({ rows: [] })                  // readNodes
        .mockResolvedValueOnce({ rows: [] })                  // readLinks
        .mockResolvedValueOnce({ rows: [] });                 // teamStats

      const result = await service.analyzePassNetwork(3869685);

      expect(result.nodes).toHaveLength(0);
      expect(result.links).toHaveLength(0);
      expect(result.teamStats.home.totalPasses).toBe(0);
      expect(result.teamStats.away.totalPasses).toBe(0);
    });
  });

  describe('analyzePassNetwork — teamStats 判定覆盖', () => {

    test('只有主队数据时客队使用0默认值', async () => {
      mockCachedReads([
        { team_type: 'home', total_passes: '500', success_rate: '80', avg_distance: '15' },
      ]);

      const result = await service.analyzePassNetwork(3869685);

      expect(result.teamStats.home.totalPasses).toBe(500);
      expect(result.teamStats.away.totalPasses).toBe(0);
    });

    test('完全无teamStats时使用默认值', async () => {
      mockCachedReads([]);

      const result = await service.analyzePassNetwork(3869685);

      expect(result.teamStats.home.totalPasses).toBe(0);
      expect(result.teamStats.away.totalPasses).toBe(0);
    });
  });

  describe('模块接口边界值', () => {

    test('matchId=0', async () => {
      mockCachedReads([]);
      const result = await service.analyzePassNetwork(0);
      expect(result.matchId).toBe(0);
    });

    test('matchId=2147483647', async () => {
      mockCachedReads([]);
      const result = await service.analyzePassNetwork(2147483647);
      expect(result.matchId).toBe(2147483647);
    });
  });
});
