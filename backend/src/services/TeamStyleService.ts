import { pool } from '../config/database';

export interface TeamStyleDNA {
  teamId: number;
  teamName: string;
  archetype: string;
  confidence: number;
  possession: number;
  directness: number;
  pressing: number;
  width: number;
  progression: number;
  transition: number;
  description: string;
}

const STYLE_AXES: Array<keyof Pick<TeamStyleDNA, 'possession' | 'directness' | 'pressing' | 'width' | 'progression' | 'transition'>> = [
  'possession',
  'directness',
  'pressing',
  'width',
  'progression',
  'transition',
];

export class TeamStyleService {
  async analyzeTeamStyle(teamId: number, matchId?: number): Promise<any> {
    const client = await pool.connect();
    
    try {
      let whereClause = 'WHERE team_id = $1';
      const params: any[] = [teamId];
      
      if (matchId) {
        whereClause += ' AND match_id = $2';
        params.push(matchId);
      }

      const eventsResult = await client.query(`
        SELECT 
          COUNT(*) as total_events,
          COUNT(CASE WHEN event_type = 'Pass' THEN 1 END) as passes,
          COUNT(CASE WHEN event_type = 'Shot' THEN 1 END) as shots,
          COUNT(CASE WHEN event_type = 'Pressure' THEN 1 END) as pressures,
          COUNT(CASE WHEN event_type = 'Ball Recovery' THEN 1 END) as recoveries
        FROM events 
        ${whereClause}
      `, params);

      const passResult = await client.query(`
        SELECT 
          COUNT(*) as total_passes,
          AVG(
            CASE 
              WHEN start_geom IS NOT NULL AND end_geom IS NOT NULL
              THEN SQRT(POWER(ST_X(end_geom) - ST_X(start_geom), 2) + POWER(ST_Y(end_geom) - ST_Y(start_geom), 2))
              ELSE NULL
            END
          ) as avg_pass_length,
          AVG(
            CASE 
              WHEN end_geom IS NOT NULL AND ST_X(end_geom) > 80
              THEN 1.0
              ELSE 0.0
            END
          ) as progressive_passes_ratio
        FROM events 
        ${whereClause} AND event_type = 'Pass'
      `, params);

      const positionResult = await client.query(`
        SELECT 
          AVG(ST_X(start_geom)) as avg_x,
          STDDEV(ST_X(start_geom)) as stddev_x
        FROM events 
        ${whereClause} AND start_geom IS NOT NULL
      `, params);

      const events = eventsResult.rows[0];
      const passes = passResult.rows[0];
      const positions = positionResult.rows[0];

      const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
      const totalEvents = parseInt(events.total_events) || 0;
      const totalPasses = parseInt(passes.total_passes) || 0;
      const avgPassLength = parseFloat(passes.avg_pass_length) || 0;
      const pressures = parseInt(events.pressures) || 0;
      const recoveries = parseInt(events.recoveries) || 0;
      const avgXRaw = positions.avg_x;
      const hasPosition = avgXRaw !== null && avgXRaw !== undefined && !Number.isNaN(parseFloat(avgXRaw));
      const avgX = hasPosition ? parseFloat(avgXRaw) : 0;
      const stddevX = parseFloat(positions.stddev_x) || 0;

      const possession = totalEvents > 0 ? clamp01(totalPasses / totalEvents) : 0;
      const directness = totalPasses > 0 ? clamp01(avgPassLength / 40) : 0;
      const pressing = clamp01(pressures / 100);
      const width = clamp01(stddevX / 30);
      const progression = hasPosition ? clamp01((90 - avgX) / 60) : 0;
      const transition = clamp01((recoveries + pressures) / 200);

      let archetype: string;
      let description: string;

      if (directness > 0.7 && transition > 0.6) {
        archetype = '反击型';
        description = '反击型球队：低控球率但高效直传，快速转换进攻';
      } else if (possession > 0.6 && progression < 0.4) {
        archetype = '控球型';
        description = '控球型球队：高控球率，耐心传递寻找机会';
      } else if (pressing > 0.7) {
        archetype = '压迫型';
        description = '压迫型球队：前场积极压迫，快速夺回球权';
      } else if (width > 0.7) {
        archetype = '边路型';
        description = '边路型球队：利用场地宽度拉开进攻';
      } else {
        archetype = '均衡型';
        description = '均衡型球队：各项指标均衡，适应性强';
      }

      const teamNameResult = await client.query(
        'SELECT team_name FROM teams WHERE team_id = $1',
        [teamId]
      );
      const teamName = teamNameResult.rows[0]?.team_name || `Team ${teamId}`;

      // 直接返回前端需要的格式，在顶层包含所有指标
      return {
        teamId,
        teamName,
        archetype,
        confidence: 0.8,
        possession: Math.round(possession * 100) / 100,
        directness: Math.round(directness * 100) / 100,
        pressing: Math.round(pressing * 100) / 100,
        width: Math.round(width * 100) / 100,
        progression: Math.round(progression * 100) / 100,
        transition: Math.round(transition * 100) / 100,
        description,
      };
    } finally {
      client.release();
    }
  }

  async compareTeams(teamAId: number, teamBId: number): Promise<{
    teamA: TeamStyleDNA;
    teamB: TeamStyleDNA;
    differences: Record<string, number>;
  }> {
    const teamA = await this.analyzeTeamStyle(teamAId);
    const teamB = await this.analyzeTeamStyle(teamBId);

    const differences: Record<string, number> = {};
    STYLE_AXES.forEach(key => {
      differences[key] = teamA[key] - teamB[key];
    });

    return { teamA, teamB, differences };
  }
}
