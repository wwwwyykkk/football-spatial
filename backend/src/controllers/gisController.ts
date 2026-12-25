import { Request, Response } from 'express';
import { GisFeatureService, GisQueryError } from '../services/GisFeatureService';

const gisService = new GisFeatureService();

function singleValue(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  return undefined;
}

export async function getCollections(_req: Request, res: Response) {
  try {
    const collections = await gisService.listCollections();
    res.json({
      collections,
      links: [{ href: '/api/v1/collections', rel: 'self', type: 'application/json' }],
    });
  } catch (error) {
    res.status(500).json({ error: (error as Error).message });
  }
}

export async function getCollection(req: Request, res: Response) {
  try {
    const collection = await gisService.getCollection(req.params.layerId);
    if (!collection) {
      return res.status(404).json({ error: 'Layer not found' });
    }
    res.json(collection);
  } catch (error) {
    res.status(500).json({ error: (error as Error).message });
  }
}

export async function getCollectionItems(req: Request, res: Response) {
  try {
    const result = await gisService.getItems(req.params.layerId, {
      bbox: singleValue(req.query.bbox),
      match_id: singleValue(req.query.match_id),
      event_uuid: singleValue(req.query.event_uuid),
      limit: singleValue(req.query.limit),
      offset: singleValue(req.query.offset),
    });
    if (!result) {
      return res.status(404).json({ error: 'Layer not found' });
    }
    res.json(result);
  } catch (error) {
    if (error instanceof GisQueryError) {
      return res.status(400).json({ error: error.message });
    }
    res.status(500).json({ error: (error as Error).message });
  }
}
