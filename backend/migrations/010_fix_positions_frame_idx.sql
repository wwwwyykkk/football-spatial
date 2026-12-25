-- ============================================
-- 修复迁移 005 与写入代码的漂移：
-- savePlayerPositions / ETL 写入 player_positions 时不带 frame_idx，
-- 原列 NOT NULL 且无默认值会导致全新库写入失败，这里补默认值 0（幂等）
-- ============================================

ALTER TABLE player_positions ALTER COLUMN frame_idx SET DEFAULT 0;
