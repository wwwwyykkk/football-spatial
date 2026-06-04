import { IMatchRepository } from '../interfaces/repositories/IMatchRepository';
import { Match } from '../domain/entities/Match';
import { pool } from '../config/database';

export class PostgresMatchRepository implements IMatchRepository {
  async getAllMatches(page: number, limit: number): Promise<Match[]> {
    const offset = (page - 1) * limit;
    const result = await pool.query(
      `SELECT m.*, 
              ht.team_name as home_team_name, 
              at.team_name as away_team_name
       FROM matches m
       LEFT JOIN teams ht ON m.home_team_id = ht.team_id
       LEFT JOIN teams at ON m.away_team_id = at.team_id
       ORDER BY m.match_date DESC 
       LIMIT $1 OFFSET $2`,
      [limit, offset]
    );
    return result.rows.map(this.mapRowToMatch);
  }

  async getMatchById(matchId: number): Promise<Match | null> {
    const result = await pool.query(
      `SELECT m.*, 
              ht.team_name as home_team_name, 
              at.team_name as away_team_name
       FROM matches m
       LEFT JOIN teams ht ON m.home_team_id = ht.team_id
       LEFT JOIN teams at ON m.away_team_id = at.team_id
       WHERE m.match_id = $1`,
      [matchId]
    );
    if (result.rows.length === 0) return null;
    return this.mapRowToMatch(result.rows[0]);
  }

  async getMatchesByCompetition(competitionId: number, seasonId: number): Promise<Match[]> {
    const result = await pool.query(
      `SELECT m.*, 
              ht.team_name as home_team_name, 
              at.team_name as away_team_name
       FROM matches m
       LEFT JOIN teams ht ON m.home_team_id = ht.team_id
       LEFT JOIN teams at ON m.away_team_id = at.team_id
       WHERE m.competition_id = $1 AND m.season_id = $2`,
      [competitionId, seasonId]
    );
    return result.rows.map(this.mapRowToMatch);
  }

  async createMatch(match: Match): Promise<void> {
    await pool.query(
      `INSERT INTO matches (
        match_id, competition_id, competition_name, season_id, season_name,
        match_date, kick_off, home_team_id, away_team_id, home_score, away_score,
        stadium_name, referee_name, pitch_length, pitch_width, has_360_data, metadata
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)`,
      [
        match.matchId,
        match.competitionId,
        match.competitionName,
        match.seasonId,
        match.seasonName,
        match.matchDate,
        match.kickOff,
        match.homeTeamId,
        match.awayTeamId,
        match.homeScore,
        match.awayScore,
        match.stadiumName,
        match.refereeName,
        match.pitchLength,
        match.pitchWidth,
        match.has360Data,
        match.metadata,
      ]
    );
  }

  async updateMatch(match: Match): Promise<void> {
    await pool.query(
      `UPDATE matches SET
        competition_id = $1, competition_name = $2, season_id = $3, season_name = $4,
        match_date = $5, kick_off = $6, home_team_id = $7, away_team_id = $8,
        home_score = $9, away_score = $10, stadium_name = $11, referee_name = $12,
        pitch_length = $13, pitch_width = $14, has_360_data = $15, metadata = $16
      WHERE match_id = $17`,
      [
        match.competitionId,
        match.competitionName,
        match.seasonId,
        match.seasonName,
        match.matchDate,
        match.kickOff,
        match.homeTeamId,
        match.awayTeamId,
        match.homeScore,
        match.awayScore,
        match.stadiumName,
        match.refereeName,
        match.pitchLength,
        match.pitchWidth,
        match.has360Data,
        match.metadata,
        match.matchId,
      ]
    );
  }

  async deleteMatch(matchId: number): Promise<void> {
    await pool.query('DELETE FROM matches WHERE match_id = $1', [matchId]);
  }

  private mapRowToMatch(row: any): Match {
    return new Match(
      row.match_id,
      row.competition_id,
      row.competition_name,
      row.season_id,
      row.season_name,
      row.match_date,
      row.kick_off,
      row.home_team_id,
      row.away_team_id,
      row.home_score,
      row.away_score,
      row.stadium_name,
      row.referee_name,
      row.pitch_length,
      row.pitch_width,
      row.has_360_data,
      row.metadata
    );
  }
}