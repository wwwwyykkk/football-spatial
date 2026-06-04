import { IEventRepository } from '../interfaces/repositories/IEventRepository';
import { Event } from '../domain/entities/Event';
import { pool } from '../config/database';
import { isStarter } from '../config/starterMap';

export class PostgresEventRepository implements IEventRepository {
  async getEventsByMatch(matchId: number): Promise<Event[]> {
    const result = await pool.query(
      'SELECT * FROM events WHERE match_id = $1 ORDER BY event_index',
      [matchId]
    );
    return result.rows.map(this.mapRowToEvent);
  }

  async getPlayerPositions(matchId: number, eventUuid?: string): Promise<Array<{
    playerId: number;
    playerName: string;
    x: number;
    y: number;
    teamType: 'home' | 'away';
    isKeeper: boolean;
    isStarter: boolean;
  }>> {
    let query: string;
    let params: any[];
    
    if (eventUuid) {
      query = `
        SELECT 
          pp.player_id,
          COALESCE(p.player_name, 'Player ' || pp.player_id) as player_name,
          ST_X(pp.geom) as x,
          ST_Y(pp.geom) as y,
          pp.team_type,
          pp.is_keeper
        FROM player_positions pp
        LEFT JOIN players p ON pp.player_id = p.player_id
        WHERE pp.match_id = $1 AND pp.event_uuid = $2
        ORDER BY pp.team_type
      `;
      params = [matchId, eventUuid];
    } else {
      query = `
        SELECT 
          pp.player_id,
          COALESCE(p.player_name, 'Player ' || pp.player_id) as player_name,
          ST_X(pp.geom) as x,
          ST_Y(pp.geom) as y,
          pp.team_type,
          pp.is_keeper
        FROM player_positions pp
        LEFT JOIN players p ON pp.player_id = p.player_id
        WHERE pp.match_id = $1
        ORDER BY pp.event_uuid DESC, pp.team_type
        LIMIT 22
      `;
      params = [matchId];
    }
    
    const result = await pool.query(query, params);
    return result.rows.map(row => ({
      playerId: row.player_id,
      playerName: row.player_name,
      x: row.x || 60,
      y: row.y || 40,
      teamType: row.team_type as 'home' | 'away',
      isKeeper: row.is_keeper || false,
      isStarter: isStarter(matchId, row.player_id),
    }));
  }

  async getEventsByType(matchId: number, eventType: string): Promise<Event[]> {
    const result = await pool.query(
      'SELECT * FROM events WHERE match_id = $1 AND event_type = $2 ORDER BY event_index',
      [matchId, eventType]
    );
    return result.rows.map(this.mapRowToEvent);
  }

  async getEventById(eventId: string): Promise<Event | null> {
    const result = await pool.query('SELECT * FROM events WHERE event_id = $1', [eventId]);
    if (result.rows.length === 0) return null;
    return this.mapRowToEvent(result.rows[0]);
  }

  async createEvent(event: Event): Promise<void> {
    await pool.query(
      `INSERT INTO events (
        event_id, match_id, event_index, period, timestamp, minute, second,
        event_type, event_subtype, player_id, team_id, position_name,
        start_geom, end_geom, event_params, related_event_id, possession_id,
        has_360_frame, visible_area
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12,
        ST_SetSRID(ST_MakePoint($13, $14), 0), ST_SetSRID(ST_MakePoint($15, $16), 0),
        $17, $18, $19, $20, $21)`,
      [
        event.eventId,
        event.matchId,
        event.eventIndex,
        event.period,
        event.timestamp,
        event.minute,
        event.second,
        event.eventType,
        event.eventSubtype,
        event.playerId,
        event.teamId,
        event.positionName,
        event.startX || null,
        event.startY || null,
        event.endX || null,
        event.endY || null,
        event.eventParams,
        event.relatedEventId,
        event.possessionId,
        event.has360Frame,
        event.visibleArea,
      ]
    );
  }

  async bulkCreateEvents(events: Event[]): Promise<void> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const event of events) {
        await client.query(
          `INSERT INTO events (
            event_id, match_id, event_index, period, timestamp, minute, second,
            event_type, event_subtype, player_id, team_id, position_name,
            start_geom, end_geom, event_params, related_event_id, possession_id,
            has_360_frame, visible_area
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12,
            ST_SetSRID(ST_MakePoint($13, $14), 0), ST_SetSRID(ST_MakePoint($15, $16), 0),
            $17, $18, $19, $20, $21)`,
          [
            event.eventId,
            event.matchId,
            event.eventIndex,
            event.period,
            event.timestamp,
            event.minute,
            event.second,
            event.eventType,
            event.eventSubtype,
            event.playerId,
            event.teamId,
            event.positionName,
            event.startX || null,
            event.startY || null,
            event.endX || null,
            event.endY || null,
            event.eventParams,
            event.relatedEventId,
            event.possessionId,
            event.has360Frame,
            event.visibleArea,
          ]
        );
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  private mapRowToEvent(row: any): Event {
    return new Event(
      row.event_id,
      row.match_id,
      row.event_index,
      row.period,
      row.timestamp,
      row.minute,
      row.second,
      row.event_type,
      row.event_subtype,
      row.player_id,
      row.team_id,
      row.position_name,
      row.start_geom ? row.start_geom.x : undefined,
      row.start_geom ? row.start_geom.y : undefined,
      row.end_geom ? row.end_geom.x : undefined,
      row.end_geom ? row.end_geom.y : undefined,
      row.event_params,
      row.related_event_id,
      row.possession_id,
      row.has_360_frame,
      row.visible_area
    );
  }
}
