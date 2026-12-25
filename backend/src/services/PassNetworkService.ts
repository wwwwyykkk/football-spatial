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
  /**
   * 传球网络分析：要素表（pass_network_nodes / pass_network_edges）首次请求时物化，
   * 之后直接从要素表读取，几何由 PostGIS 生成并统一 SRID 0。
   */
  async analyzePassNetwork(matchId: number): Promise<PassNetwork> {
    const client = await pool.connect();

    try {
      const built = await client.query(
        `SELECT EXISTS(SELECT 1 FROM pass_network_nodes WHERE match_id = $1) AS built`,
        [matchId]
      );
      if (!built.rows[0]?.built) {
        await this.materializePassNetwork(client, matchId);
      }

      const nodes = await this.readNodes(client, matchId);
      const links = await this.readLinks(client, matchId);
      const teamStats = await this.getTeamStats(client, matchId);

      return {
        matchId,
        nodes,
        links,
        teamStats
      };
    } finally {
      client.release();
    }
  }

  /**
   * 从 events 聚合出节点/边，写入要素表（按 match_id 幂等替换）。
   * 几何在 PostGIS 侧用 ST_MakePoint / ST_MakeLine 生成。
   */
  private async materializePassNetwork(client: any, matchId: number): Promise<void> {
    const links = await this.getPassLinks(client, matchId);
    const nodes = await this.getPlayerNodes(client, matchId, links);

    const nodePayload = nodes.map((node) => ({
      player_id: node.playerId,
      player_name: node.playerName,
      team_type: node.teamType,
      pass_count: node.passCount,
      receive_count: node.receiveCount,
      total_passes: node.totalPasses,
      is_starter: node.isStarter,
      avg_x: node.avgX,
      avg_y: node.avgY
    }));

    const edgePayload = links.map((link) => ({
      from_player_id: link.fromPlayerId,
      from_player_name: link.fromPlayerName,
      to_player_id: link.toPlayerId,
      to_player_name: link.toPlayerName,
      from_team_type: link.fromTeamType,
      to_team_type: link.toTeamType,
      pass_count: link.passCount,
      success_rate: link.successRate,
      avg_distance: link.avgDistance,
      avg_x: link.avgX,
      avg_y: link.avgY,
      avg_end_x: link.avgEndX,
      avg_end_y: link.avgEndY
    }));

    await client.query('BEGIN');
    try {
      await client.query('DELETE FROM pass_network_edges WHERE match_id = $1', [matchId]);
      await client.query('DELETE FROM pass_network_nodes WHERE match_id = $1', [matchId]);

      await client.query(`
        INSERT INTO pass_network_nodes (
          match_id, player_id, player_name, team_type,
          pass_count, receive_count, total_passes, is_starter, geom
        )
        SELECT
          $1, r.player_id, r.player_name, r.team_type,
          r.pass_count, r.receive_count, r.total_passes, r.is_starter,
          ST_SetSRID(ST_MakePoint(r.avg_x, r.avg_y), 0)
        FROM jsonb_to_recordset($2::jsonb) AS r(
          player_id INTEGER,
          player_name TEXT,
          team_type TEXT,
          pass_count INTEGER,
          receive_count INTEGER,
          total_passes INTEGER,
          is_starter BOOLEAN,
          avg_x DOUBLE PRECISION,
          avg_y DOUBLE PRECISION
        )
      `, [matchId, JSON.stringify(nodePayload)]);

      await client.query(`
        INSERT INTO pass_network_edges (
          match_id, from_player_id, from_player_name, to_player_id, to_player_name,
          from_team_type, to_team_type, pass_count, success_rate, avg_distance, geom
        )
        SELECT
          $1, r.from_player_id, r.from_player_name, r.to_player_id, r.to_player_name,
          r.from_team_type, r.to_team_type, r.pass_count, r.success_rate, r.avg_distance,
          ST_SetSRID(ST_MakeLine(ST_MakePoint(r.avg_x, r.avg_y), ST_MakePoint(r.avg_end_x, r.avg_end_y)), 0)
        FROM jsonb_to_recordset($2::jsonb) AS r(
          from_player_id INTEGER,
          from_player_name TEXT,
          to_player_id INTEGER,
          to_player_name TEXT,
          from_team_type TEXT,
          to_team_type TEXT,
          pass_count INTEGER,
          success_rate DOUBLE PRECISION,
          avg_distance DOUBLE PRECISION,
          avg_x DOUBLE PRECISION,
          avg_y DOUBLE PRECISION,
          avg_end_x DOUBLE PRECISION,
          avg_end_y DOUBLE PRECISION
        )
      `, [matchId, JSON.stringify(edgePayload)]);

      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  }

  private async readNodes(client: any, matchId: number): Promise<PlayerNode[]> {
    const result = await client.query(`
      SELECT
        player_id,
        player_name,
        team_type,
        pass_count,
        receive_count,
        total_passes,
        is_starter,
        ST_X(geom) AS avg_x,
        ST_Y(geom) AS avg_y
      FROM pass_network_nodes
      WHERE match_id = $1
      ORDER BY team_type, player_id
    `, [matchId]);

    return result.rows.map((row: any) => {
      const playerId = Number(row.player_id);
      return {
        playerId,
        playerName: row.player_name || `Player ${playerId}`,
        teamType: row.team_type as 'home' | 'away',
        avgX: Number(row.avg_x) || 0,
        avgY: Number(row.avg_y) || 0,
        passCount: Number(row.pass_count) || 0,
        receiveCount: Number(row.receive_count) || 0,
        totalPasses: Number(row.total_passes) || 0,
        isStarter: row.is_starter !== false
      };
    });
  }

  private async readLinks(client: any, matchId: number): Promise<PassLink[]> {
    const result = await client.query(`
      SELECT
        from_player_id,
        from_player_name,
        to_player_id,
        to_player_name,
        from_team_type,
        to_team_type,
        pass_count,
        success_rate,
        avg_distance,
        ST_X(ST_StartPoint(geom)) AS avg_start_x,
        ST_Y(ST_StartPoint(geom)) AS avg_start_y,
        ST_X(ST_EndPoint(geom)) AS avg_end_x,
        ST_Y(ST_EndPoint(geom)) AS avg_end_y
      FROM pass_network_edges
      WHERE match_id = $1
      ORDER BY pass_count DESC, from_player_id, to_player_id
    `, [matchId]);

    return result.rows.map((row: any) => this.mapLinkRow(row));
  }

  private mapLinkRow(row: any): PassLink {
    const fromPlayerId = Number(row.from_player_id);
    const toPlayerId = Number(row.to_player_id);
    return {
      fromPlayerId,
      fromPlayerName: row.from_player_name || `Player ${fromPlayerId}`,
      toPlayerId,
      toPlayerName: row.to_player_name || `Player ${toPlayerId}`,
      fromTeamType: row.from_team_type as 'home' | 'away',
      toTeamType: (row.to_team_type || row.from_team_type) as 'home' | 'away',
      passCount: Number(row.pass_count) || 0,
      avgX: Number(row.avg_start_x) || 0,
      avgY: Number(row.avg_start_y) || 0,
      avgEndX: Number(row.avg_end_x) || 0,
      avgEndY: Number(row.avg_end_y) || 0,
      avgDistance: Number(row.avg_distance) || 0,
      successRate: Number(row.success_rate) || 0
    };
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

    return result.rows.map((row: any) => this.mapLinkRow(row));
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
      const playerId = Number(row.player_id);
      const passCount = passLinks.filter(l => l.fromPlayerId === playerId).reduce((sum, l) => sum + l.passCount, 0);
      const receiveCount = passLinks.filter(l => l.toPlayerId === playerId).reduce((sum, l) => sum + l.passCount, 0);

      return {
        playerId: playerId,
        playerName: row.player_name || `Player ${playerId}`,
        teamType: row.team_type as 'home' | 'away',
        avgX: Number(row.avg_x) || 0,
        avgY: Number(row.avg_y) || 0,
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
        totalPasses: Number(row.total_passes) || 0,
        successRate: Number(row.success_rate) || 0,
        avgDistance: Number(row.avg_distance) || 0
      };
    }

    return stats as TeamStats;
  }
}
