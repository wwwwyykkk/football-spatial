import { ISpatialRepository } from '../../interfaces/repositories/ISpatialRepository';
import { VoronoiCell } from '../../domain/value-objects/VoronoiCell';

export interface VoronoiInput {
  matchId: number;
  eventUuid: string;
}

export interface VoronoiOutput {
  eventUuid: string;
  cells: VoronoiCell[];
  summary: {
    homeControlRatio: number;
    awayControlRatio: number;
  };
}

export class CalculateVoronoiUseCase {
  constructor(private readonly spatialRepo: ISpatialRepository) {}

  async execute(input: VoronoiInput): Promise<VoronoiOutput> {
    const cells = await this.spatialRepo.calculateVoronoi(input.matchId, input.eventUuid);
    const metrics = await this.spatialRepo.getControlMetrics(input.matchId, input.eventUuid);

    return {
      eventUuid: input.eventUuid,
      cells,
      summary: metrics,
    };
  }
}