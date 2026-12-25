import { Request, Response } from 'express';
import { GisFeatureService, GisQueryError } from '../services/GisFeatureService';

const gisService = new GisFeatureService();

const GEOJSON_TYPE = 'application/geo+json';
const QUERYABLES_TYPE = 'application/schema+json';

function singleValue(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  return undefined;
}

/** OGC API 错误响应（RFC 7807 Problem Details，并保留旧版 error 字段以兼容既有客户端） */
function sendProblem(res: Response, status: number, title: string, detail: string) {
  res.status(status).type('application/problem+json').json({
    type: 'about:blank',
    title,
    status,
    detail,
    error: detail,
  });
}

export function getLandingPage(_req: Request, res: Response) {
  res.json(gisService.getLandingPage());
}

export function getConformance(_req: Request, res: Response) {
  res.json(gisService.getConformance());
}

export async function getCollections(_req: Request, res: Response) {
  try {
    const collections = await gisService.listCollections();
    res.json({
      collections,
      links: [{ href: '/api/v1/collections', rel: 'self', type: 'application/json' }],
    });
  } catch (error) {
    sendProblem(res, 500, 'Internal Server Error', (error as Error).message);
  }
}

export async function getCollection(req: Request, res: Response) {
  try {
    const collection = await gisService.getCollection(req.params.layerId);
    if (!collection) {
      return sendProblem(res, 404, 'Not Found', 'Layer not found');
    }
    res.json(collection);
  } catch (error) {
    sendProblem(res, 500, 'Internal Server Error', (error as Error).message);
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
      return sendProblem(res, 404, 'Not Found', 'Layer not found');
    }
    res.type(GEOJSON_TYPE).json(result);
  } catch (error) {
    if (error instanceof GisQueryError) {
      return sendProblem(res, 400, 'Bad Request', error.message);
    }
    sendProblem(res, 500, 'Internal Server Error', (error as Error).message);
  }
}

export async function getCollectionItem(req: Request, res: Response) {
  try {
    const feature = await gisService.getItem(req.params.layerId, req.params.featureId);
    if (!feature) {
      return sendProblem(
        res,
        404,
        'Not Found',
        `Feature ${req.params.featureId} not found in layer ${req.params.layerId}`
      );
    }
    res.type(GEOJSON_TYPE).json(feature);
  } catch (error) {
    sendProblem(res, 500, 'Internal Server Error', (error as Error).message);
  }
}

export async function getQueryables(req: Request, res: Response) {
  try {
    const queryables = await gisService.getQueryables(req.params.layerId);
    if (!queryables) {
      return sendProblem(res, 404, 'Not Found', 'Layer not found');
    }
    res.type(QUERYABLES_TYPE).json(queryables);
  } catch (error) {
    sendProblem(res, 500, 'Internal Server Error', (error as Error).message);
  }
}
