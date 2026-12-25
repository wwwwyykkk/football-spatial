import { ISpatialRepository } from '../../interfaces/repositories/ISpatialRepository';
import { pool } from '../../config/database';

export interface SpatialMetricsOutput {
  matchId: number;
  /** 控域率口径：voronoi_area = Voronoi 面积统计；unavailable = 该场无 360 帧可算 */
  controlSource: 'voronoi_area' | 'unavailable';
  /** 参与控域率统计的采样帧数 */
  controlSampleFrames: number;
  homeTeam: {
    /** Voronoi 面积口径空间控制率（%） */
    controlRatio: number;
    /** 事件计数口径占比（%），仅作对照，不参与空间控制率 */
    eventShare: number;
    avgPassLength: number;
    xg: number;
  };
  awayTeam: {
    controlRatio: number;
    eventShare: number;
    avgPassLength: number;
    xg: number;
  };
  timeline: Array<{
    minute: number;
    /** Voronoi 面积口径控域率（0..1） */
    homeControl: number;
    awayControl: number;
    /** 事件计数口径占比（0..1），仅作对照 */
    homeEventShare: number;
    awayEventShare: number;
  }>;
}

export class GetSpatialMetricsUseCase {
  constructor(private readonly spatialRepo: ISpatialRepository) {}

  async execute(matchId: number): Promise<SpatialMetricsOutput> {
    // 空间控制率统一走 Voronoi 面积口径（PostGIS 采样帧 + voronoi_cells 要素表聚合）
    const control = await this.spatialRepo.getMatchControlMetrics(matchId);

    const client = await pool.connect();

    try {
      const homeTeamResult = await client.query(`
        SELECT 
          team_id,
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
        GROUP BY team_id
      `, [matchId]);

      const awayTeamResult = await client.query(`
        SELECT 
          team_id,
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
        GROUP BY team_id
      `, [matchId]);

      const xgResult = await client.query(`
        SELECT 
          team_id,
          SUM((event_params->'shot'->>'statsbomb_xg')::float) as total_xg
        FROM events 
        WHERE match_id = $1 AND event_type = 'Shot'
        GROUP BY team_id
      `, [matchId]);

      const homeTeam = homeTeamResult.rows[0] || { total_events: '0', passes: '0', avg_pass_length: null, team_id: null };
      const awayTeam = awayTeamResult.rows[0] || { total_events: '0', passes: '0', avg_pass_length: null, team_id: null };
      const homeEvents = parseInt(homeTeam.total_events) || 0;
      const awayEvents = parseInt(awayTeam.total_events) || 0;
      const totalEvents = homeEvents + awayEvents;

      const homeEventShare = totalEvents > 0 ? homeEvents / totalEvents : 0.5;
      const awayEventShare = totalEvents > 0 ? awayEvents / totalEvents : 0.5;

      const homeXg = xgResult.rows.find(r => Number(r.team_id) === Number(homeTeam.team_id))?.total_xg || 0;
      const awayXg = xgResult.rows.find(r => Number(r.team_id) === Number(awayTeam.team_id))?.total_xg || 0;

      const controlAvailable = control.sampleFrames > 0;
      const homeControlPct = Math.round((controlAvailable ? control.homeRatio : 0.5) * 100);
      const awayControlPct = controlAvailable ? 100 - homeControlPct : 50;
      const homeEventSharePct = totalEvents > 0 ? Math.round(homeEventShare * 100) : 50;
      const awayEventSharePct = totalEvents > 0 ? 100 - homeEventSharePct : 50;

      const bucketByMinute = new Map(control.buckets.map((bucket) => [bucket.minute, bucket]));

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
        const bucket = bucketByMinute.get(minute);

        timeline.push({
          minute,
          homeControl: bucket ? bucket.homeRatio : 0.5,
          awayControl: bucket ? bucket.awayRatio : 0.5,
          homeEventShare: minuteTotal > 0 ? homeMinuteCount / minuteTotal : 0.5,
          awayEventShare: minuteTotal > 0 ? awayMinuteCount / minuteTotal : 0.5,
        });
      }

      return {
        matchId,
        controlSource: controlAvailable ? 'voronoi_area' : 'unavailable',
        controlSampleFrames: control.sampleFrames,
        homeTeam: {
          controlRatio: homeControlPct,
          eventShare: homeEventSharePct,
          avgPassLength: Math.round(parseFloat(homeTeam.avg_pass_length || 0) * 10) / 10,
          xg: Math.round(parseFloat(homeXg || 0) * 100) / 100,
        },
        awayTeam: {
          controlRatio: awayControlPct,
          eventShare: awayEventSharePct,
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
