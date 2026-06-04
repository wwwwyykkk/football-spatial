import { PlayerPosition } from '../../domain/value-objects/TrackingFrame';
import { VoronoiCell } from '../../domain/value-objects/VoronoiCell';

export interface ISpatialRepository {
  getPlayerPositions(matchId: number, eventUuid: string): Promise<PlayerPosition[]>;
  getVoronoiForEvent(matchId: number, eventUuid: string): Promise<VoronoiCell[]>;
  savePlayerPositions(positions: PlayerPosition[], matchId: number, eventUuid: string): Promise<void>;
  saveVoronoiResult(matchId: number, eventUuid: string, cells: VoronoiCell[]): Promise<void>;
  calculateVoronoi(matchId: number, eventUuid: string): Promise<VoronoiCell[]>;
  getControlMetrics(matchId: number, eventUuid: string): Promise<{
    homeControlRatio: number;
    awayControlRatio: number;
  }>;
}