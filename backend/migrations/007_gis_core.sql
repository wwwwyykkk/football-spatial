-- ============================================
-- GIS 内核层：图层目录 + 球场要素 + Voronoi 要素表
-- 空间参考统一为 SRID 0（球场局部平面坐标，单位：米）
-- ============================================

-- 图层目录：登记系统中所有可作为矢量要素读取的图层
CREATE TABLE IF NOT EXISTS layer_catalog (
    layer_id        TEXT PRIMARY KEY,
    display_name    TEXT NOT NULL,
    description     TEXT,
    geometry_type   TEXT NOT NULL CHECK (geometry_type IN
                      ('POINT', 'LINESTRING', 'POLYGON', 'MULTIPOINT', 'MULTILINESTRING', 'MULTIPOLYGON')),
    srid            INTEGER NOT NULL DEFAULT 0,
    source_table    TEXT NOT NULL,
    geometry_column TEXT NOT NULL DEFAULT 'geom',
    id_field        TEXT NOT NULL DEFAULT 'id',
    match_field     TEXT,
    frame_field     TEXT,
    time_field      TEXT,
    is_derived      BOOLEAN NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMP DEFAULT NOW()
);

-- 球场基准要素：标准 120x80 米
CREATE TABLE IF NOT EXISTS pitch (
    pitch_id    INTEGER PRIMARY KEY,
    name        TEXT NOT NULL,
    geom        GEOMETRY(POLYGON, 0) NOT NULL CHECK (ST_IsValid(geom))
);
CREATE INDEX IF NOT EXISTS idx_pitch_geom ON pitch USING GiST(geom);

INSERT INTO pitch (pitch_id, name, geom)
VALUES (1, 'standard_120x80', ST_MakeEnvelope(0, 0, 120, 80, 0))
ON CONFLICT (pitch_id) DO NOTHING;

-- Voronoi 单元要素表（替代旧 spatial_results 中的 JSON 多边形缓存）
CREATE TABLE IF NOT EXISTS voronoi_cells (
    id          BIGSERIAL PRIMARY KEY,
    match_id    INTEGER NOT NULL REFERENCES matches(match_id),
    event_uuid  TEXT NOT NULL,
    player_id   INTEGER NOT NULL REFERENCES players(player_id),
    team_type   TEXT NOT NULL CHECK (team_type IN ('home', 'away')),
    area_sqm    DOUBLE PRECISION NOT NULL DEFAULT 0,
    geom        GEOMETRY(POLYGON, 0) NOT NULL,
    created_at  TIMESTAMP DEFAULT NOW(),
    UNIQUE (match_id, event_uuid, player_id)
);
CREATE INDEX IF NOT EXISTS idx_voronoi_cells_geom ON voronoi_cells USING GiST(geom);
CREATE INDEX IF NOT EXISTS idx_voronoi_cells_frame ON voronoi_cells (match_id, event_uuid);

-- 注册核心图层（幂等）
INSERT INTO layer_catalog (
    layer_id, display_name, description, geometry_type, srid,
    source_table, geometry_column, id_field, match_field, frame_field, time_field, is_derived
) VALUES
    ('pitch', '球场', '标准 120x80 米球场边界（Polygon）', 'POLYGON', 0,
     'pitch', 'geom', 'pitch_id', NULL, NULL, NULL, FALSE),
    ('events', '比赛事件', '比赛事件起点（Point），含传球终点等属性在 event_params 中', 'POINT', 0,
     'events', 'start_geom', 'event_id', 'match_id', NULL, NULL, FALSE),
    ('player_positions', '球员位置', 'StatsBomb 360 冻结帧球员位置（Point）', 'POINT', 0,
     'player_positions', 'geom', 'id', 'match_id', 'event_uuid', NULL, FALSE),
    ('voronoi_cells', 'Voronoi 单元', '每帧每球员的球场空间控制单元（Polygon）', 'POLYGON', 0,
     'voronoi_cells', 'geom', 'id', 'match_id', 'event_uuid', NULL, TRUE)
ON CONFLICT (layer_id) DO NOTHING;
