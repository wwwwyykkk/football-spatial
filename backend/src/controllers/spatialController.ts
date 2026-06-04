import { Request, Response } from 'express';
import { PostgresSpatialRepository } from '../repositories/PostgresSpatialRepository';
import { SpatialCalculationService } from '../services/SpatialCalculationService';
import { CalculateVoronoiUseCase } from '../use-cases/spatial-analysis/CalculateVoronoiUseCase';
import { GetSpatialMetricsUseCase } from '../use-cases/spatial-analysis/GetSpatialMetricsUseCase';
import { PassNetworkService } from '../services/PassNetworkService';

const spatialRepo = new PostgresSpatialRepository();
const spatialService = new SpatialCalculationService();

export async function getVoronoi(req: Request, res: Response) {
  try {
    const matchId = parseInt(req.params.id);
    const eventUuid = req.query.event_uuid as string;
    
    if (!eventUuid) {
      return res.status(400).json({ error: 'event_uuid is required' });
    }
    
    const useCase = new CalculateVoronoiUseCase(spatialRepo);
    const result = await useCase.execute({ matchId, eventUuid });
    
    res.json({
      data: {
        event_uuid: result.eventUuid,
        type: 'FeatureCollection',
        features: result.cells.map(cell => ({
          type: 'Feature',
          properties: {
            team_type: cell.teamType,
            player_id: cell.playerId,
            player_name: cell.playerName,
            area_sqm: cell.area,
          },
          geometry: {
            type: 'Polygon',
            coordinates: cell.geometry,
          },
        })),
        summary: result.summary,
      },
    });
  } catch (error) {
    res.status(500).json({ error: (error as Error).message });
  }
}

export async function getPitchControl(req: Request, res: Response) {
  try {
    const matchId = parseInt(req.params.id);
    const minute = parseInt(req.query.minute as string) || 45;
    
    const controlGrid = await spatialService.calculatePitchControl(matchId, minute);
    
    res.json({
      data: {
        match_id: matchId,
        minute,
        control_grid: controlGrid,
      },
    });
  } catch (error) {
    res.status(500).json({ error: (error as Error).message });
  }
}

export async function getHeatmap(req: Request, res: Response) {
  try {
    const matchId = parseInt(req.params.id);
    const teamType = (req.query.team as string) || 'home';
    
    if (!['home', 'away'].includes(teamType)) {
      return res.status(400).json({ error: 'team must be home or away' });
    }
    
    const heatmap = await spatialService.generateHeatmap(matchId, teamType as 'home' | 'away');
    
    res.json({
      data: {
        match_id: matchId,
        team_type: teamType,
        heatmap,
      },
    });
  } catch (error) {
    res.status(500).json({ error: (error as Error).message });
  }
}

export async function getSpatialMetrics(req: Request, res: Response) {
  try {
    const matchId = parseInt(req.params.id);
    const useCase = new GetSpatialMetricsUseCase(spatialRepo);
    const result = await useCase.execute(matchId);
    
    res.json({
      data: result,
    });
  } catch (error) {
    res.status(500).json({ error: (error as Error).message });
  }
}

export async function getPassingNetwork(req: Request, res: Response) {
  try {
    const matchId = parseInt(req.params.id);
    const passNetworkService = new PassNetworkService();
    const result = await passNetworkService.analyzePassNetwork(matchId);
    
    res.json({
      data: result
    });
  } catch (error) {
    console.error('Error in getPassingNetwork:', error);
    res.status(500).json({ error: (error as Error).message });
  }
}