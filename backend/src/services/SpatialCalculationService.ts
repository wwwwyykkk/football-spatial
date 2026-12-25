import { ISpatialCalculationService } from '../interfaces/services/ISpatialCalculationService';
import { pool } from '../config/database';

const PITCH_WIDTH = 120;
const PITCH_HEIGHT = 80;

export class SpatialCalculationService implements ISpatialCalculationService {
  /**
   * 球队热力图：PostGIS 侧按 1m×1m 网格做空间聚合（ST_SnapToGrid + GROUP BY），
   * Node 只负责把聚合后的网格单元组装成 80×120 矩阵并归一化。
   */
  async generateHeatmap(matchId: number, teamType: 'home' | 'away'): Promise<number[][]> {
    const result = await pool.query(
      `WITH team_events AS (
         SELECT e.start_geom AS geom
         FROM events e
         JOIN matches m ON e.match_id = m.match_id
         WHERE e.match_id = $1
           AND e.start_geom IS NOT NULL
           AND ((e.team_id = m.home_team_id AND $2 = 'home')
             OR (e.team_id = m.away_team_id AND $2 = 'away'))
       ),
       grid AS (
         SELECT ST_SnapToGrid(geom, 1, 1) AS cell, COUNT(*)::int AS cnt
         FROM team_events
         WHERE ST_X(geom) >= 0 AND ST_X(geom) < $3
           AND ST_Y(geom) >= 0 AND ST_Y(geom) < $4
         GROUP BY cell
       )
       SELECT ST_X(cell)::int AS x, ST_Y(cell)::int AS y, cnt FROM grid`,
      [matchId, teamType, PITCH_WIDTH, PITCH_HEIGHT]
    );

    const heatmap: number[][] = Array.from({ length: PITCH_HEIGHT }, () =>
      Array(PITCH_WIDTH).fill(0)
    );
    const total = result.rows.reduce((sum: number, row: any) => sum + (Number(row.cnt) || 0), 0);

    if (total > 0) {
      for (const row of result.rows) {
        const x = Number(row.x);
        const y = Number(row.y);
        if (x >= 0 && x < PITCH_WIDTH && y >= 0 && y < PITCH_HEIGHT) {
          heatmap[y][x] = (Number(row.cnt) || 0) / total;
        }
      }
    }

    return heatmap;
  }
}
