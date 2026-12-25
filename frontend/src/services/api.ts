import type { Match, SpatialMetrics, TeamStyleDNA } from '../types/api';

// API 基地址由构建环境变量提供；开发态走 Vite 代理，生产部署需配置 VITE_API_BASE_URL
const BASE_URL: string = (import.meta as any).env?.VITE_API_BASE_URL || '/api/v1';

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

export interface GeoJsonFeature<P = Record<string, any>> {
  type: 'Feature';
  id?: string | number;
  geometry: { type: string; coordinates: any };
  properties: P;
}

export interface GeoJsonFeatureCollection<P = Record<string, any>> {
  type: 'FeatureCollection';
  features: Array<GeoJsonFeature<P>>;
  numberReturned?: number;
}

export interface CollectionItemsQuery {
  match_id?: number;
  event_uuid?: string;
  bbox?: string;
  limit?: number;
  offset?: number;
}

// OGC API - Features 风格要素查询：/collections/:layerId/items
export async function fetchCollectionItems<P = Record<string, any>>(
  layerId: string,
  params: CollectionItemsQuery = {}
): Promise<GeoJsonFeatureCollection<P>> {
  const search = new URLSearchParams();
  if (params.match_id !== undefined) search.set('match_id', String(params.match_id));
  if (params.event_uuid !== undefined) search.set('event_uuid', params.event_uuid);
  if (params.bbox !== undefined) search.set('bbox', params.bbox);
  if (params.limit !== undefined) search.set('limit', String(params.limit));
  if (params.offset !== undefined) search.set('offset', String(params.offset));

  const query = search.toString();
  const url = `${BASE_URL}/collections/${layerId}/items${query ? `?${query}` : ''}`;
  const response = await fetch(url);
  return response.json();
}

export interface CollectionTileParams {
  match_id?: number;
  event_uuid?: string;
}

export interface TileCoordInput {
  z: number;
  x: number;
  y: number;
}

// 矢量瓦片（PostGIS ST_AsMVT）：/collections/:layerId/tiles/:z/:x/:y.mvt
export function buildCollectionTileUrl(
  layerId: string,
  coords: TileCoordInput,
  params: CollectionTileParams = {}
): string {
  const search = new URLSearchParams();
  if (params.match_id !== undefined) search.set('match_id', String(params.match_id));
  if (params.event_uuid !== undefined) search.set('event_uuid', params.event_uuid);
  const query = search.toString();
  return `${BASE_URL}/collections/${layerId}/tiles/${coords.z}/${coords.x}/${coords.y}.mvt${query ? `?${query}` : ''}`;
}

export async function fetchCollectionTileJson(layerId: string): Promise<Record<string, any>> {
  const response = await fetch(`${BASE_URL}/collections/${layerId}/tiles`);
  return response.json();
}
