-- ============================================
-- 传球网络要素表：节点（球员平均位置 Point）+ 边（传球连线 LineString）
-- 空间参考统一为 SRID 0（球场局部平面坐标，单位：米）
-- 按 match_id 物化缓存，首次请求时由 events 聚合生成
-- ============================================

CREATE TABLE IF NOT EXISTS pass_network_nodes (
    id              BIGSERIAL PRIMARY KEY,
    match_id        INTEGER NOT NULL REFERENCES matches(match_id),
    player_id       INTEGER NOT NULL REFERENCES players(player_id),
    player_name     TEXT NOT NULL,
    team_type       TEXT NOT NULL CHECK (team_type IN ('home', 'away')),
    pass_count      INTEGER NOT NULL DEFAULT 0,
    receive_count   INTEGER NOT NULL DEFAULT 0,
    total_passes    INTEGER NOT NULL DEFAULT 0,
    is_starter      BOOLEAN NOT NULL DEFAULT TRUE,
    geom            GEOMETRY(POINT, 0) NOT NULL,
    created_at      TIMESTAMP DEFAULT NOW(),
    UNIQUE (match_id, player_id)
);
CREATE INDEX IF NOT EXISTS idx_pass_network_nodes_geom ON pass_network_nodes USING GiST(geom);
CREATE INDEX IF NOT EXISTS idx_pass_network_nodes_match ON pass_network_nodes (match_id);

CREATE TABLE IF NOT EXISTS pass_network_edges (
    id               BIGSERIAL PRIMARY KEY,
    match_id         INTEGER NOT NULL REFERENCES matches(match_id),
    from_player_id   INTEGER NOT NULL REFERENCES players(player_id),
    from_player_name TEXT NOT NULL,
    to_player_id     INTEGER NOT NULL REFERENCES players(player_id),
    to_player_name   TEXT NOT NULL,
    from_team_type   TEXT NOT NULL CHECK (from_team_type IN ('home', 'away')),
    to_team_type     TEXT NOT NULL CHECK (to_team_type IN ('home', 'away')),
    pass_count       INTEGER NOT NULL DEFAULT 0,
    success_rate     DOUBLE PRECISION NOT NULL DEFAULT 0,
    avg_distance     DOUBLE PRECISION NOT NULL DEFAULT 0,
    geom             GEOMETRY(LINESTRING, 0) NOT NULL,
    created_at       TIMESTAMP DEFAULT NOW(),
    UNIQUE (match_id, from_player_id, to_player_id)
);
CREATE INDEX IF NOT EXISTS idx_pass_network_edges_geom ON pass_network_edges USING GiST(geom);
CREATE INDEX IF NOT EXISTS idx_pass_network_edges_match ON pass_network_edges (match_id);

-- 注册传球网络图层（幂等）
INSERT INTO layer_catalog (
    layer_id, display_name, description, geometry_type, srid,
    source_table, geometry_column, id_field, match_field, frame_field, time_field, is_derived
) VALUES
    ('pass_network_nodes', '传球网络节点', '球员平均触球位置（Point），含传球/接球次数', 'POINT', 0,
     'pass_network_nodes', 'geom', 'id', 'match_id', NULL, NULL, TRUE),
    ('pass_network_edges', '传球网络边', '球员间平均传球连线（LineString），含传球次数与成功率', 'LINESTRING', 0,
     'pass_network_edges', 'geom', 'id', 'match_id', NULL, NULL, TRUE)
ON CONFLICT (layer_id) DO NOTHING;
