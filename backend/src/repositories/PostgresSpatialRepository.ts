import { ISpatialRepository } from '../interfaces/repositories/ISpatialRepository';
import { PlayerPosition } from '../domain/value-objects/TrackingFrame';
import { VoronoiCell } from '../domain/value-objects/VoronoiCell';
import { pool } from '../config/database';
import { ControlBucket, MatchControlMetrics } from '../interfaces/repositories/ISpatialRepository';

/** 整场控域率的采样帧数：按比赛事件顺序均匀抽取 */
export const CONTROL_SAMPLE_FRAMES = 20;

export class PostgresSpatialRepository implements ISpatialRepository {
  async getPlayerPositions(matchId: number, eventUuid: string): Promise<PlayerPosition[]> {
    const result = await pool.query(
      `SELECT player_id, team_type, is_actor, is_keeper, ST_X(geom) as x, ST_Y(geom) as y
       FROM player_positions
       WHERE match_id = $1 AND event_uuid = $2`,
      [matchId, eventUuid]
    );
    return result.rows.map(row => ({
      playerId: row.player_id,
      teamType: row.team_type as 'home' | 'away',
      isActor: row.is_actor,
      isKeeper: row.is_keeper,
      x: row.x,
      y: row.y,
    }));
  }

  async getVoronoiForEvent(matchId: number, eventUuid: string): Promise<VoronoiCell[]> {
    // Voronoi 单元以矢量要素形式存放在 voronoi_cells 表（geometry + 属性）
    const result = await pool.query(
      `SELECT
         vc.player_id,
         COALESCE(p.player_name, 'Player ' || vc.player_id) AS player_name,
         vc.team_type,
         vc.area_sqm,
         ST_AsGeoJSON(vc.geom) AS geom_json
       FROM voronoi_cells vc
       LEFT JOIN players p ON vc.player_id = p.player_id
       WHERE vc.match_id = $1 AND vc.event_uuid = $2
       ORDER BY vc.player_id`,
      [matchId, eventUuid]
    );

    return result.rows.map((row: any) => {
      let geometry: number[][][] = [[[0, 0], [120, 0], [120, 80], [0, 80], [0, 0]]];
      if (row.geom_json) {
        try {
          const parsed = typeof row.geom_json === 'string' ? JSON.parse(row.geom_json) : row.geom_json;
          if (parsed?.type === 'Polygon' && Array.isArray(parsed.coordinates)) {
            geometry = parsed.coordinates;
          } else if (parsed?.type === 'MultiPolygon' && Array.isArray(parsed.coordinates?.[0])) {
            geometry = parsed.coordinates[0];
          } else if (Array.isArray(parsed?.coordinates)) {
            geometry = parsed.coordinates;
          }
        } catch (e) {
          console.error('Failed to parse Voronoi geometry:', e);
        }
      }
      return {
        playerId: Number(row.player_id),
        playerName: row.player_name || `Player ${row.player_id}`,
        teamType: row.team_type as 'home' | 'away',
        area: Number(row.area_sqm) || 0,
        geometry,
      };
    });
  }

  async savePlayerPositions(positions: PlayerPosition[], matchId: number, eventUuid: string): Promise<void> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      
      // 删除旧数据
      await client.query(
        'DELETE FROM player_positions WHERE match_id = $1 AND event_uuid = $2',
        [matchId, eventUuid]
      );
      
      // 删除相关的 Voronoi 要素缓存
      await client.query(
        'DELETE FROM voronoi_cells WHERE match_id = $1 AND event_uuid = $2',
        [matchId, eventUuid]
      );
      
      for (const pos of positions) {
        await client.query(
          `INSERT INTO player_positions (
            match_id, event_uuid, player_id, team_type, is_actor, is_keeper, geom
          ) VALUES ($1, $2, $3, $4, $5, $6, ST_SetSRID(ST_MakePoint($7, $8), 0))`,
          [matchId, eventUuid, pos.playerId, pos.teamType, pos.isActor, pos.isKeeper, pos.x, pos.y]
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

  async saveVoronoiResult(matchId: number, eventUuid: string, cells: VoronoiCell[]): Promise<void> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // 删除旧缓存
      await client.query(
        'DELETE FROM voronoi_cells WHERE match_id = $1 AND event_uuid = $2',
        [matchId, eventUuid]
      );

      for (const cell of cells) {
        const geojson = JSON.stringify({ type: 'Polygon', coordinates: cell.geometry });
        await client.query(
          `INSERT INTO voronoi_cells (match_id, event_uuid, player_id, team_type, area_sqm, geom)
           VALUES ($1, $2, $3, $4, $5, ST_SetSRID(ST_GeomFromGeoJSON($6), 0))`,
          [matchId, eventUuid, cell.playerId, cell.teamType, cell.area, geojson]
        );
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      console.error('Error saving Voronoi result:', err);
      throw err;
    } finally {
      client.release();
    }
  }

  async calculateVoronoi(matchId: number, eventUuid: string): Promise<VoronoiCell[]> {
    const cached = await this.getVoronoiForEvent(matchId, eventUuid);
    if (cached.length > 0) return cached;

    const client = await pool.connect();
    try {
      // 首先获取球员位置数据
      const pointsResult = await client.query(
        `SELECT 
          pp.player_id,
          COALESCE(pl.player_name, 'Player ' || pp.player_id) as player_name,
          pp.team_type,
          ST_X(pp.geom) as x,
          ST_Y(pp.geom) as y,
          pp.geom as point_geom
        FROM player_positions pp
        LEFT JOIN players pl ON pp.player_id = pl.player_id
        WHERE pp.match_id = $1 AND pp.event_uuid = $2
        ORDER BY pp.player_id`,
        [matchId, eventUuid]
      );

      if (pointsResult.rows.length === 0) {
        return [];
      }

      const points = pointsResult.rows;
      
      if (points.length < 2) {
        // 只有1个或更少的球员，返回整个球场
        return points.map(p => ({
          playerId: p.player_id,
          playerName: p.player_name,
          teamType: p.team_type,
          area: 9600, // 120 * 80
          geometry: [[[0, 0], [120, 0], [120, 80], [0, 80], [0, 0]]]
        }));
      }

      try {
        // 使用空间连接计算Voronoi多边形与球员的正确映射
        // 修复：使用ST_PointOnSurface确保点在多边形内，并使用空间连接
        const voronoiResult = await client.query(`
          WITH points_data AS (
            SELECT 
              pp.player_id,
              COALESCE(pl.player_name, 'Player ' || pp.player_id) as player_name,
              pp.team_type,
              ST_SetSRID(pp.geom, 0) as point_geom
            FROM player_positions pp
            LEFT JOIN players pl ON pp.player_id = pl.player_id
            WHERE pp.match_id = $1 AND pp.event_uuid = $2
          ),
          points_geom AS (
            SELECT ST_Collect(point_geom) as geom
            FROM points_data
          ),
          voronoi_polys AS (
            SELECT (ST_Dump(ST_VoronoiPolygons(
              (SELECT geom FROM points_geom),
              0,
              ST_MakeEnvelope(0, 0, 120, 80, 0)
            ))).geom as geom
          ),
          voronoi_with_index AS (
            SELECT 
              ROW_NUMBER() OVER () as idx,
              geom as voronoi_geom
            FROM voronoi_polys
          )
          SELECT 
            pd.player_id,
            pd.player_name,
            pd.team_type,
            vw.idx as voronoi_idx,
            ST_AsGeoJSON(
              ST_Intersection(vw.voronoi_geom, ST_MakeEnvelope(0, 0, 120, 80, 0))
            ) as clipped_geom,
            ST_Area(
              ST_Intersection(vw.voronoi_geom, ST_MakeEnvelope(0, 0, 120, 80, 0))
            ) as area
          FROM voronoi_with_index vw
          CROSS JOIN LATERAL (
            SELECT pd_inner.*
            FROM points_data pd_inner
            ORDER BY pd_inner.point_geom <-> ST_PointOnSurface(vw.voronoi_geom)
            LIMIT 1
          ) pd
        `, [matchId, eventUuid]);

        if (voronoiResult.rows.length === 0) {
          console.warn('Voronoi计算返回空结果，使用降级方案');
          throw new Error('Voronoi返回空结果');
        }

        const cells: VoronoiCell[] = [];
        
        for (const row of voronoiResult.rows) {
          let geometry;
          if (row.clipped_geom) {
            try {
              const parsed = JSON.parse(row.clipped_geom);
              geometry = parsed.coordinates || [[[0, 0], [120, 0], [120, 80], [0, 80], [0, 0]]];
            } catch (e) {
              console.error('Failed to parse geometry:', e);
              geometry = [[[0, 0], [120, 0], [120, 80], [0, 80], [0, 0]]];
            }
          } else {
            geometry = [[[0, 0], [120, 0], [120, 80], [0, 80], [0, 0]]];
          }
          
          cells.push({
            playerId: row.player_id,
            playerName: row.player_name,
            teamType: row.team_type,
            area: parseFloat(row.area) || 0,
            geometry: geometry
          });
        }

        if (cells.length > 0) {
          await this.saveVoronoiResult(matchId, eventUuid, cells);
        }

        return cells;
      } catch (voronoiError) {
        console.error('Voronoi spatial join failed, trying fallback:', voronoiError);
        
        // 降级方案：使用原来的索引顺序（不完美，但可用）
        const fallbackResult = await client.query(`
          WITH points_geom AS (
            SELECT ST_Collect(ST_SetSRID(geom, 0)) as geom
            FROM player_positions
            WHERE match_id = $1 AND event_uuid = $2
          ),
          voronoi_polys AS (
            SELECT (ST_Dump(ST_VoronoiPolygons(
              (SELECT geom FROM points_geom)
            ))).geom as geom
          )
          SELECT 
            ROW_NUMBER() OVER () as idx,
            ST_AsGeoJSON(
              ST_Intersection(geom, ST_MakeEnvelope(0, 0, 120, 80, 0))
            ) as clipped_geom,
            ST_Area(
              ST_Intersection(geom, ST_MakeEnvelope(0, 0, 120, 80, 0))
            ) as area
          FROM voronoi_polys
        `, [matchId, eventUuid]);

        const cells: VoronoiCell[] = [];
        
        for (let i = 0; i < fallbackResult.rows.length && i < points.length; i++) {
          const row = fallbackResult.rows[i];
          const point = points[i];
          
          let geometry;
          if (row.clipped_geom) {
            try {
              const parsed = JSON.parse(row.clipped_geom);
              geometry = parsed.coordinates || [[[0, 0], [120, 0], [120, 80], [0, 80], [0, 0]]];
            } catch (e) {
              geometry = [[[0, 0], [120, 0], [120, 80], [0, 80], [0, 0]]];
            }
          } else {
            geometry = [[[0, 0], [120, 0], [120, 80], [0, 80], [0, 0]]];
          }
          
          cells.push({
            playerId: point.player_id,
            playerName: point.player_name,
            teamType: point.team_type,
            area: parseFloat(row.area) || 9600 / points.length,
            geometry: geometry
          });
        }
        
        if (cells.length > 0) {
          await this.saveVoronoiResult(matchId, eventUuid, cells);
        }
        
        return cells;
      }
    } finally {
      client.release();
    }
  }

  async getControlMetrics(matchId: number, eventUuid: string): Promise<{
    homeControlRatio: number;
    awayControlRatio: number;
  }> {
    // 控制率统一为 Voronoi 面积口径：直接在 voronoi_cells 要素表上做面积聚合 SQL
    const queryAreas = async () => {
      const result = await pool.query(
        `SELECT
           COALESCE(SUM(area_sqm), 0) AS total_area,
           COALESCE(SUM(area_sqm) FILTER (WHERE team_type = 'home'), 0) AS home_area,
           COALESCE(SUM(area_sqm) FILTER (WHERE team_type = 'away'), 0) AS away_area
         FROM voronoi_cells
         WHERE match_id = $1 AND event_uuid = $2`,
        [matchId, eventUuid]
      );
      const row = result.rows[0] || {};
      return {
        totalArea: Number(row.total_area) || 0,
        homeArea: Number(row.home_area) || 0,
        awayArea: Number(row.away_area) || 0,
      };
    };

    let areas = await queryAreas();
    if (areas.totalArea <= 0) {
      await this.calculateVoronoi(matchId, eventUuid);
      areas = await queryAreas();
    }
    if (areas.totalArea <= 0) {
      return { homeControlRatio: 0.5, awayControlRatio: 0.5 };
    }

    return {
      homeControlRatio: areas.homeArea / areas.totalArea,
      awayControlRatio: areas.awayArea / areas.totalArea,
    };
  }

  /**
   * 整场控域率（Voronoi 面积口径）：
   * 1. 从 player_positions 按事件顺序均匀采样 CONTROL_SAMPLE_FRAMES 帧；
   * 2. 在 PostGIS 内对每帧计算 Voronoi（extend_to 覆盖整个 120×80 球场）、映射到最近球员并裁剪；
   * 3. 将采样帧的单元幂等写入 voronoi_cells 要素表，再按帧/球队聚合面积；
   * 4. 同时按事件分钟归入 10 分钟桶，用于时间轴控域率。
   */
  async getMatchControlMetrics(matchId: number): Promise<MatchControlMetrics> {
    const result = await pool.query(`
      WITH frames AS (
        SELECT pp.event_uuid,
               MIN(e.event_index) AS event_index,
               MIN(e.minute) AS minute
        FROM player_positions pp
        LEFT JOIN events e ON e.event_id = pp.event_uuid AND e.match_id = pp.match_id
        WHERE pp.match_id = $1
        GROUP BY pp.event_uuid
        HAVING COUNT(*) >= 2
      ),
      ranked AS (
        SELECT event_uuid, minute,
               NTILE($2::int) OVER (ORDER BY event_index NULLS LAST, event_uuid) AS bucket
        FROM frames
      ),
      sampled AS (
        SELECT (array_agg(event_uuid ORDER BY event_uuid))[1] AS event_uuid,
               (array_agg(minute ORDER BY event_uuid))[1] AS minute
        FROM ranked
        GROUP BY bucket
      ),
      sampled_points AS (
        SELECT s.event_uuid, pp.player_id, pp.team_type, ST_SetSRID(pp.geom, 0) AS point_geom
        FROM player_positions pp
        JOIN sampled s ON s.event_uuid = pp.event_uuid
      ),
      per_frame AS (
        SELECT event_uuid,
               ST_VoronoiPolygons(ST_Collect(point_geom), 0, ST_MakeEnvelope(0, 0, 120, 80, 0)) AS voronoi
        FROM sampled_points
        GROUP BY event_uuid
      ),
      cells AS (
        SELECT pf.event_uuid, (ST_Dump(pf.voronoi)).geom AS cell
        FROM per_frame pf
      ),
      mapped AS (
        SELECT c.event_uuid, c.cell, nearest.player_id, nearest.team_type
        FROM cells c
        CROSS JOIN LATERAL (
          SELECT sp.player_id, sp.team_type
          FROM sampled_points sp
          WHERE sp.event_uuid = c.event_uuid
          ORDER BY sp.point_geom <-> ST_PointOnSurface(c.cell)
          LIMIT 1
        ) nearest
      ),
      clipped AS (
        SELECT event_uuid, player_id, team_type,
               ST_Intersection(cell, ST_MakeEnvelope(0, 0, 120, 80, 0)) AS geom
        FROM mapped
      ),
      upserted AS (
        INSERT INTO voronoi_cells (match_id, event_uuid, player_id, team_type, area_sqm, geom)
        SELECT $1, event_uuid, player_id, team_type, ST_Area(geom), geom
        FROM clipped
        WHERE NOT ST_IsEmpty(geom) AND ST_Area(geom) > 0
        ON CONFLICT (match_id, event_uuid, player_id)
        DO UPDATE SET team_type = EXCLUDED.team_type,
                      area_sqm = EXCLUDED.area_sqm,
                      geom = EXCLUDED.geom
        RETURNING event_uuid, team_type, area_sqm
      )
      SELECT u.event_uuid, s.minute, u.team_type, SUM(u.area_sqm) AS area
      FROM upserted u
      JOIN sampled s ON s.event_uuid = u.event_uuid
      GROUP BY u.event_uuid, s.minute, u.team_type
    `, [matchId, CONTROL_SAMPLE_FRAMES]);

    let homeArea = 0;
    let awayArea = 0;
    const frames = new Set<string>();
    const bucketAreas = new Map<number, { home: number; away: number }>();

    for (const row of result.rows as any[]) {
      const team = row.team_type;
      if (team !== 'home' && team !== 'away') continue;

      const area = Number(row.area) || 0;
      frames.add(String(row.event_uuid));
      if (team === 'home') homeArea += area;
      else awayArea += area;

      if (row.minute !== null && row.minute !== undefined) {
        const minute = Number(row.minute);
        if (Number.isFinite(minute)) {
          const bucket = Math.min(90, Math.max(0, Math.floor(minute / 10) * 10));
          const current = bucketAreas.get(bucket) || { home: 0, away: 0 };
          current[team as 'home' | 'away'] += area;
          bucketAreas.set(bucket, current);
        }
      }
    }

    const totalArea = homeArea + awayArea;
    const homeRatio = totalArea > 0 ? homeArea / totalArea : 0.5;
    const awayRatio = totalArea > 0 ? awayArea / totalArea : 0.5;

    const buckets: ControlBucket[] = [];
    for (let minute = 0; minute <= 90; minute += 10) {
      const areas = bucketAreas.get(minute);
      const bucketTotal = areas ? areas.home + areas.away : 0;
      buckets.push({
        minute,
        homeRatio: areas && bucketTotal > 0 ? areas.home / bucketTotal : 0.5,
        awayRatio: areas && bucketTotal > 0 ? areas.away / bucketTotal : 0.5,
      });
    }

    return {
      homeRatio,
      awayRatio,
      sampleFrames: frames.size,
      buckets,
    };
  }
}
