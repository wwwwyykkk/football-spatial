import { Request, Response } from 'express';
import { TeamStyleService } from '../services/TeamStyleService';

const teamStyleService = new TeamStyleService();

export async function getTeamStyleDNA(req: Request, res: Response) {
  try {
    const teamId = parseInt(req.params.id);
    const matchId = req.query.match_id ? parseInt(req.query.match_id as string) : undefined;
    
    const style = await teamStyleService.analyzeTeamStyle(teamId, matchId);
    
    res.json({
      data: style,
    });
  } catch (error) {
    res.status(500).json({ error: (error as Error).message });
  }
}

export async function compareTeams(req: Request, res: Response) {
  try {
    const teamAId = parseInt(req.query.team_a as string);
    const teamBId = parseInt(req.query.team_b as string);
    
    if (!teamAId || !teamBId) {
      return res.status(400).json({ error: 'team_a and team_b are required' });
    }
    
    const comparison = await teamStyleService.compareTeams(teamAId, teamBId);
    
    res.json({
      data: comparison,
    });
  } catch (error) {
    res.status(500).json({ error: (error as Error).message });
  }
}