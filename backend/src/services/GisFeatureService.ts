import { GisRepository, LayerCatalogRecord, LayerStats } from '../repositories/GisRepository';

export class GisQueryError extends Error {}

export interface FeatureQueryInput {
  bbox?: string;
  match_id?: string;
  event_uuid?: string;
  limit?: string;
  offset?: string;
}

export interface CollectionInfo {
  id: string;
  title: string;
  description: string;
  itemType: 'feature';
  geometryType: string;
  crs: { srid: number; name: string; unit: string };
  extent: { spatial: [number, number, number, number] | null };
  featureCount: number;
  isDerived: boolean;
  storage: {
    table: string;
    geometryColumn: string;
    idField: string;
    matchField: string | null;
    frameField: string | null;
    timeField: string | null;
  };
}

export interface FeatureCollectionResult {
  type: 'FeatureCollection';
  features: Array<Record<string, unknown>>;
  numberReturned: number;
}

const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 1000;

export class GisFeatureService {
  constructor(private readonly repo: GisRepository = new GisRepository()) {}

  async listCollections(): Promise<CollectionInfo[]> {
    const layers = await this.repo.listLayers();
    const collections: CollectionInfo[] = [];
    for (const layer of layers) {
      const stats = await this.repo.getLayerStats(layer);
      collections.push(this.toCollectionInfo(layer, stats));
    }
    return collections;
  }

  async getCollection(layerId: string): Promise<CollectionInfo | null> {
    const layer = await this.repo.findLayer(layerId);
    if (!layer) return null;
    const stats = await this.repo.getLayerStats(layer);
    return this.toCollectionInfo(layer, stats);
  }

  async getItems(layerId: string, query: FeatureQueryInput): Promise<FeatureCollectionResult | null> {
    const layer = await this.repo.findLayer(layerId);
    if (!layer) return null;

    const limit = this.parseLimit(query.limit);
    const offset = this.parseOffset(query.offset);
    const bbox = this.parseBbox(query.bbox);
    const matchId = this.parseOptionalInt(query.match_id, 'match_id');
    const eventUuid = query.event_uuid;

    if (matchId !== undefined && !layer.matchField) {
      throw new GisQueryError(`Layer ${layerId} does not support match_id filter`);
    }
    if (eventUuid !== undefined && !layer.frameField) {
      throw new GisQueryError(`Layer ${layerId} does not support event_uuid filter`);
    }

    const features = await this.repo.findFeatures(layer, {
      bbox,
      matchId,
      eventUuid,
      limit,
      offset,
    });

    return {
      type: 'FeatureCollection',
      features,
      numberReturned: features.length,
    };
  }

  private toCollectionInfo(layer: LayerCatalogRecord, stats: LayerStats): CollectionInfo {
    return {
      id: layer.layerId,
      title: layer.displayName,
      description: layer.description || '',
      itemType: 'feature',
      geometryType: layer.geometryType,
      crs: { srid: layer.srid, name: 'pitch-local-metric', unit: 'm' },
      extent: { spatial: stats.extent },
      featureCount: stats.featureCount,
      isDerived: layer.isDerived,
      storage: {
        table: layer.sourceTable,
        geometryColumn: layer.geometryColumn,
        idField: layer.idField,
        matchField: layer.matchField,
        frameField: layer.frameField,
        timeField: layer.timeField,
      },
    };
  }

  private parseLimit(raw?: string): number {
    if (raw === undefined || raw === '') return DEFAULT_LIMIT;
    const value = Number(raw);
    if (!Number.isInteger(value) || value < 1 || value > MAX_LIMIT) {
      throw new GisQueryError(`limit must be an integer between 1 and ${MAX_LIMIT}`);
    }
    return value;
  }

  private parseOffset(raw?: string): number {
    if (raw === undefined || raw === '') return 0;
    const value = Number(raw);
    if (!Number.isInteger(value) || value < 0) {
      throw new GisQueryError('offset must be a non-negative integer');
    }
    return value;
  }

  private parseOptionalInt(raw: string | undefined, name: string): number | undefined {
    if (raw === undefined || raw === '') return undefined;
    const value = Number(raw);
    if (!Number.isInteger(value)) {
      throw new GisQueryError(`${name} must be an integer`);
    }
    return value;
  }

  private parseBbox(raw?: string): [number, number, number, number] | undefined {
    if (raw === undefined || raw === '') return undefined;
    const parts = raw.split(',').map((part) => Number(part.trim()));
    if (parts.length !== 4 || parts.some((value) => !Number.isFinite(value))) {
      throw new GisQueryError('bbox must be minx,miny,maxx,maxy');
    }
    const [minX, minY, maxX, maxY] = parts;
    if (minX > maxX || minY > maxY) {
      throw new GisQueryError('bbox min values must be <= max values');
    }
    return [minX, minY, maxX, maxY];
  }
}
