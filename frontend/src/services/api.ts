import type { Match, SpatialMetrics, TeamStyleDNA } from '../types/api';

const isDev = !!(import.meta as any).env?.DEV;
const BASE_URL = isDev ? '/api/v1' : 'https://football-spatial-api.loca.lt/api/v1';

export async function fetchMatches(page: number = 1, limit: number = 20): Promise<{ data: Match[]; pagination: { page: number; limit: number; total_items: number } }> {
  const response = await fetch(`${BASE_URL}/matches?page=${page}&limit=${limit}`);
  return response.json();
}

export async function fetchMatchById(matchId: number): Promise<{ data: Match }> {
  const response = await fetch(`${BASE_URL}/matches/${matchId}`);
  return response.json();
}

export async function fetchMatchEvents(matchId: number, eventType?: string): Promise<{ data: any[] }> {
  const url = eventType 
    ? `${BASE_URL}/matches/${matchId}/events?type=${eventType}`
    : `${BASE_URL}/matches/${matchId}/events`;
  const response = await fetch(url);
  return response.json();
}

export async function fetchVoronoi(matchId: number, eventUuid: string): Promise<{ 
  data: { 
    features: Array<{ 
      properties: { team_type: string; player_id: number; player_name: string; area_sqm: number }; 
      geometry: { type: string; coordinates: number[][][] } 
    }>; 
    summary: { homeControlRatio: number; awayControlRatio: number } 
  } 
}> {
  const response = await fetch(`${BASE_URL}/matches/${matchId}/voronoi?event_uuid=${eventUuid}`);
  return response.json();
}

export async function fetchSpatialMetrics(matchId: number): Promise<{ data: SpatialMetrics }> {
  const response = await fetch(`${BASE_URL}/matches/${matchId}/spatial-metrics`);
  return response.json();
}

export async function fetchHeatmap(matchId: number, team: 'home' | 'away'): Promise<{ data: { match_id: number; team_type: string; heatmap: number[][] } }> {
  const response = await fetch(`${BASE_URL}/matches/${matchId}/heatmap?team=${team}`);
  return response.json();
}

export async function fetchPassingNetwork(matchId: number): Promise<{ 
  data: {
    matchId: number;
    nodes: Array<{
      playerId: number;
      playerName: string;
      teamType: 'home' | 'away';
      avgX: number;
      avgY: number;
      passCount: number;
      receiveCount: number;
      totalPasses: number;
    }>;
    links: Array<{
      fromPlayerId: number;
      fromPlayerName: string;
      toPlayerId: number;
      toPlayerName: string;
      fromTeamType: 'home' | 'away';
      toTeamType: 'home' | 'away';
      passCount: number;
      avgX: number;
      avgY: number;
      avgEndX: number;
      avgEndY: number;
      avgDistance: number;
      successRate: number;
    }>;
    teamStats: {
      home: { totalPasses: number; successRate: number; avgDistance: number };
      away: { totalPasses: number; successRate: number; avgDistance: number };
    };
  }
}> {
  const response = await fetch(`${BASE_URL}/matches/${matchId}/passing-network`);
  return response.json();
}

export async function fetchTeamStyleDNA(teamId: number): Promise<{ data: TeamStyleDNA }> {
  const response = await fetch(`${BASE_URL}/teams/${teamId}/style-dna`);
  return response.json();
}

export async function fetchTeamComparison(teamAId: number, teamBId: number): Promise<{ data: { teamA: TeamStyleDNA; teamB: TeamStyleDNA; differences: Record<string, number> } }> {
  const response = await fetch(`${BASE_URL}/teams/compare?team_a=${teamAId}&team_b=${teamBId}`);
  return response.json();
}

export async function checkHealth(): Promise<{ status: string; timestamp: string }> {
  const response = await fetch(`${BASE_URL}/health`);
  return response.json();
}

export interface PlayerPosition {
  player_id: number;
  player_name: string;
  x: number;
  y: number;
  team_type: 'home' | 'away';
  is_keeper: boolean;
  is_starter: boolean;
}

export async function fetchPlayerPositions(matchId: number, eventUuid?: string): Promise<{ 
  data: PlayerPosition[] 
}> {
  const url = eventUuid 
    ? `${BASE_URL}/matches/${matchId}/player-positions?event_uuid=${eventUuid}`
    : `${BASE_URL}/matches/${matchId}/player-positions`;
  const response = await fetch(url);
  return response.json();
}

export interface MatchEvent {
  event_id: string;
  event_type: string;
  event_subtype: string | null;
  minute: number;
  second: number;
  player_id: number | null;
  player_name: string;
  team_type: 'home' | 'away';
}

export async function fetchMatchTimeline(matchId: number): Promise<{ 
  data: MatchEvent[] 
}> {
  const response = await fetch(`${BASE_URL}/matches/${matchId}/timeline`);
  return response.json();
}
