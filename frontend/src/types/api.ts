export interface Match {
  match_id: number;
  competition_name: string;
  season_name: string;
  match_date: string;
  home_team: { team_id: number; name?: string };
  away_team: { team_id: number; name?: string };
  home_score: number;
  away_score: number;
  has_360_data: boolean;
}

export interface MatchEvent {
  event_id: string;
  event_index: number;
  period: number;
  minute: number;
  second: number;
  event_type: string;
  event_subtype?: string;
  player_id?: number;
  player_name?: string;
  team_id?: number;
  team_type?: 'home' | 'away';
  position?: { x: number; y: number };
  end_position?: { x: number; y: number };
  event_params?: Record<string, unknown>;
}

export interface VoronoiCell {
  team_type: 'home' | 'away';
  player_id: number;
  player_name: string;
  area_sqm: number;
  geometry: number[][][];
}

export interface SpatialMetrics {
  matchId: number;
  /** 控域率口径：voronoi_area = Voronoi 面积统计；unavailable = 无 360 帧 */
  controlSource?: 'voronoi_area' | 'unavailable';
  controlSampleFrames?: number;
  homeTeam: {
    /** Voronoi 面积口径空间控制率（%） */
    controlRatio: number;
    /** 事件计数口径占比（%），仅作对照 */
    eventShare?: number;
    avgPassLength: number;
    xg: number;
  };
  awayTeam: {
    controlRatio: number;
    eventShare?: number;
    avgPassLength: number;
    xg: number;
  };
  timeline: Array<{
    minute: number;
    /** Voronoi 面积口径控域率（0..1） */
    homeControl: number;
    awayControl: number;
    /** 事件计数口径占比（0..1） */
    homeEventShare?: number;
    awayEventShare?: number;
  }>;
}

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
