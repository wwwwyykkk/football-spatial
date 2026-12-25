export interface ISpatialCalculationService {
  generateHeatmap(matchId: number, teamType: 'home' | 'away'): Promise<number[][]>;
}
