import { ISpatialCalculationService } from '../interfaces/services/ISpatialCalculationService';
import { VoronoiCell } from '../domain/value-objects/VoronoiCell';
import { pool } from '../config/database';

export class SpatialCalculationService implements ISpatialCalculationService {
  computeVoronoi(points: { x: number; y: number; playerId: number }[]): VoronoiCell[] {
    const cells: VoronoiCell[] = [];
    const totalArea = 120 * 80;
    const areaPerPlayer = totalArea / points.length;

    for (const point of points) {
      cells.push(new VoronoiCell(
        point.playerId,
        `Player ${point.playerId}`,
        'home',
        areaPerPlayer,
        this.generateSimplePolygon(point.x, point.y)
      ));
    }
    return cells;
  }

  private generateSimplePolygon(x: number, y: number): number[][][] {
    const size = 15;
    return [[
      [x - size, y - size],
      [x + size, y - size],
      [x + size, y + size],
      [x - size, y + size],
      [x - size, y - size],
    ]];
  }

  async calculatePitchControl(matchId: number, minute: number): Promise<number[][]> {
    const result = await pool.query(
      `SELECT ST_AsGeoJSON(start_geom) as geom, event_type
       FROM events
       WHERE match_id = $1 AND minute <= $2
       ORDER BY minute, second`,
      [matchId, minute]
    );

    const grid: number[][] = Array(80).fill(null).map(() => Array(120).fill(0));
    
    result.rows.forEach(row => {
      const geom = JSON.parse(row.geom);
      if (geom && geom.coordinates) {
        const x = Math.floor(geom.coordinates[0]);
        const y = Math.floor(geom.coordinates[1]);
        if (x >= 0 && x < 120 && y >= 0 && y < 80) {
          grid[y][x] += row.event_type === 'Pass' ? 0.5 : 0.2;
        }
      }
    });

    return grid;
  }

  async generateHeatmap(matchId: number, teamType: 'home' | 'away'): Promise<number[][]> {
    const result = await pool.query(
      `SELECT ST_AsGeoJSON(start_geom) as geom
       FROM events e
       JOIN matches m ON e.match_id = m.match_id
       WHERE e.match_id = $1
         AND e.team_id IS NOT NULL
         AND ((e.team_id = m.home_team_id AND $2 = 'home')
              OR (e.team_id = m.away_team_id AND $2 = 'away'))`,
      [matchId, teamType]
    );

    const grid: number[][] = Array(80).fill(null).map(() => Array(120).fill(0));
    const totalEvents = result.rows.length;

    result.rows.forEach(row => {
      const geom = JSON.parse(row.geom);
      if (geom && geom.coordinates) {
        const x = Math.floor(geom.coordinates[0]);
        const y = Math.floor(geom.coordinates[1]);
        if (x >= 0 && x < 120 && y >= 0 && y < 80) {
          grid[y][x]++;
        }
      }
    });

    if (totalEvents > 0) {
      for (let y = 0; y < 80; y++) {
        for (let x = 0; x < 120; x++) {
          grid[y][x] = grid[y][x] / totalEvents;
        }
      }
    }

    return grid;
  }
}