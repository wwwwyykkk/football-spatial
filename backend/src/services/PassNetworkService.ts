import { pool } from '../config/database';
import { isStarter } from '../config/starterMap';

interface PlayerNode {
  playerId: number;
  playerName: string;
  teamType: 'home' | 'away';
  avgX: number;
  avgY: number;
  passCount: number;
  receiveCount: number;
  totalPasses: number;
  isStarter: boolean;
}

interface PassLink {
  fromPlayerId: number;
  fromPlayerName: string;
  toPlayerId: number;
  toPlayerName: string;
  fromTeamType: 'home' | 'away';
  toTeamType: 'home' | 'away';
  passCount: number;
  avgX: number;
  avgY: number;
  avgEndX: number;
  avgEndY: number;
  avgDistance: number;
  successRate: number;
}

interface TeamStats {
  home: { totalPasses: number; successRate: number; avgDistance: number };
  away: { totalPasses: number; successRate: number; avgDistance: number };
}

interface PassNetwork {
  matchId: number;
  nodes: PlayerNode[];
  links: PassLink[];
  teamStats: TeamStats;
}

export class PassNetworkService {
  async analyzePassNetwork(matchId: number): Promise<PassNetwork> {
    const client = await pool.connect();
    
    try {
      const passLinks = await this.getPassLinks(client, matchId);
      const playerNodes = await this.getPlayerNodes(client, matchId, passLinks);
      const teamStats = await this.getTeamStats(client, matchId);
      
      return {
        matchId,
        nodes: playerNodes,
        links: passLinks,
        teamStats
      };
    } finally {
      client.release();
    }
  }

  private async getPassLinks(client: any, matchId: number): Promise<PassLink[]> {
    const result = await client.query(`
      WITH match_teams AS (
        SELECT home_team_id, away_team_id FROM matches WHERE match_id = $1
      ),
      player_team_map AS (
        SELECT 
          e.player_id,
          e.team_id,
          CASE WHEN e.team_id = mt.home_team_id THEN 'home' ELSE 'away' END AS team_type
        FROM events e
        CROSS JOIN match_teams mt
        WHERE e.match_id = $1 AND e.player_id IS NOT NULL AND e.team_id IS NOT NULL
        GROUP BY e.player_id, e.team_id, mt.home_team_id
      ),
      pass_events AS (
        SELECT 
          e.player_id AS from_player_id,
          p1.player_name AS from_player_name,
          (e.event_params::jsonb->'pass'->'recipient'->>'id')::int AS to_player_id,
          p2.player_name AS to_player_name,
          e.team_id AS from_team_id,
          ST_X(e.start_geom) AS start_x,
          ST_Y(e.start_geom) AS start_y,
          ST_X(e.end_geom) AS end_x,
          ST_Y(e.end_geom) AS end_y,
          ST_Distance(e.start_geom, e.end_geom) AS distance,
          CASE 
            WHEN (e.event_params::jsonb->'pass'->>'outcome') IS NULL OR 
                 (e.event_params::jsonb->'pass'->>'outcome') = 'Complete' THEN 1 
            ELSE 0 
          END AS is_success
        FROM events e
        LEFT JOIN players p1 ON e.player_id = p1.player_id
        LEFT JOIN players p2 ON (e.event_params::jsonb->'pass'->'recipient'->>'id')::int = p2.player_id
        WHERE e.match_id = $1 
          AND e.event_type = 'Pass'
          AND e.player_id IS NOT NULL
          AND (e.event_params::jsonb->'pass'->'recipient'->>'id') IS NOT NULL
      ),
      recipient_teams AS (
        SELECT 
          e.player_id,
          e.team_id,
          CASE WHEN e.team_id = mt.home_team_id THEN 'home' ELSE 'away' END AS team_type
        FROM events e
        CROSS JOIN match_teams mt
        WHERE e.match_id = $1 AND e.player_id IS NOT NULL AND e.team_id IS NOT NULL
        GROUP BY e.player_id, e.team_id, mt.home_team_id
      )
      SELECT 
        pe.from_player_id,
        pe.from_player_name,
        pe.to_player_id,
        pe.to_player_name,
        ptm.team_type AS from_team_type,
        rt.team_type AS to_team_type,
        COUNT(*) AS pass_count,
        AVG(pe.start_x) AS avg_start_x,
        AVG(pe.start_y) AS avg_start_y,
        AVG(pe.end_x) AS avg_end_x,
        AVG(pe.end_y) AS avg_end_y,
        AVG(pe.distance) AS avg_distance,
        ROUND(AVG(pe.is_success) * 100, 2) AS success_rate
      FROM pass_events pe
      JOIN player_team_map ptm ON pe.from_player_id = ptm.player_id
      LEFT JOIN recipient_teams rt ON pe.to_player_id = rt.player_id
      WHERE ptm.team_type IS NOT NULL
      GROUP BY pe.from_player_id, pe.from_player_name, pe.to_player_id, pe.to_player_name, 
               ptm.team_type, rt.team_type
      HAVING COUNT(*) >= 1
      ORDER BY pass_count DESC;
    `, [matchId]);

    return result.rows.map((row: any) => ({
      fromPlayerId: row.from_player_id,
      fromPlayerName: row.from_player_name || `Player ${row.from_player_id}`,
      toPlayerId: row.to_player_id,
      toPlayerName: row.to_player_name || `Player ${row.to_player_id}`,
      fromTeamType: row.from_team_type as 'home' | 'away',
      toTeamType: (row.to_team_type || row.from_team_type) as 'home' | 'away',
      passCount: row.pass_count,
      avgX: row.avg_start_x || 0,
      avgY: row.avg_start_y || 0,
      avgEndX: row.avg_end_x || 0,
      avgEndY: row.avg_end_y || 0,
      avgDistance: row.avg_distance || 0,
      successRate: row.success_rate || 0
    }));
  }

  private async getPlayerNodes(client: any, matchId: number, passLinks: PassLink[]): Promise<PlayerNode[]> {
    const result = await client.query(`
      WITH match_teams AS (
        SELECT home_team_id, away_team_id FROM matches WHERE match_id = $1
      ),
      player_team_map AS (
        SELECT 
          e.player_id,
          CASE WHEN e.team_id = mt.home_team_id THEN 'home' ELSE 'away' END AS team_type
        FROM events e
        CROSS JOIN match_teams mt
        WHERE e.match_id = $1 AND e.player_id IS NOT NULL AND e.team_id IS NOT NULL
        GROUP BY e.player_id, e.team_id, mt.home_team_id
      ),
      player_events AS (
        SELECT 
          e.player_id,
          p.player_name,
          ST_X(e.start_geom) AS x,
          ST_Y(e.start_geom) AS y
        FROM events e
        JOIN players p ON e.player_id = p.player_id
        WHERE e.match_id = $1 AND e.player_id IS NOT NULL
      )
      SELECT 
        pe.player_id,
        pe.player_name,
        ptm.team_type,
        AVG(pe.x) AS avg_x,
        AVG(pe.y) AS avg_y
      FROM player_events pe
      JOIN player_team_map ptm ON pe.player_id = ptm.player_id
      GROUP BY pe.player_id, pe.player_name, ptm.team_type;
    `, [matchId]);

    return result.rows.map((row: any) => {
      const playerId = row.player_id;
      const passCount = passLinks.filter(l => l.fromPlayerId === playerId).reduce((sum, l) => sum + l.passCount, 0);
      const receiveCount = passLinks.filter(l => l.toPlayerId === playerId).reduce((sum, l) => sum + l.passCount, 0);
      
      return {
        playerId: playerId,
        playerName: row.player_name || `Player ${playerId}`,
        teamType: row.team_type as 'home' | 'away',
        avgX: row.avg_x || 0,
        avgY: row.avg_y || 0,
        passCount,
        receiveCount,
        totalPasses: passCount + receiveCount,
        isStarter: isStarter(matchId, playerId),
      };
    });
  }

  private async getTeamStats(client: any, matchId: number): Promise<TeamStats> {
    const result = await client.query(`
      WITH match_teams AS (
        SELECT home_team_id, away_team_id FROM matches WHERE match_id = $1
      ),
      player_team_map AS (
        SELECT 
          e.player_id,
          CASE WHEN e.team_id = mt.home_team_id THEN 'home' ELSE 'away' END AS team_type
        FROM events e
        CROSS JOIN match_teams mt
        WHERE e.match_id = $1 AND e.player_id IS NOT NULL AND e.team_id IS NOT NULL
        GROUP BY e.player_id, e.team_id, mt.home_team_id
      ),
      pass_events AS (
        SELECT 
          ptm.team_type,
          e.event_params::jsonb->'pass'->>'outcome' AS outcome,
          ST_Distance(e.start_geom, e.end_geom) AS distance
        FROM events e
        JOIN player_team_map ptm ON e.player_id = ptm.player_id
        WHERE e.match_id = $1 AND e.event_type = 'Pass'
      )
      SELECT 
        team_type,
        COUNT(*) AS total_passes,
        ROUND(
          COUNT(*) FILTER (WHERE outcome IS NULL OR outcome = 'Complete')::numeric 
          / COUNT(*)::numeric * 100,
          2
        ) AS success_rate,
        AVG(distance) AS avg_distance
      FROM pass_events
      WHERE team_type IS NOT NULL
      GROUP BY team_type;
    `, [matchId]);

    const stats: any = {
      home: { totalPasses: 0, successRate: 0, avgDistance: 0 },
      away: { totalPasses: 0, successRate: 0, avgDistance: 0 }
    };

    for (const row of result.rows) {
      stats[row.team_type] = {
        totalPasses: row.total_passes || 0,
        successRate: row.success_rate || 0,
        avgDistance: row.avg_distance || 0
      };
    }

    return stats as TeamStats;
  }
}
