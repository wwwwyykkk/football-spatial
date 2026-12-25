# Voronoi 空间控制率：实现说明

> 本文描述当前代码的实际实现，旧版基于 `spatial_results` 缓存与球员数量占比的方案已废弃。

## 1. 口径与坐标系

- 球场为标准 120m × 80m 局部平面坐标，统一 SRID 0（米），全场面积 9600 m²。
- **空间控制率唯一口径：Voronoi 面积占比**。`homeControlRatio = 主队 Voronoi 总面积 / 总覆盖面积`，`away = 1 - home`。
- 事件计数占比仅作为对照字段 `eventShare` 返回，不参与空间控制率。

## 2. 数据链路

```text
StatsBomb 360 freeze_frame JSON
  └─ python-etl/scripts/etl_statsbomb.py
       └─ player_positions (match_id, event_uuid, frame_idx, player_id, team_type, is_actor, is_keeper, geom)
            └─ PostgresSpatialRepository.calculateVoronoi / getMatchControlMetrics
                 └─ voronoi_cells (match_id, event_uuid, player_id, team_type, area_sqm, geom)
                      ├─ GET /api/v1/matches/:id/voronoi?event_uuid=
                      ├─ GET /api/v1/collections/voronoi_cells/items?match_id=&event_uuid=
                      └─ GET /api/v1/matches/:id/spatial-metrics
```

- `events.has_360_frame` 与 `events.visible_area` 均由 `three-sixty/<match_id>.json` 推导，不再用其他字段近似。
- 球员位置导入：StatsBomb 360 冻结帧仅提供 `teammate / actor / keeper / location`。ETL 按「事件时刻的出场阵容 + actor/keeper 精确匹配 + 其余按阵容顺序」映射到真实球员；**球队归属准确，同队内非 actor/keeper 球员的对应关系为启发式**。

## 3. 单帧 Voronoi

入口：`GetSpatialController.getVoronoi` → `CalculateVoronoiUseCase` → `PostgresSpatialRepository.calculateVoronoi(matchId, eventUuid)`。

1. 优先读取 `voronoi_cells` 缓存。
2. 无缓存时计算：
   ```sql
   ST_VoronoiPolygons(
     ST_Collect(point_geom),
     0,
     ST_MakeEnvelope(0, 0, 120, 80, 0)
   )
   ```
   `extend_to` 传入球场包络，保证边界处单元也被完整覆盖；结果按最近球员（`ST_PointOnSurface` + `<->` KNN）映射，并与球场包络求交后写入 `voronoi_cells`。
3. 每个 cell 的 `area_sqm = ST_Area(clipped_geom)`；正常情况下单帧面积合计为 9600 m²（测试与冒烟均已校验）。
4. 写入使用事务 + 幂等替换，`voronoi_cells` 同时作为要素服务图层对外提供。

## 4. 整场空间控制率（`GET /matches/:id/spatial-metrics`）

`PostgresSpatialRepository.getMatchControlMetrics(matchId)`：

1. 取该场有位置数据的 `event_uuid`，按 `event_index` 排序后用 `NTILE(20)` 均匀抽样最多 `CONTROL_SAMPLE_FRAMES = 20` 帧。
2. 对每采样帧计算 Voronoi、映射球员、裁剪到球场，`ON CONFLICT (match_id, event_uuid, player_id) DO UPDATE` 幂等写入 `voronoi_cells`。
3. 按帧/球队汇总面积，得到整场 `homeRatio / awayRatio`。
4. 按事件分钟归入 0–90 每 10 分钟桶；若某个桶没有采样帧，时间轴该桶回落到 0.5（已知限制，后续应补充覆盖帧数或插值）。
5. 无任何有效 360 帧时返回 `controlSource: 'unavailable'` 与 50/50，不伪造数据。

返回字段：`controlSource`、`controlSampleFrames`、`homeTeam/awayTeam: { controlRatio, eventShare, avgPassLength, xg }`、`timeline[]`。xG 为 `events` 中射门事件的 `statsbomb_xg` 之和。

## 5. 与其他分析的关系

- **传球网络**：`PassNetworkService` 从 `events` 的 `pass.recipient` 与 `pass.outcome` 聚合，物化到 `pass_network_nodes / pass_network_edges`，前端直接读取要素集合。
- **热力图**：`SpatialCalculationService` 用 `ST_SnapToGrid(..., 1, 1)` 对事件起点做 1m 网格聚合，返回 80×120 归一化矩阵。
- **球队风格 DNA**：`TeamStyleService` 由事件统计得到 6 个 0..1 启发式轴与原型标签（非训练模型，固定阈值，`confidence` 目前为常量）。

## 6. 已知限制

- 仅欧氏距离静态 Voronoi，未引入速度/加速度或 time-to-intercept 的运动学权重。
- 整场控域率仅抽样 20 帧；10 分钟桶可能缺少采样帧。
- 球员级 Voronoi 归属受 360 冻结帧无球员 ID 的启发式映射影响（球队级控域不受影响）。
- `/api/v1/matches/:id/pitch-control` 当前返回 501，Spearman Pitch Control 概率面尚未实现。
