import { pool } from '../config/database';

export interface LayerCatalogRecord {
  layerId: string;
  displayName: string;
  description: string | null;
  geometryType: string;
  srid: number;
  sourceTable: string;
  geometryColumn: string;
  idField: string;
  matchField: string | null;
  frameField: string | null;
  timeField: string | null;
  isDerived: boolean;
}

export interface LayerStats {
  featureCount: number;
  extent: [number, number, number, number] | null;
}

export interface FeatureConditions {
  bbox?: [number, number, number, number];
  matchId?: number;
  eventUuid?: string;
}

export interface FeatureFilters extends FeatureConditions {
  limit: number;
  offset: number;
}

export interface LayerColumn {
  name: string;
  dataType: string;
  udtName: string;
  nullable: boolean;
}

const SAFE_IDENTIFIER = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

export function assertSafeIdentifier(name: string): string {
  if (!SAFE_IDENTIFIER.test(name)) {
    throw new Error(`Invalid SQL identifier: ${name}`);
  }
  return name;
}

function mapLayer(row: any): LayerCatalogRecord {
  return {
    layerId: row.layer_id,
    displayName: row.display_name,
    description: row.description,
    geometryType: row.geometry_type,
    srid: row.srid,
    sourceTable: row.source_table,
    geometryColumn: row.geometry_column,
    idField: row.id_field,
    matchField: row.match_field,
    frameField: row.frame_field,
    timeField: row.time_field,
    isDerived: row.is_derived,
  };
}

const LAYER_COLUMNS = `layer_id, display_name, description, geometry_type, srid,
  source_table, geometry_column, id_field, match_field, frame_field, time_field, is_derived`;

function parseExtent(extentText: string | null): [number, number, number, number] | null {
  if (!extentText) return null;
  const match = extentText.match(
    /BOX\(\s*(-?[\d.eE+]+)\s+(-?[\d.eE+]+)\s*,\s*(-?[\d.eE+]+)\s+(-?[\d.eE+]+)\s*\)/
  );
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3]), Number(match[4])];
}

export class GisRepository {
  async listLayers(): Promise<LayerCatalogRecord[]> {
    const result = await pool.query(
      `SELECT ${LAYER_COLUMNS} FROM layer_catalog ORDER BY layer_id`
    );
    return result.rows.map(mapLayer);
  }

  async findLayer(layerId: string): Promise<LayerCatalogRecord | null> {
    const result = await pool.query(
      `SELECT ${LAYER_COLUMNS} FROM layer_catalog WHERE layer_id = $1`,
      [layerId]
    );
    if (result.rows.length === 0) return null;
    return mapLayer(result.rows[0]);
  }

  async getLayerStats(layer: LayerCatalogRecord): Promise<LayerStats> {
    const table = assertSafeIdentifier(layer.sourceTable);
    const geom = assertSafeIdentifier(layer.geometryColumn);
    const result = await pool.query(
      `SELECT COUNT(*)::int AS feature_count, ST_Extent("${geom}")::text AS extent_text FROM "${table}"`
    );
    const row = result.rows[0] || {};
    return {
      featureCount: Number(row.feature_count) || 0,
      extent: parseExtent(row.extent_text ?? null),
    };
  }

  async countFeatures(layer: LayerCatalogRecord, conditions: FeatureConditions): Promise<number> {
    const table = assertSafeIdentifier(layer.sourceTable);
    const { sql: whereSql, params } = this.buildWhere(layer, conditions);
    const result = await pool.query(
      `SELECT COUNT(*)::int AS total FROM "${table}" t WHERE ${whereSql}`,
      params
    );
    return Number(result.rows[0]?.total) || 0;
  }

  async findFeatureById(
    layer: LayerCatalogRecord,
    featureId: string
  ): Promise<Record<string, unknown> | null> {
    const table = assertSafeIdentifier(layer.sourceTable);
    const geom = assertSafeIdentifier(layer.geometryColumn);
    const idField = assertSafeIdentifier(layer.idField);

    const sql = `
      SELECT jsonb_build_object(
        'type', 'Feature',
        'id', t."${idField}",
        'geometry', ST_AsGeoJSON(t."${geom}")::jsonb,
        'properties', to_jsonb(t) - '${geom}'
      ) AS feature
      FROM "${table}" t
      WHERE t."${geom}" IS NOT NULL AND t."${idField}"::text = $1
      LIMIT 1
    `;

    const result = await pool.query(sql, [featureId]);
    return result.rows[0]?.feature ?? null;
  }

  async listColumns(layer: LayerCatalogRecord): Promise<LayerColumn[]> {
    const result = await pool.query(
      `SELECT column_name, data_type, udt_name, is_nullable
       FROM information_schema.columns
       WHERE table_name = $1 AND table_schema = ANY (current_schemas(false))
       ORDER BY ordinal_position`,
      [layer.sourceTable]
    );
    return result.rows.map((row: any) => ({
      name: row.column_name,
      dataType: row.data_type,
      udtName: row.udt_name,
      nullable: row.is_nullable === 'YES',
    }));
  }

  async findFeatures(
    layer: LayerCatalogRecord,
    filters: FeatureFilters
  ): Promise<Array<Record<string, unknown>>> {
    const table = assertSafeIdentifier(layer.sourceTable);
    const geom = assertSafeIdentifier(layer.geometryColumn);
    const idField = assertSafeIdentifier(layer.idField);

    const { sql: whereSql, params } = this.buildWhere(layer, filters);

    params.push(filters.limit);
    const limitParam = params.length;
    params.push(filters.offset);
    const offsetParam = params.length;

    const sql = `
      SELECT jsonb_build_object(
        'type', 'Feature',
        'id', t."${idField}",
        'geometry', ST_AsGeoJSON(t."${geom}")::jsonb,
        'properties', to_jsonb(t) - '${geom}'
      ) AS feature
      FROM "${table}" t
      WHERE ${whereSql}
      ORDER BY t."${idField}"
      LIMIT $${limitParam} OFFSET $${offsetParam}
    `;

    const result = await pool.query(sql, params);
    return result.rows.map((row: any) => row.feature);
  }

  /** 构造要素查询与计数共用的 WHERE 子句，参数顺序：过滤条件 →（调用方追加 limit/offset） */
  private buildWhere(
    layer: LayerCatalogRecord,
    conditionsInput: FeatureConditions
  ): { sql: string; params: unknown[] } {
    const geom = assertSafeIdentifier(layer.geometryColumn);
    const params: unknown[] = [];
    const conditions: string[] = [`t."${geom}" IS NOT NULL`];

    if (conditionsInput.matchId !== undefined) {
      const matchField = assertSafeIdentifier(layer.matchField || '');
      params.push(conditionsInput.matchId);
      conditions.push(`t."${matchField}" = $${params.length}`);
    }

    if (conditionsInput.eventUuid !== undefined) {
      const frameField = assertSafeIdentifier(layer.frameField || '');
      params.push(conditionsInput.eventUuid);
      conditions.push(`t."${frameField}" = $${params.length}`);
    }

    if (conditionsInput.bbox) {
      const [minX, minY, maxX, maxY] = conditionsInput.bbox;
      params.push(minX, minY, maxX, maxY);
      const start = params.length - 3;
      conditions.push(
        `ST_Intersects(t."${geom}", ST_MakeEnvelope($${start}, $${start + 1}, $${start + 2}, $${start + 3}, 0))`
      );
    }

    return { sql: conditions.join(' AND '), params };
  }
}
