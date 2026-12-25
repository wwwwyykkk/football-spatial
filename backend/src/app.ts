import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import { env } from './config/env';
import { getMatches, getMatchById, getMatchEvents, getMatchAnalysis, getPlayerPositions, getMatchTimeline } from './controllers/matchController';
import { getVoronoi, getPitchControl, getHeatmap, getSpatialMetrics, getPassingNetwork } from './controllers/spatialController';
import { getTeamStyleDNA, compareTeams } from './controllers/teamController';
import {
  getCollections,
  getCollection,
  getCollectionItems,
  getCollectionItem,
  getConformance,
  getLandingPage,
  getQueryables,
} from './controllers/gisController';
import { getTile, getTileJson } from './controllers/tileController';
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

// GIS 要素服务（OGC API - Features：landing / conformance / collections / items / queryables + MVT 瓦片），始终走数据库图层目录
app.get('/api/v1', getLandingPage);
app.get('/api/v1/conformance', getConformance);
app.get('/api/v1/collections', getCollections);
app.get('/api/v1/collections/:layerId/items/:featureId', getCollectionItem);
app.get('/api/v1/collections/:layerId/items', getCollectionItems);
app.get('/api/v1/collections/:layerId/queryables', getQueryables);
app.get('/api/v1/collections/:layerId/tiles', getTileJson);
app.get('/api/v1/collections/:layerId/tiles/:z/:x/:y.mvt', getTile);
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

// 生产部署：同源托管前端构建产物，未命中静态文件的前端路由回退到 index.html
const frontendDist = path.resolve(__dirname, '../../frontend/dist');
if (fs.existsSync(path.join(frontendDist, 'index.html'))) {
  app.use(express.static(frontendDist));
  app.get('*', (req, res, next) => {
    if (req.path === '/api' || req.path.startsWith('/api/')) return next();
    // 带扩展名的静态资源未命中时交给 Express 返回 404，而不是回退成 HTML
    if (path.extname(req.path)) return next();
    res.sendFile(path.join(frontendDist, 'index.html'));
  });
}

export { app };
