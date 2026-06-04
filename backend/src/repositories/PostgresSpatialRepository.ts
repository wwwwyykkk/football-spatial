import { ISpatialRepository } from '../interfaces/repositories/ISpatialRepository';
import { PlayerPosition } from '../domain/value-objects/TrackingFrame';
import { VoronoiCell } from '../domain/value-objects/VoronoiCell';
import { pool } from '../config/database';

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
    const cached = await pool.query(
      'SELECT * FROM spatial_results WHERE match_id = $1 AND event_uuid = $2 AND result_type = $3',
      [matchId, eventUuid, 'voronoi']
    );
    if (cached.rows.length > 0) {
      return cached.rows.map(row => {
        let resultData;
        try {
          resultData = typeof row.result_data === 'string' 
            ? JSON.parse(row.result_data) 
            : row.result_data;
        } catch (e) {
          console.error('Failed to parse result_data:', e);
          resultData = {};
        }
        return {
          playerId: resultData.playerId || row.player_id,
          playerName: resultData.playerName || row.player_name || `Player ${resultData.playerId || row.player_id}`,
          teamType: (resultData.teamType || row.team_type) as 'home' | 'away',
          area: resultData.area || row.area || 0,
          geometry: resultData.geometry || [[[0, 0], [120, 0], [120, 80], [0, 80], [0, 0]]],
        };
      });
    }
    return [];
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
      
      // 删除相关的voronoi缓存
      await client.query(
        'DELETE FROM spatial_results WHERE match_id = $1 AND event_uuid = $2 AND result_type = $3',
        [matchId, eventUuid, 'voronoi']
      );
      
      for (const pos of positions) {
        await client.query(
          `INSERT INTO player_positions (
            match_id, event_uuid, player_id, team_type, is_actor, is_keeper, geom
          ) VALUES ($1, $2, $3, $4, $5, $6, ST_SetSRID(ST_MakePoint($7, $8), 4326))`,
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
        'DELETE FROM spatial_results WHERE match_id = $1 AND event_uuid = $2 AND result_type = $3',
        [matchId, eventUuid, 'voronoi']
      );
      
      for (const cell of cells) {
        const resultData = {
          geometry: cell.geometry,
          playerId: cell.playerId,
          playerName: cell.playerName,
          teamType: cell.teamType,
          area: cell.area
        };
        
        // 确保 geometry 是有效的 JSON 对象而不是字符串
        let geometryToSave = resultData.geometry;
        if (typeof geometryToSave === 'string') {
          try {
            geometryToSave = JSON.parse(geometryToSave);
          } catch (e) {
            geometryToSave = [[[0, 0], [120, 0], [120, 80], [0, 80], [0, 0]]];
          }
        }
        
        const dataToSave = {
          ...resultData,
          geometry: geometryToSave
        };
        
        await client.query(
          `INSERT INTO spatial_results (
            match_id, event_uuid, result_type, result_data
          ) VALUES ($1, $2, $3, $4)`,
          [
            matchId,
            eventUuid,
            'voronoi',
            JSON.stringify(dataToSave)
          ]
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
              ST_SetSRID(pp.geom, 4326) as point_geom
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
              (SELECT geom FROM points_geom)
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
              ST_Intersection(vw.voronoi_geom, ST_MakeEnvelope(0, 0, 120, 80, 4326))
            ) as clipped_geom,
            ST_Area(vw.voronoi_geom) as area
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
            SELECT ST_Collect(ST_SetSRID(geom, 4326)) as geom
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
              ST_Intersection(geom, ST_MakeEnvelope(0, 0, 120, 80, 4326))
            ) as clipped_geom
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
            area: 9600 / points.length, // 估算面积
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
    // 首先尝试从缓存的Voronoi数据计算控制率
    const cached = await this.getVoronoiForEvent(matchId, eventUuid);
    
    if (cached.length > 0) {
      // 基于Voronoi面积计算控制率
      const totalArea = cached.reduce((sum, cell) => sum + cell.area, 0);
      const homeArea = cached
        .filter(cell => cell.teamType === 'home')
        .reduce((sum, cell) => sum + cell.area, 0);
      const awayArea = cached
        .filter(cell => cell.teamType === 'away')
        .reduce((sum, cell) => sum + cell.area, 0);
      
      return {
        homeControlRatio: totalArea > 0 ? homeArea / totalArea : 0.5,
        awayControlRatio: totalArea > 0 ? awayArea / totalArea : 0.5,
      };
    }
    
    // 如果没有缓存，使用球员数量（降级方案）
    const result = await pool.query(
      `SELECT 
        team_type,
        COUNT(*) as count
      FROM player_positions
      WHERE match_id = $1 AND event_uuid = $2
      GROUP BY team_type`,
      [matchId, eventUuid]
    );

    const homeCount = result.rows.find(r => r.team_type === 'home')?.count || 0;
    const awayCount = result.rows.find(r => r.team_type === 'away')?.count || 0;
    const total = homeCount + awayCount;

    return {
      homeControlRatio: total > 0 ? homeCount / total : 0.5,
      awayControlRatio: total > 0 ? awayCount / total : 0.5,
    };
  }
}
