import { VoronoiCell } from '../../domain/value-objects/VoronoiCell';

export interface ISpatialCalculationService {
  computeVoronoi(points: { x: number; y: number; playerId: number }[]): VoronoiCell[];
  calculatePitchControl(matchId: number, minute: number): Promise<number[][]>;
  generateHeatmap(matchId: number, teamType: 'home' | 'away'): Promise<number[][]>;
}