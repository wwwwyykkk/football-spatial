import { Request, Response } from 'express';
import { PostgresMatchRepository } from '../repositories/PostgresMatchRepository';
import { PostgresEventRepository } from '../repositories/PostgresEventRepository';
import { GetMatchAnalysisUseCase } from '../use-cases/match-analysis/GetMatchAnalysisUseCase';

const matchRepo = new PostgresMatchRepository();
const eventRepo = new PostgresEventRepository();

export async function getMatches(req: Request, res: Response) {
  try {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 20;
    const matches = await matchRepo.getAllMatches(page, limit);
    
    res.json({
      data: matches.map(m => {
        const metadata = m.metadata as any;
        return {
          match_id: m.matchId,
          competition_name: m.competitionName,
          season_name: m.seasonName,
          match_date: m.matchDate,
          home_team: { 
            team_id: m.homeTeamId, 
            name: metadata?.home_team?.home_team_name || 'Home Team' 
          },
          away_team: { 
            team_id: m.awayTeamId, 
            name: metadata?.away_team?.away_team_name || 'Away Team' 
          },
          home_score: m.homeScore,
          away_score: m.awayScore,
          has_360_data: m.has360Data,
        };
      }),
      pagination: { page, limit, total_items: matches.length },
    });
  } catch (error) {
    res.status(500).json({ error: (error as Error).message });
  }
}

export async function getMatchById(req: Request, res: Response) {
  try {
    const matchId = parseInt(req.params.id);
    const match = await matchRepo.getMatchById(matchId);
    
    if (!match) {
      return res.status(404).json({ error: 'Match not found' });
    }
    
    const metadata = match.metadata as any;
    
    res.json({
      data: {
        match_id: match.matchId,
        competition_name: match.competitionName,
        season_name: match.seasonName,
        match_date: match.matchDate,
        home_team: { 
          team_id: match.homeTeamId,
          name: metadata?.home_team?.home_team_name || 'Home Team'
        },
        away_team: { 
          team_id: match.awayTeamId,
          name: metadata?.away_team?.away_team_name || 'Away Team'
        },
        home_score: match.homeScore,
        away_score: match.awayScore,
        has_360_data: match.has360Data,
      },
    });
  } catch (error) {
    res.status(500).json({ error: (error as Error).message });
  }
}

export async function getMatchEvents(req: Request, res: Response) {
  try {
    const matchId = parseInt(req.params.id);
    const eventType = req.query.type as string | undefined;
    
    const events = eventType
      ? await eventRepo.getEventsByType(matchId, eventType)
      : await eventRepo.getEventsByMatch(matchId);
    
    res.json({
      data: events.map(e => ({
        event_id: e.eventId,
        event_index: e.eventIndex,
        period: e.period,
        minute: e.minute,
        second: e.second,
        event_type: e.eventType,
        event_subtype: e.eventSubtype,
        player_id: e.playerId,
        team_id: e.teamId,
        position: { x: e.startX, y: e.startY },
        end_position: { x: e.endX, y: e.endY },
        event_params: e.eventParams,
      })),
    });
  } catch (error) {
    res.status(500).json({ error: (error as Error).message });
  }
}

export async function getMatchAnalysis(req: Request, res: Response) {
  try {
    const matchId = parseInt(req.params.id);
    const useCase = new GetMatchAnalysisUseCase(matchRepo, eventRepo);
    const result = await useCase.execute(matchId);
    
    res.json({
      data: {
        match: {
          match_id: result.match.matchId,
          home_team: { team_id: result.match.homeTeamId },
          away_team: { team_id: result.match.awayTeamId },
        },
        summary: result.summary,
      },
    });
  } catch (error) {
    res.status(500).json({ error: (error as Error).message });
  }
}

export async function getPlayerPositions(req: Request, res: Response) {
  try {
    const matchId = parseInt(req.params.id);
    const eventUuid = req.query.event_uuid as string | undefined;
    
    const positions = await eventRepo.getPlayerPositions(matchId, eventUuid);
    
    res.json({
      data: positions.map(p => ({
        player_id: p.playerId,
        player_name: p.playerName,
        x: p.x,
        y: p.y,
        team_type: p.teamType,
        is_keeper: p.isKeeper,
        is_starter: p.isStarter,
      })),
    });
  } catch (error) {
    res.status(500).json({ error: (error as Error).message });
  }
}

export async function getMatchTimeline(req: Request, res: Response) {
  try {
    const matchId = parseInt(req.params.id);
    const events = await eventRepo.getEventsByMatch(matchId);
    
    const timeline = events
      .filter(e => e.eventType !== 'Keep')
      .map(e => ({
        event_id: e.eventId,
        event_type: e.eventType,
        event_subtype: e.eventSubtype,
        minute: e.minute,
        second: e.second,
        player_id: e.playerId,
        player_name: e.eventParams?.player_name || 'Unknown',
        team_type: e.eventParams?.team_type || 'home',
        x: e.startX,
        y: e.startY,
        end_x: e.endX,
        end_y: e.endY,
      }))
      .sort((a, b) => a.minute - b.minute || a.second - b.second);
    
    res.json({
      data: timeline,
    });
  } catch (error) {
    res.status(500).json({ error: (error as Error).message });
  }
}