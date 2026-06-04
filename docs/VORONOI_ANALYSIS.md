# Voronoi图数据流分析与问题诊断

## 1. Voronoi图数据流概述

### 1.1 完整数据流图

```
┌─────────────────────────────────────────────────────────────────┐
│                        前端 (React)                               │
├─────────────────────────────────────────────────────────────────┤
│ App.tsx                                                           │
│  ├─ loadPlayerPositions()                                          │
│  │   └─ fetchPlayerPositions(matchId, eventUuid)                  │
│  │        └─ GET /api/v1/matches/{id}/player-positions           │
│  │                                                               │
│  └─ showVoronoi && transformedPositions.length > 0                │
│       └─ fetchVoronoi(matchId, effectiveEventUuid)                │
│            └─ GET /api/v1/matches/{id}/voronoi?event_uuid=xxx    │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                     后端 (Express/TypeScript)                     │
├─────────────────────────────────────────────────────────────────┤
│ spatialController.getVoronoi()                                    │
│  ├─ 解析参数: matchId, event_uuid                                 │
│  ├─ 创建: CalculateVoronoiUseCase                               │
│  └─ 调用: useCase.execute({ matchId, eventUuid })                │
│                                                               │
│ CalculateVoronoiUseCase.execute()                               │
│  ├─ spatialRepo.calculateVoronoi(matchId, eventUuid)           │
│  ├─ spatialRepo.getControlMetrics(matchId, eventUuid)           │
│  └─ 返回: { eventUuid, cells, summary }                         │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│               数据层 (PostgresSpatialRepository)                  │
├─────────────────────────────────────────────────────────────────┤
│ calculateVoronoi(matchId, eventUuid)                            │
│  ├─ 1. 检查缓存: getVoronoiForEvent()                           │
│  │    └─ 查询 spatial_results 表                                 │
│  │                                                               │
│  ├─ 2. 如果无缓存: 获取球员位置                                   │
│  │    └─ SELECT player_positions + players JOIN                 │
│  │                                                               │
│  ├─ 3. 执行 PostGIS Voronoi 计算                                │
│  │    └─ ST_VoronoiPolygons() + ST_Intersection()              │
│  │                                                               │
│  ├─ 4. 计算每个多边形面积                                        │
│  │    └─ ST_Area()                                             │
│  │                                                               │
│  ├─ 5. 保存到缓存                                               │
│  │    └─ saveVoronoiResult() → spatial_results                 │
│  │                                                               │
│  └─ 6. 返回 VoronoiCell[]                                       │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                     PostgreSQL + PostGIS                          │
├─────────────────────────────────────────────────────────────────┤
│ 1. player_positions 表                                           │
│    - 球员实时位置数据 (x, y, team_type)                          │
│    - 按 match_id + event_uuid 索引                               │
│                                                               │
│ 2. spatial_results 表                                           │
│    - 缓存计算结果                                                │
│    - result_type = 'voronoi'                                   │
│                                                               │
│ 3. PostGIS 函数                                                 │
│    - ST_VoronoiPolygons(): 生成Voronoi多边形                    │
│    - ST_Intersection(): 裁剪到球场边界                           │
│    - ST_Area(): 计算面积                                        │
│    - ST_MakeEnvelope(): 创建边界矩形                             │
└─────────────────────────────────────────────────────────────────┘
```

## 2. 数据计算详解

### 2.1 Voronoi算法实现

#### 第一步: 获取球员位置数据

```sql
SELECT 
  pp.player_id,
  p.player_name,
  pp.team_type,
  ST_X(pp.geom) as x,
  ST_Y(pp.geom) as y
FROM player_positions pp
LEFT JOIN players p ON pp.player_id = p.player_id
WHERE pp.match_id = $1 AND pp.event_uuid = $2
ORDER BY pp.player_id
```

**目的**: 获取特定比赛事件时刻的所有球员位置和基本信息

**关键字段**:
- `player_id`: 球员唯一标识
- `player_name`: 球员名称 (来自players表)
- `team_type`: 'home' | 'away'
- `x, y`: 球场坐标 (120x80坐标系)

#### 第二步: PostGIS Voronoi计算

```sql
WITH points_geom AS (
  SELECT ST_Collect(geom) as geom
  FROM player_positions
  WHERE match_id = $1 AND event_uuid = $2
),
voronoi_polys AS (
  SELECT (ST_Dump(ST_VoronoiPolygons(geom))).geom as geom
  FROM points_geom
)
SELECT ST_AsGeoJSON(
  ST_Intersection(geom, ST_MakeEnvelope(0, 0, 120, 80))
) as geom
FROM voronoi_polys
```

**算法步骤**:
1. `ST_Collect()`: 将所有点聚合成一个几何集合
2. `ST_VoronoiPolygons()`: PostGIS内置Voronoi算法
3. `ST_Dump()`: 将结果分解为单独的多边形
4. `ST_MakeEnvelope()`: 创建球场边界矩形 (0,0, 120,80)
5. `ST_Intersection()`: 裁剪多边形到球场边界内
6. `ST_AsGeoJSON()`: 转换为JSON格式

#### 第三步: 计算面积

```sql
SELECT ST_Area(ST_GeomFromGeoJSON($1)) as area
```

**目的**: 计算每个Voronoi多边形的面积

#### 第四步: 缓存结果

```typescript
await saveVoronoiResult(matchId, eventUuid, cells)
```

将计算结果保存到 `spatial_results` 表，避免重复计算。

### 2.2 控制率指标计算

```sql
SELECT 
  team_type,
  COUNT(*) as count
FROM player_positions
WHERE match_id = $1 AND event_uuid = $2
GROUP BY team_type
```

**控制率**:
- `homeControlRatio = homeCount / total`
- `awayControlRatio = awayCount / total`

**问题**: 这个计算只统计了球员数量，并未考虑空间覆盖面积！

## 3. 发现的严重问题

### 🔴 问题1: Voronoi多边形顺序映射错误

**位置**: `PostgresSpatialRepository.calculateVoronoi()` 第177-211行

**问题描述**:
```typescript
for (let i = 0; i < voronoiResult.rows.length && i < points.length; i++) {
  const voronoiGeom = voronoiResult.rows[i].geom;
  const point = points[i];  // ⚠️ 假设顺序一致！
  
  // 错误: ST_VoronoiPolygons不保证返回顺序与输入点顺序一致
  cells.push({
    playerId: point.player_id,
    playerName: point.player_name,  // 可能是错误的球员!
    ...
  });
}
```

**后果**:
- Voronoi多边形可能分配给错误的球员
- 球员名称与实际区域不匹配
- 球队类型标记错误

**正确做法**:
应该使用空间连接 (Spatial Join) 来确定每个多边形对应的球员:
```sql
SELECT 
  pt.player_id,
  pt.player_name,
  pt.team_type,
  ST_AsGeoJSON(ST_Intersection(vp.geom, pt.geom)) as voronoi_geom
FROM voronoi_polys vp
JOIN player_positions pt 
  ON ST_Contains(ST_MakeEnvelope(pt.geom, pt.geom), ST_PointOnSurface(vp.geom))
WHERE pt.match_id = $1 AND pt.event_uuid = $2
```

### 🔴 问题2: 缓存机制可能导致数据不一致

**位置**: `PostgresSpatialRepository` 第24-50行

**问题描述**:
```typescript
const cached = await pool.query(
  'SELECT * FROM spatial_results WHERE match_id = $1 AND event_uuid = $2 AND result_type = $3',
  [matchId, eventUuid, 'voronoi']
);
if (cached.rows.length > 0) {
  return cached.rows.map(...);  // 直接返回缓存
}
```

**问题**:
1. 如果 `player_positions` 数据被重新导入，缓存不会自动失效
2. 可能返回过时的计算结果
3. 没有缓存过期机制

### 🟡 问题3: 坐标系转换可能有问题

**位置**: `PitchMap.tsx`

**问题描述**:
- StatsBomb坐标系: y=0 在球场顶部
- 屏幕坐标系: y=0 在球场底部
- 当前代码: `scaleY = (y) => height - y`

**潜在问题**: 如果数据库存储的坐标已经是屏幕坐标，则反转会导致错误。

### 🟡 问题4: 控制率计算不准确

**位置**: `getControlMetrics()` 第255-277行

**问题描述**:
```typescript
const homeCount = result.rows.find(r => r.team_type === 'home')?.count || 0;
// 控制率 = 球员数量比例，而非空间覆盖比例
homeControlRatio: total > 0 ? homeCount / total : 0.5,
```

**应该使用**: 基于Voronoi面积计算控制率，而非球员数量。

### 🟡 问题5: 前端坐标映射问题

**位置**: `App.tsx` 第207-220行

**问题描述**:
```typescript
const voronoiResult = await fetchVoronoi(matchId, effectiveEventUuid);
const features = voronoiResult.data?.features || [];
const voronoiCellsData = features.map((f: any) => ({
  playerId: f.properties.player_id,
  playerName: f.properties.player_name,
  teamType: f.properties.team_type,
  area: f.properties.area_sqm,
  coordinates: f.geometry.coordinates  // ⚠️ 未验证坐标顺序
}));
```

**问题**: 未验证返回的数据是否与fetchPlayerPositions的球员数据匹配。

## 4. 数据流验证矩阵

| 步骤 | 操作 | 输入 | 输出 | 验证点 |
|------|------|------|------|--------|
| 1 | fetchPlayerPositions | matchId, eventUuid | PlayerPosition[] | 检查返回的球员数量 |
| 2 | calculateVoronoi | matchId, eventUuid | VoronoiCell[] | Voronoi多边形数量 = 球员数量 |
| 3 | getControlMetrics | matchId, eventUuid | {home, away}控制率 | 控制率总和 = 1.0 |
| 4 | PitchMap渲染 | VoronoiCell[] | SVG图形 | 每个多边形对应正确的球员 |

## 5. 推荐的修复方案

### 5.1 修复Voronoi多边形映射 (优先级: 高)

```typescript
// 使用空间查询确定每个多边形对应的球员
const result = await client.query(`
  WITH points AS (
    SELECT 
      player_id,
      player_name,
      team_type,
      geom
    FROM player_positions pp
    LEFT JOIN players p ON pp.player_id = p.player_id
    WHERE pp.match_id = $1 AND pp.event_uuid = $2
  ),
  voronoi AS (
    SELECT (ST_Dump(ST_VoronoiPolygons(
      ST_Collect(points.geom)
    ))).geom as geom
    FROM points
  )
  SELECT 
    points.player_id,
    points.player_name,
    points.team_type,
    ST_AsGeoJSON(
      ST_Intersection(voronoi.geom, ST_MakeEnvelope(0, 0, 120, 80))
    ) as geom,
    ST_Area(voronoi.geom) as area
  FROM voronoi
  JOIN points ON ST_Contains(ST_Expand(points.geom, 0.1), ST_PointOnSurface(voronoi.geom))
`, [matchId, eventUuid]);
```

### 5.2 添加缓存失效机制

```typescript
// 在保存player_positions前，删除相关的voronoi缓存
async savePlayerPositions(positions, matchId, eventUuid) {
  // 删除旧缓存
  await pool.query(`
    DELETE FROM spatial_results 
    WHERE match_id = $1 AND event_uuid = $2 AND result_type = 'voronoi'
  `, [matchId, eventUuid]);
  
  // 保存新数据
  // ...
}
```

### 5.3 改进控制率计算

```typescript
// 基于Voronoi面积计算控制率
const totalArea = 120 * 80; // 球场总面积
const homeArea = cells
  .filter(c => c.teamType === 'home')
  .reduce((sum, c) => sum + c.area, 0);
const awayArea = cells
  .filter(c => c.teamType === 'away')
  .reduce((sum, c) => sum + c.area, 0);

return {
  homeControlRatio: homeArea / totalArea,
  awayControlRatio: awayArea / totalArea
};
```

### 5.4 添加数据一致性验证

```typescript
// 在PitchMap组件中添加验证
useEffect(() => {
  if (voronoiCells.length !== playerPositions.length) {
    console.error('数据不一致警告:', {
      voronoiCount: voronoiCells.length,
      playerCount: playerPositions.length
    });
  }
}, [voronoiCells, playerPositions]);
```

## 6. 测试用例设计

### 6.1 单元测试

```typescript
describe('Voronoi计算', () => {
  it('应该返回正确数量的Voronoi多边形', async () => {
    const positions = await fetchPlayerPositions(3869685, eventUuid);
    const voronoi = await calculateVoronoi(3869685, eventUuid);
    
    expect(voronoi.length).toBe(positions.length);
  });
  
  it('每个Voronoi多边形应该有正确的球员信息', async () => {
    const voronoi = await calculateVoronoi(3869685, eventUuid);
    
    voronoi.forEach(cell => {
      expect(cell.playerId).toBeDefined();
      expect(cell.teamType).toBe('home' | 'away');
      expect(cell.geometry).toBeDefined();
      expect(cell.area).toBeGreaterThan(0);
    });
  });
  
  it('控制率总和应该等于1', async () => {
    const metrics = await getControlMetrics(3869685, eventUuid);
    
    expect(metrics.homeControlRatio + metrics.awayControlRatio).toBeCloseTo(1);
  });
});
```

### 6.2 集成测试

```typescript
describe('Voronoi数据流', () => {
  it('前端应该正确渲染Voronoi图', async () => {
    render(<PitchMap showVoronoi={true} ... />);
    
    // 等待数据加载
    await waitFor(() => {
      const svg = document.querySelector('.pitch-map-container svg');
      expect(svg).toBeInTheDocument();
    });
    
    // 验证Voronoi多边形数量
    const polygons = document.querySelectorAll('.voronoi-cell');
    expect(polygons.length).toBeGreaterThan(0);
  });
});
```

## 7. 总结

### 已识别的关键问题

1. **严重**: Voronoi多边形与球员的映射可能不正确
2. **严重**: 缓存机制可能导致数据不一致
3. **中等**: 控制率计算不基于空间覆盖
4. **中等**: 坐标系转换可能有问题
5. **轻微**: 缺少数据一致性验证

### 建议的优先级

1. **立即修复**: Voronoi多边形空间映射
2. **立即修复**: 添加缓存失效机制
3. **短期**: 改进控制率计算
4. **中期**: 添加数据一致性验证
5. **长期**: 优化性能和错误处理

### 推荐的验证步骤

1. 使用真实数据测试Voronoi计算
2. 验证多边形与球员的正确映射
3. 检查坐标系转换是否正确
4. 测试缓存机制的数据一致性
5. 验证控制率计算的准确性
