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
