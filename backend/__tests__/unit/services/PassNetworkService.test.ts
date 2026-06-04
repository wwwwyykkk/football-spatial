/**
 * PassNetworkService 白盒单元测试
 *
 * 基本路径:
 *   BP-05: 查询有结果 → 非空links数组
 *   BP-06: 查询无结果 → 空links数组
 *
 * 判定覆盖:
 *   row.from_player_name 为 null → 使用 "Player {id}" fallback
 *   row.from_player_name 有值 → 使用原名
 */

import { mockPool, mockQuery, mockConnect, mockRelease, resetAllMocks } from '../../../__mocks__/pg';
import { PassNetworkService } from '../../../src/services/PassNetworkService';

const mockClient = { query: mockQuery, release: mockRelease };

describe('PassNetworkService 白盒单元测试', () => {
  let service: PassNetworkService;

  beforeEach(() => {
    resetAllMocks();
    mockConnect.mockResolvedValue(mockClient);
    service = new PassNetworkService();
  });

  // ================================================================
  // 基本路径 BP-05: 有传球数据
  // ================================================================
  describe('analyzePassNetwork — BP-05: 有数据路径', () => {

    test('返回完整的 nodes + links + teamStats', async () => {
      // getPassLinks 查询结果
      const passLinksRows = [
        { from_player_id: 100, from_player_name: 'Lionel Messi', to_player_id: 200, to_player_name: 'Angel Di Maria', from_team_type: 'home', to_team_type: 'home', pass_count: 25, avg_start_x: 40, avg_start_y: 40, avg_end_x: 75, avg_end_y: 50, avg_distance: 35, success_rate: '85.00' },
        { from_player_id: 200, from_player_name: 'Angel Di Maria', to_player_id: 100, to_player_name: 'Lionel Messi', from_team_type: 'home', to_team_type: 'home', pass_count: 15, avg_start_x: 75, avg_start_y: 50, avg_end_x: 40, avg_end_y: 40, avg_distance: 35, success_rate: '80.00' },
        { from_player_id: 300, from_player_name: 'Kylian Mbappe', to_player_id: 400, to_player_name: 'Antoine Griezmann', from_team_type: 'away', to_team_type: 'away', pass_count: 18, avg_start_x: 80, avg_start_y: 40, avg_end_x: 60, avg_end_y: 35, avg_distance: 20, success_rate: '75.00' },
        { from_player_id: 100, from_player_name: 'Lionel Messi', to_player_id: 400, to_player_name: null, from_team_type: 'home', to_team_type: 'away', pass_count: 5, avg_start_x: 40, avg_start_y: 40, avg_end_x: 60, avg_end_y: 35, avg_distance: 20, success_rate: '60.00' },
      ];

      // getPlayerNodes 查询结果
      const playerNodesRows = [
        { player_id: 100, player_name: 'Lionel Messi', team_type: 'home', avg_x: '40', avg_y: '40' },
        { player_id: 200, player_name: 'Angel Di Maria', team_type: 'home', avg_x: '75', avg_y: '50' },
        { player_id: 300, player_name: 'Kylian Mbappe', team_type: 'away', avg_x: '80', avg_y: '40' },
        { player_id: 400, player_name: 'Antoine Griezmann', team_type: 'away', avg_x: '60', avg_y: '35' },
      ];

      // getTeamStats 查询结果
      const teamStatsRows = [
        { team_type: 'home', total_passes: '693', success_rate: '80.81', avg_distance: '18.5' },
        { team_type: 'away', total_passes: '570', success_rate: '76.14', avg_distance: '22.3' },
      ];

      mockQuery
        .mockResolvedValueOnce({ rows: passLinksRows })        // getPassLinks
        .mockResolvedValueOnce({ rows: playerNodesRows })      // getPlayerNodes
        .mockResolvedValueOnce({ rows: teamStatsRows });       // getTeamStats

      const result = await service.analyzePassNetwork(3869685);

      expect(result.matchId).toBe(3869685);
      expect(result.nodes).toHaveLength(4);
      expect(result.links).toHaveLength(4);
      expect(result.teamStats.home.totalPasses).toBe(693);
      expect(result.teamStats.away.totalPasses).toBe(570);

      // 验证球员名称fallback: toPlayerName为null的行应该使用"Player {id}"
      const linkWithNullName = result.links.find(l => l.toPlayerName?.startsWith('Player '));
      expect(linkWithNullName).toBeDefined();
      expect(linkWithNullName!.toPlayerId).toBe(400);
    });
  });

  // ================================================================
  // 基本路径 BP-06: 无传球数据
  // ================================================================
  describe('analyzePassNetwork — BP-06: 无数据路径', () => {

    test('无传球链接时返回空', async () => {
      mockQuery
        .mockResolvedValueOnce({ rows: [] })  // getPassLinks 空
        .mockResolvedValueOnce({ rows: [] })  // getPlayerNodes 空
        .mockResolvedValueOnce({ rows: [
          { team_type: 'home', total_passes: '0', success_rate: '0', avg_distance: '0' },
          { team_type: 'away', total_passes: '0', success_rate: '0', avg_distance: '0' },
        ]});

      const result = await service.analyzePassNetwork(3869685);

      expect(result.nodes).toHaveLength(0);
      expect(result.links).toHaveLength(0);
    });
  });

  // ================================================================
  // 条件覆盖: 球员名称 null fallback
  // ================================================================
  describe('getPassLinks — 条件覆盖 (player_name 为 null)', () => {

    test('from_player_name 和 to_player_name 都为 null 时使用 fallback', async () => {
      const passLinksRows = [
        { from_player_id: 100, from_player_name: null, to_player_id: 200, to_player_name: null, from_team_type: 'home', to_team_type: 'home', pass_count: 10, avg_start_x: 30, avg_start_y: 30, avg_end_x: 60, avg_end_y: 60, avg_distance: 42, success_rate: '90.00' },
      ];

      mockQuery
        .mockResolvedValueOnce({ rows: passLinksRows })     // getPassLinks
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [] });

      const result = await service.analyzePassNetwork(3869685);

      expect(result.links[0].fromPlayerName).toBe('Player 100');
      expect(result.links[0].toPlayerName).toBe('Player 200');
    });
  });

  // ================================================================
  // 判定覆盖: teamStats 空时使用默认值
  // ================================================================
  describe('analyzePassNetwork — teamStats 判定覆盖', () => {

    test('只有主队数据时客队使用0默认值', async () => {
      mockQuery
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [
          { team_type: 'home', total_passes: '500', success_rate: '80', avg_distance: '15' },
        ]});

      const result = await service.analyzePassNetwork(3869685);

      expect(result.teamStats.home.totalPasses).toBe(500);
      expect(result.teamStats.away.totalPasses).toBe(0);
    });

    test('完全无teamStats时使用默认值', async () => {
      mockQuery
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [] });

      const result = await service.analyzePassNetwork(3869685);

      expect(result.teamStats.home.totalPasses).toBe(0);
      expect(result.teamStats.away.totalPasses).toBe(0);
    });
  });

  // ================================================================
  // 模块接口边界: matchId边界值
  // ================================================================
  describe('模块接口边界值', () => {

    test('matchId=0', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [] });
      const result = await service.analyzePassNetwork(0);
      expect(result.matchId).toBe(0);
    });

    test('matchId=2147483647', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [] });
      const result = await service.analyzePassNetwork(2147483647);
      expect(result.matchId).toBe(2147483647);
    });
  });
});
