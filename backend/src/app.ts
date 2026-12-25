import express from 'express';
import cors from 'cors';
import { env } from './config/env';
import { getMatches, getMatchById, getMatchEvents, getMatchAnalysis, getPlayerPositions, getMatchTimeline } from './controllers/matchController';
import { getVoronoi, getPitchControl, getHeatmap, getSpatialMetrics, getPassingNetwork } from './controllers/spatialController';
import { getTeamStyleDNA, compareTeams } from './controllers/teamController';
import { getCollections, getCollection, getCollectionItems } from './controllers/gisController';
import { MOCK_DATA } from './mockData';

const USE_MOCK = env.USE_MOCK;

const app = express();

app.use(cors({ 
  origin: env.CORS_ORIGIN === '*' ? true : env.CORS_ORIGIN,
  credentials: true
}));
app.use(express.json());

app.get('/api/v1/health', (req, res) => {
  res.status(200).json({ status: 'ok', timestamp: new Date().toISOString(), mockMode: USE_MOCK });
});

// GIS 要素服务（OGC API - Features 风格），始终走数据库图层目录
app.get('/api/v1/collections', getCollections);
app.get('/api/v1/collections/:layerId/items', getCollectionItems);
app.get('/api/v1/collections/:layerId', getCollection);

if (USE_MOCK) {
  app.get('/api/v1/matches', (req, res) => {
    res.json(MOCK_DATA.matches);
  });

  app.get('/api/v1/matches/:id', (req, res) => {
    const match = MOCK_DATA.matches.data.find(m => m.match_id === parseInt(req.params.id));
    if (match) {
      res.json({ data: match });
    } else {
      res.status(404).json({ error: 'Match not found' });
    }
  });

  app.get('/api/v1/matches/:id/timeline', (req, res) => {
    res.json(MOCK_DATA.timeline);
  });

  app.get('/api/v1/matches/:id/player-positions', (req, res) => {
    res.json(MOCK_DATA.getPlayerPositions());
  });

  app.get('/api/v1/matches/:id/voronoi', (req, res) => {
    const positions = MOCK_DATA.getPlayerPositions().data;
    res.json(MOCK_DATA.getVoronoiData(positions));
  });

  app.get('/api/v1/matches/:id/spatial-metrics', (req, res) => {
    res.json(MOCK_DATA.getSpatialMetrics());
  });

  app.get('/api/v1/matches/:id/passing-network', (req, res) => {
    res.json(MOCK_DATA.getPassNetwork());
  });

  app.get('/api/v1/teams/:id/style-dna', (req, res) => {
    res.json(MOCK_DATA.getTeamStyleDNA());
  });

  app.get('/api/v1/teams/compare', (req, res) => {
    res.json({
      data: {
        teamA: MOCK_DATA.getTeamStyleDNA().data,
        teamB: MOCK_DATA.getTeamStyleDNA().data,
        differences: {},
      },
    });
  });

  app.get('/api/v1/matches/:id/pitch-control', (req, res) => {
    res.status(501).json({
      error: 'pitch-control model not implemented yet',
      detail: '规划以 Spearman Pitch Control 模型在 PostGIS 网格/栅格面上计算，当前接口不返回伪控制网格',
      meta: {
        match_id: parseInt(req.params.id),
        minute: parseInt(req.query.minute as string) || 45,
      },
    });
  });
} else {
  app.get('/api/v1/matches', getMatches);
  app.get('/api/v1/matches/:id', getMatchById);
  app.get('/api/v1/matches/:id/timeline', getMatchTimeline);
  app.get('/api/v1/matches/:id/player-positions', getPlayerPositions);

  app.get('/api/v1/matches/:id/voronoi', getVoronoi);
  app.get('/api/v1/matches/:id/pitch-control', getPitchControl);
  app.get('/api/v1/matches/:id/spatial-metrics', getSpatialMetrics);
  app.get('/api/v1/matches/:id/passing-network', getPassingNetwork);

  app.get('/api/v1/teams/:id/style-dna', getTeamStyleDNA);
  app.get('/api/v1/teams/compare', compareTeams);
}

app.get('/api/v1/matches/:id/events', getMatchEvents);
app.get('/api/v1/matches/:id/analysis', getMatchAnalysis);
app.get('/api/v1/matches/:id/heatmap', getHeatmap);

export { app };
