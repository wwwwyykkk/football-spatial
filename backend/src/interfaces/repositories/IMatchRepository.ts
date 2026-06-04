import { Match } from '../../domain/entities/Match';

export interface IMatchRepository {
  getAllMatches(page: number, limit: number): Promise<Match[]>;
  getMatchById(matchId: number): Promise<Match | null>;
  getMatchesByCompetition(competitionId: number, seasonId: number): Promise<Match[]>;
  createMatch(match: Match): Promise<void>;
  updateMatch(match: Match): Promise<void>;
  deleteMatch(matchId: number): Promise<void>;
}