import { ISpatialRepository } from '../../interfaces/repositories/ISpatialRepository';
import { pool } from '../../config/database';

export interface SpatialMetricsOutput {
  matchId: number;
  homeTeam: {
    controlRatio: number;
    avgPassLength: number;
    xg: number;
  };
  awayTeam: {
    controlRatio: number;
    avgPassLength: number;
    xg: number;
  };
  timeline: Array<{
    minute: number;
    homeControl: number;
    awayControl: number;
  }>;
}

export class GetSpatialMetricsUseCase {
  constructor(private readonly spatialRepo: ISpatialRepository) {}

  async execute(matchId: number): Promise<SpatialMetricsOutput> {
    const client = await pool.connect();
    
    try {
      const homeTeamResult = await client.query(`
        SELECT 
          COUNT(*) as total_events,
          COUNT(CASE WHEN event_type = 'Pass' THEN 1 END) as passes,
          AVG(
            CASE 
              WHEN event_type = 'Pass' AND start_geom IS NOT NULL AND end_geom IS NOT NULL
              THEN SQRT(POWER(ST_X(end_geom) - ST_X(start_geom), 2) + POWER(ST_Y(end_geom) - ST_Y(start_geom), 2))
              ELSE NULL
            END
          ) as avg_pass_length
        FROM events 
        WHERE match_id = $1 AND team_id = (
          SELECT home_team_id FROM matches WHERE match_id = $1
        )
      `, [matchId]);

      const awayTeamResult = await client.query(`
        SELECT 
          COUNT(*) as total_events,
          COUNT(CASE WHEN event_type = 'Pass' THEN 1 END) as passes,
          AVG(
            CASE 
              WHEN event_type = 'Pass' AND start_geom IS NOT NULL AND end_geom IS NOT NULL
              THEN SQRT(POWER(ST_X(end_geom) - ST_X(start_geom), 2) + POWER(ST_Y(end_geom) - ST_Y(start_geom), 2))
              ELSE NULL
            END
          ) as avg_pass_length
        FROM events 
        WHERE match_id = $1 AND team_id = (
          SELECT away_team_id FROM matches WHERE match_id = $1
        )
      `, [matchId]);

      const xgResult = await client.query(`
        SELECT 
          team_id,
          SUM((event_params->'shot'->>'statsbomb_xg')::float) as total_xg
        FROM events 
        WHERE match_id = $1 AND event_type = 'Shot'
        GROUP BY team_id
      `, [matchId]);

      const homeTeam = homeTeamResult.rows[0];
      const awayTeam = awayTeamResult.rows[0];
      const totalEvents = parseInt(homeTeam.total_events) + parseInt(awayTeam.total_events);

      const homeControl = totalEvents > 0 ? parseInt(homeTeam.total_events) / totalEvents : 0.5;
      const awayControl = totalEvents > 0 ? parseInt(awayTeam.total_events) / totalEvents : 0.5;

      const homeXg = xgResult.rows.find(r => r.team_id === parseInt(homeTeam.team_id))?.total_xg || 0;
      const awayXg = xgResult.rows.find(r => r.team_id === parseInt(awayTeam.team_id))?.total_xg || 0;

      const timeline = [];
      for (let minute = 0; minute <= 90; minute += 10) {
        const homeMinuteResult = await client.query(`
          SELECT COUNT(*) as count
          FROM events 
          WHERE match_id = $1 
            AND team_id = (SELECT home_team_id FROM matches WHERE match_id = $1)
            AND minute >= $2 
            AND minute < $3
        `, [matchId, minute, minute + 10]);
        
        const awayMinuteResult = await client.query(`
          SELECT COUNT(*) as count
          FROM events 
          WHERE match_id = $1 
            AND team_id = (SELECT away_team_id FROM matches WHERE match_id = $1)
            AND minute >= $2 
            AND minute < $3
        `, [matchId, minute, minute + 10]);

        const homeMinuteCount = parseInt(homeMinuteResult.rows[0].count);
        const awayMinuteCount = parseInt(awayMinuteResult.rows[0].count);
        const minuteTotal = homeMinuteCount + awayMinuteCount;

        timeline.push({
          minute,
          homeControl: minuteTotal > 0 ? homeMinuteCount / minuteTotal : 0.5,
          awayControl: minuteTotal > 0 ? awayMinuteCount / minuteTotal : 0.5,
        });
      }

      return {
        matchId,
        homeTeam: {
          controlRatio: Math.round(homeControl * 100),
          avgPassLength: Math.round(parseFloat(homeTeam.avg_pass_length || 0) * 10) / 10,
          xg: Math.round(parseFloat(homeXg || 0) * 100) / 100,
        },
        awayTeam: {
          controlRatio: Math.round(awayControl * 100),
          avgPassLength: Math.round(parseFloat(awayTeam.avg_pass_length || 0) * 10) / 10,
          xg: Math.round(parseFloat(awayXg || 0) * 100) / 100,
        },
        timeline,
      };
    } finally {
      client.release();
    }
  }
}
