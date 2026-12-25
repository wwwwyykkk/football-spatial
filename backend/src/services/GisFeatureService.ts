import {
  FeatureConditions,
  GisRepository,
  LayerCatalogRecord,
  LayerColumn,
  LayerStats,
} from '../repositories/GisRepository';

export class GisQueryError extends Error {}

export interface FeatureQueryInput {
  bbox?: string;
  match_id?: string;
  event_uuid?: string;
  limit?: string;
  offset?: string;
}

export interface OgcLink {
  href: string;
  rel: string;
  type?: string;
  title?: string;
}

export interface LandingPage {
  title: string;
  description: string;
  links: OgcLink[];
}

export interface ConformanceDeclaration {
  conformsTo: string[];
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
  links: OgcLink[];
}

export interface FeatureCollectionResult {
  type: 'FeatureCollection';
  features: Array<Record<string, unknown>>;
  numberMatched: number;
  numberReturned: number;
  timeStamp: string;
  links: OgcLink[];
}

export interface QueryablesResult {
  $schema: string;
  $id: string;
  type: 'object';
  title: string;
  properties: Record<string, { title: string; type: string }>;
  additionalProperties: false;
}

const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 1000;

const CONFORMANCE_CLASSES = [
  'http://www.opengis.net/spec/ogcapi-features-1/1.0/conf/core',
  'http://www.opengis.net/spec/ogcapi-features-1/1.0/conf/geojson',
  'http://www.opengis.net/spec/ogcapi-features-3/1.0/conf/queryables',
];

const JSON_SCHEMA_DIALECT = 'https://json-schema.org/draft/2020-12/schema';

function jsonSchemaType(column: LayerColumn): string {
  switch (column.dataType) {
    case 'integer':
    case 'bigint':
    case 'smallint':
      return 'integer';
    case 'numeric':
    case 'real':
    case 'double precision':
      return 'number';
    case 'boolean':
      return 'boolean';
    case 'json':
    case 'jsonb':
      return 'object';
    case 'ARRAY':
      return 'array';
    default:
      return 'string';
  }
}

function isGeometryColumn(column: LayerColumn): boolean {
  return column.udtName === 'geometry' || column.dataType === 'USER-DEFINED';
}

export class GisFeatureService {
  constructor(private readonly repo: GisRepository = new GisRepository()) {}

  getLandingPage(): LandingPage {
    return {
      title: 'FootballGIS — OGC API - Features',
      description:
        '足球空间分析系统 GIS 要素服务：图层目录、要素查询、单个要素、Queryables 与基于 PostGIS ST_AsMVT 的矢量瓦片。',
      links: [
        { href: '/api/v1', rel: 'self', type: 'application/json', title: 'This document' },
        { href: '/api/v1/conformance', rel: 'conformance', type: 'application/json', title: 'Conformance declaration' },
        { href: '/api/v1/collections', rel: 'data', type: 'application/json', title: 'Feature collections' },
      ],
    };
  }

  getConformance(): ConformanceDeclaration {
    return { conformsTo: [...CONFORMANCE_CLASSES] };
  }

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

    const conditions: FeatureConditions = { bbox, matchId, eventUuid };
    const features = await this.repo.findFeatures(layer, { ...conditions, limit, offset });
    const numberMatched = await this.repo.countFeatures(layer, conditions);

    return {
      type: 'FeatureCollection',
      features,
      numberMatched,
      numberReturned: features.length,
      timeStamp: new Date().toISOString(),
      links: this.buildItemsLinks(layerId, query, limit, offset, features.length, numberMatched),
    };
  }

  async getItem(layerId: string, featureId: string): Promise<Record<string, unknown> | null> {
    const layer = await this.repo.findLayer(layerId);
    if (!layer) return null;
    return this.repo.findFeatureById(layer, featureId);
  }

  async getQueryables(layerId: string): Promise<QueryablesResult | null> {
    const layer = await this.repo.findLayer(layerId);
    if (!layer) return null;
    const columns = await this.repo.listColumns(layer);
    const properties: Record<string, { title: string; type: string }> = {};
    for (const column of columns) {
      if (isGeometryColumn(column)) continue;
      properties[column.name] = { title: column.name, type: jsonSchemaType(column) };
    }
    return {
      $schema: JSON_SCHEMA_DIALECT,
      $id: `/api/v1/collections/${layerId}/queryables`,
      type: 'object',
      title: layer.displayName,
      properties,
      additionalProperties: false,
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
      links: [
        {
          href: `/api/v1/collections/${layer.layerId}`,
          rel: 'self',
          type: 'application/json',
          title: 'Collection metadata',
        },
        {
          href: `/api/v1/collections/${layer.layerId}/items`,
          rel: 'items',
          type: 'application/geo+json',
          title: 'Features',
        },
        {
          href: `/api/v1/collections/${layer.layerId}/queryables`,
          rel: 'queryables',
          type: 'application/schema+json',
          title: 'Queryables',
        },
      ],
    };
  }

  private buildItemsLinks(
    layerId: string,
    query: FeatureQueryInput,
    limit: number,
    offset: number,
    returned: number,
    matched: number
  ): OgcLink[] {
    const hrefForOffset = (targetOffset: number): string => {
      const params = new URLSearchParams();
      if (query.bbox) params.set('bbox', query.bbox);
      if (query.match_id) params.set('match_id', query.match_id);
      if (query.event_uuid) params.set('event_uuid', query.event_uuid);
      params.set('limit', String(limit));
      params.set('offset', String(targetOffset));
      return `/api/v1/collections/${layerId}/items?${params.toString()}`;
    };

    const links: OgcLink[] = [
      { href: hrefForOffset(offset), rel: 'self', type: 'application/geo+json', title: 'This document' },
      {
        href: `/api/v1/collections/${layerId}`,
        rel: 'collection',
        type: 'application/json',
        title: 'Collection metadata',
      },
    ];

    if (offset + returned < matched) {
      links.push({
        href: hrefForOffset(offset + limit),
        rel: 'next',
        type: 'application/geo+json',
        title: 'Next page of features',
      });
    }
    if (offset > 0) {
      links.push({
        href: hrefForOffset(Math.max(0, offset - limit)),
        rel: 'prev',
        type: 'application/geo+json',
        title: 'Previous page of features',
      });
    }
    return links;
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
