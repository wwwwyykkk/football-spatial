import { pool } from '../config/database';
import { assertSafeIdentifier, GisRepository, LayerCatalogRecord } from '../repositories/GisRepository';
import {
  PITCH_HEIGHT,
  PITCH_WIDTH,
  TILE_BUFFER,
  TILE_EXTENT,
  TILE_MAX_ZOOM,
  TileQueryError,
  resolveTileCoord,
} from './tileGrid';

export { TileQueryError } from './tileGrid';

export interface TileQueryInput {
  match_id?: string;
  event_uuid?: string;
}

/**
 * 各图层在 MVT 中暴露的属性（白名单）：既控制瓦片体积，也避免把 event_params 等大 JSON 塞进瓦片。
 */
const LAYER_TILE_ATTRIBUTES: Record<string, string[]> = {
  pitch: ['pitch_id', 'name'],
  events: ['event_id', 'match_id', 'event_type', 'event_subtype', 'minute', 'second', 'player_id', 'team_id'],
  player_positions: ['id', 'match_id', 'event_uuid', 'frame_idx', 'player_id', 'team_type', 'is_actor', 'is_keeper'],
  voronoi_cells: ['id', 'match_id', 'event_uuid', 'player_id', 'team_type', 'area_sqm'],
  pass_network_nodes: [
    'id',
    'match_id',
    'player_id',
    'player_name',
    'team_type',
    'pass_count',
    'receive_count',
    'total_passes',
    'is_starter',
  ],
  pass_network_edges: [
    'id',
    'match_id',
    'from_player_id',
    'from_player_name',
    'to_player_id',
    'to_player_name',
    'from_team_type',
    'to_team_type',
    'pass_count',
    'success_rate',
    'avg_distance',
  ],
};

function parseOptionalInt(raw: string | undefined, name: string): number | undefined {
  if (raw === undefined || raw === '') return undefined;
  const value = Number(raw);
  if (!Number.isInteger(value)) {
    throw new TileQueryError(`${name} must be an integer`);
  }
  return value;
}

function tileJsonType(dataType: string): string {
  if (dataType === 'boolean') return 'Boolean';
  if (['smallint', 'integer', 'bigint', 'decimal', 'numeric', 'real', 'double precision'].includes(dataType)) {
    return 'Number';
  }
  return 'String';
}

export interface TileResult {
  layer: string;
  buffer: Buffer;
}

export class TileService {
  constructor(private readonly repo: GisRepository = new GisRepository()) {}

  async getTileJson(layerId: string): Promise<Record<string, unknown> | null> {
    const layer = await this.repo.findLayer(layerId);
    if (!layer) return null;

    const attributes = this.resolveAttributes(layer);
    const fields = await this.getFieldTypes(layer.sourceTable, attributes);
    const template = `/api/v1/collections/${encodeURIComponent(layer.layerId)}/tiles/{z}/{x}/{y}.mvt`;

    return {
      tilejson: '3.0.0',
      name: layer.layerId,
      description: layer.description || layer.displayName,
      scheme: 'xyz',
      tiles: [template],
      minzoom: 0,
      maxzoom: TILE_MAX_ZOOM,
      bounds: [0, 0, PITCH_WIDTH, PITCH_HEIGHT],
      center: [PITCH_WIDTH / 2, PITCH_HEIGHT / 2, 1],
      vector_layers: [
        {
          id: layer.layerId,
          description: layer.description || layer.displayName,
          minzoom: 0,
          maxzoom: TILE_MAX_ZOOM,
          fields,
        },
      ],
    };
  }

  async getTile(
    layerId: string,
    rawZ: unknown,
    rawX: unknown,
    rawY: unknown,
    query: TileQueryInput = {}
  ): Promise<TileResult | null> {
    const layer = await this.repo.findLayer(layerId);
    if (!layer) return null;

    const coord = resolveTileCoord(rawZ, rawX, rawY);
    const matchId = parseOptionalInt(query.match_id, 'match_id');
    if (matchId !== undefined && !layer.matchField) {
      throw new TileQueryError(`Layer ${layerId} does not support match_id filter`);
    }
    if (query.event_uuid !== undefined && !layer.frameField) {
      throw new TileQueryError(`Layer ${layerId} does not support event_uuid filter`);
    }

    const table = assertSafeIdentifier(layer.sourceTable);
    const geometryColumn = assertSafeIdentifier(layer.geometryColumn);
    const idField = assertSafeIdentifier(layer.idField);
    const mvtLayerName = assertSafeIdentifier(layer.layerId);
    const attributes = this.resolveAttributes(layer).map(assertSafeIdentifier);
    const selectClause = attributes.map((column) => `t."${column}"`).join(', ');

    const params: unknown[] = [coord.minX, coord.minY, coord.maxX, coord.maxY];
    const conditions = [`t."${geometryColumn}" IS NOT NULL`, `t."${geometryColumn}" && bounds.geom`];

    if (matchId !== undefined) {
      const matchField = assertSafeIdentifier(layer.matchField || '');
      params.push(matchId);
      conditions.push(`t."${matchField}" = $${params.length}`);
    }
    if (query.event_uuid !== undefined) {
      const frameField = assertSafeIdentifier(layer.frameField || '');
      params.push(query.event_uuid);
      conditions.push(`t."${frameField}" = $${params.length}`);
    }

    // ST_AsMVT 的 feature id 仅支持整型列；events 的主键 event_id 为文本，作为普通属性保留。
    const featureIdColumn =
      attributes.includes(idField) && !['event_id'].includes(idField) ? idField : null;
    const featureIdArg = featureIdColumn ? `'${featureIdColumn}'` : 'NULL';

    const sql = `
      WITH bounds AS (
        SELECT ST_MakeEnvelope($1, $2, $3, $4, 0) AS geom
      ),
      tile_rows AS (
        SELECT
          ST_AsMVTGeom(ST_SetSRID(t."${geometryColumn}", 0), bounds.geom, ${TILE_EXTENT}, ${TILE_BUFFER}, true) AS geom
          ${selectClause ? `, ${selectClause}` : ''}
        FROM "${table}" t
        CROSS JOIN bounds
        WHERE ${conditions.join(' AND ')}
      )
      SELECT ST_AsMVT(tile_rows.*, '${mvtLayerName}', ${TILE_EXTENT}, 'geom', ${featureIdArg}) AS mvt
      FROM tile_rows
      WHERE geom IS NOT NULL
    `;

    const result = await pool.query(sql, params);
    const value = result.rows[0]?.mvt;
    return {
      layer: layer.layerId,
      buffer: value ? Buffer.from(value) : Buffer.alloc(0),
    };
  }

  private resolveAttributes(layer: LayerCatalogRecord): string[] {
    const configured = LAYER_TILE_ATTRIBUTES[layer.layerId];
    if (configured && configured.length > 0) return [...configured];
    return [layer.idField];
  }

  private async getFieldTypes(
    sourceTable: string,
    attributes: string[]
  ): Promise<Record<string, string>> {
    const fields: Record<string, string> = {};
    if (attributes.length === 0) return fields;
    const safeTable = assertSafeIdentifier(sourceTable);
    const result = await pool.query(
      `SELECT column_name, data_type
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = $1 AND column_name = ANY($2::text[])`,
      [safeTable, attributes]
    );
    const types = new Map<string, string>(
      result.rows.map((row: any) => [String(row.column_name), String(row.data_type)])
    );
    for (const attribute of attributes) {
      fields[attribute] = tileJsonType(types.get(attribute) || 'text');
    }
    return fields;
  }
}
