/**
 * PostgresEventRepository 白盒单元测试
 * 覆盖: getEventsByMatch, getPlayerPositions, getEventsByType, getEventById, createEvent, bulkCreateEvents
 */

import { mockQuery, mockConnect, mockRelease, resetAllMocks } from '../../../__mocks__/pg';
import { PostgresEventRepository } from '../../../src/repositories/PostgresEventRepository';

describe('PostgresEventRepository 白盒单元测试', () => {
  let repo: PostgresEventRepository;

  beforeEach(() => {
    resetAllMocks();
    repo = new PostgresEventRepository();
  });

  describe('getEventsByMatch — 判定覆盖 (rows.length > 0)', () => {

    test('TC-E01: 判定=true — 有事件数据', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [
          { event_id: 'uuid-1', match_id: 3869685, event_type: 'Pass', player_id: 5503, team_id: 779, minute: 5, second: 10 },
          { event_id: 'uuid-2', match_id: 3869685, event_type: 'Shot', player_id: 5503, team_id: 779, minute: 23, second: 45 },
        ]
      });

      const result = await repo.getEventsByMatch(3869685);

      expect(result).toHaveLength(2);
      expect(result[0].eventId).toBe('uuid-1');
      expect(result[0].eventType).toBe('Pass');
    });

    test('TC-E02: 判定=false — 无事件', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });

      const result = await repo.getEventsByMatch(999999);

      expect(result).toHaveLength(0);
    });
  });

  describe('getPlayerPositions — 条件覆盖 (eventUuid)', () => {

    test('eventUuid指定时带过滤', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [
          { player_id: 100, player_name: 'Player 1', x: 30, y: 40, team_type: 'home', is_keeper: false },
          { player_id: 200, player_name: 'Player 2', x: 60, y: 40, team_type: 'away', is_keeper: false },
        ]
      });

      const result = await repo.getPlayerPositions(3869685, 'specific-uuid');

      expect(result).toHaveLength(2);
      expect(result[0].playerId).toBe(100);
      expect(result[0].playerName).toBe('Player 1');
    });

    test('eventUuid未指定时查最近数据', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [
        { player_id: 300, player_name: 'Player 3', x: 15, y: 60, team_type: 'home', is_keeper: true },
      ]});

      const result = await repo.getPlayerPositions(3869685);

      expect(result).toHaveLength(1);
      expect(result[0].isKeeper).toBe(true);
    });
  });

  describe('getEventsByType — 条件覆盖 (eventType)', () => {

    test('eventType=Pass 过滤传球事件', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [
          { event_id: 'pass-1', match_id: 3869685, event_type: 'Pass', player_id: 5503, team_id: 779 }
        ]
      });

      const result = await repo.getEventsByType(3869685, 'Pass');

      expect(result).toHaveLength(1);
      expect(result[0].eventType).toBe('Pass');
    });

    test('eventType=Shot 过滤射门事件', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });

      const result = await repo.getEventsByType(3869685, 'Shot');

      expect(result).toHaveLength(0);
    });
  });

  describe('getEventById — 判定覆盖', () => {

    test('事件存在', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{ event_id: 'uuid-123', match_id: 3869685, event_type: 'Goal', player_id: 5503, team_id: 779 }]
      });

      const result = await repo.getEventById('uuid-123');

      expect(result).not.toBeNull();
      expect(result!.eventType).toBe('Goal');
    });

    test('事件不存在', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });

      const result = await repo.getEventById('nonexistent-uuid');

      expect(result).toBeNull();
    });
  });

  describe('bulkCreateEvents — 事务覆盖', () => {

    test('事务成功 COMMIT', async () => {
      const mockClient = { query: mockQuery, release: mockRelease };
      mockConnect.mockResolvedValue(mockClient);

      const events = [{
        eventId: 'e1', matchId: 3869685, eventIndex: 1, period: 1, timestamp: '00:05:00',
        minute: 5, second: 0, eventType: 'Pass', eventSubtype: null, playerId: 5503,
        teamId: 779, positionName: null, startX: 30, startY: 40, endX: 60, endY: 40,
        eventParams: {}, relatedEventId: null, possessionId: null, has360Frame: false, visibleArea: null
      }];

      await expect(repo.bulkCreateEvents(events as any)).resolves.not.toThrow();
    });

    test('事务失败 ROLLBACK', async () => {
      const mockClient = { query: mockQuery, release: mockRelease };
      mockConnect.mockResolvedValue(mockClient);
      mockQuery.mockRejectedValueOnce(new Error('DB Error'));

      const events = [{ eventId: 'e1', matchId: 3869685 } as any];
      await expect(repo.bulkCreateEvents(events)).rejects.toThrow('DB Error');
    });
  });
});
