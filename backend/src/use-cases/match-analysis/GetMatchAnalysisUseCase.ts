import { IMatchRepository } from '../../interfaces/repositories/IMatchRepository';
import { IEventRepository } from '../../interfaces/repositories/IEventRepository';
import { Match } from '../../domain/entities/Match';
import { Event } from '../../domain/entities/Event';

export interface MatchAnalysisOutput {
  match: Match;
  events: Event[];
  summary: {
    totalEvents: number;
    shots: number;
    passes: number;
    goals: number;
  };
}

export class GetMatchAnalysisUseCase {
  constructor(
    private readonly matchRepo: IMatchRepository,
    private readonly eventRepo: IEventRepository
  ) {}

  async execute(matchId: number): Promise<MatchAnalysisOutput> {
    const match = await this.matchRepo.getMatchById(matchId);
    if (!match) throw new Error('Match not found');

    const events = await this.eventRepo.getEventsByMatch(matchId);
    
    const shots = events.filter(e => e.eventType === 'Shot').length;
    const passes = events.filter(e => e.eventType === 'Pass').length;
    const goals = events.filter(e => 
      e.eventType === 'Shot' && 
      e.eventParams?.['shot_outcome'] === 'Goal'
    ).length;

    return {
      match,
      events,
      summary: {
        totalEvents: events.length,
        shots,
        passes,
        goals,
      },
    };
  }
}