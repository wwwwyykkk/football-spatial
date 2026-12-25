-- ============================================
-- 数据口径修正：player_positions.geom 统一为 SRID 0（球场局部平面坐标，单位：米）
-- 历史手工导入曾写入 SRID 4326（实际坐标仍是 0..120 / 0..80 米制），这里统一修正并收紧列类型
-- ============================================

UPDATE player_positions
SET geom = ST_SetSRID(geom, 0)
WHERE geom IS NOT NULL AND ST_SRID(geom) <> 0;

ALTER TABLE player_positions
  ALTER COLUMN geom TYPE GEOMETRY(POINT, 0) USING ST_SetSRID(geom, 0);
