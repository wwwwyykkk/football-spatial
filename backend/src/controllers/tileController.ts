import { Request, Response } from 'express';
import { TileQueryError, TileService } from '../services/TileService';

const tileService = new TileService();

function singleValue(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  return undefined;
}

export async function getTileJson(req: Request, res: Response) {
  try {
    const tileJson = await tileService.getTileJson(req.params.layerId);
    if (!tileJson) {
      return res.status(404).json({ error: 'Layer not found' });
    }
    res.json(tileJson);
  } catch (error) {
    res.status(500).json({ error: (error as Error).message });
  }
}

export async function getTile(req: Request, res: Response) {
  try {
    const result = await tileService.getTile(
      req.params.layerId,
      req.params.z,
      req.params.x,
      req.params.y,
      {
        match_id: singleValue(req.query.match_id),
        event_uuid: singleValue(req.query.event_uuid),
      }
    );
    if (!result) {
      return res.status(404).json({ error: 'Layer not found' });
    }
    res.setHeader('Content-Type', 'application/vnd.mapbox-vector-tile');
    res.setHeader('Cache-Control', 'public, max-age=30');
    res.status(200).send(result.buffer);
  } catch (error) {
    if (error instanceof TileQueryError) {
      return res.status(400).json({ error: error.message });
    }
    res.status(500).json({ error: (error as Error).message });
  }
}
