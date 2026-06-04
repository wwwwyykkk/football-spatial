import { pool } from '../config/database';

export interface TeamStyleDNA {
  teamId: number;
  teamName: string;
  archetype: string;
  confidence: number;
  axes: {
    possession: number;
    directness: number;
    pressing: number;
    width: number;
    progression: number;
    transition: number;
  };
  description: string;
}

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

      const totalEvents = parseInt(events.total_events) || 1;
      const totalPasses = Math.max(parseInt(passes.total_passes) || 1, 1);
      const avgPassLength = parseFloat(passes.avg_pass_length) || 20;
      const avgX = parseFloat(positions.avg_x) || 60;
      const stddevX = parseFloat(positions.stddev_x) || 20;

      const possession = Math.min(1, totalPasses / totalEvents);
      const directness = Math.min(1, avgPassLength / 40);
      const pressing = Math.min(1, Math.max(parseInt(events.pressures) || 0, 10) / 100);
      const width = Math.min(1, stddevX / 30);
      const progression = Math.min(1, Math.max(0, (90 - avgX)) / 60);
      const transition = Math.min(1, Math.max((parseInt(events.recoveries) || 0) + (parseInt(events.pressures) || 0), 20) / 200);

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
    Object.keys(teamA.axes).forEach(key => {
      differences[key] = (teamA.axes as any)[key] - (teamB.axes as any)[key];
    });

    return { teamA, teamB, differences };
  }
}
