# FootballGIS

基于 **PostGIS + OGC API - Features 风格要素服务 + OpenLayers** 的足球时空分析系统：把比赛事件、球员 360 冻结帧与空间分析结果统一建模为可查询、可过滤、可复算的地理要素图层。

> 定位：一套以 PostGIS 为唯一空间事实来源、所有分析由 SQL / 物化要素表产出、所有结果以要素服务开放的时空数据平台。足球是应用场景，同一套架构可迁移到物流轨迹、场馆/交通分析等场景。

![主界面](docs/screenshots/full-page.png)

![Voronoi 空间控制](docs/screenshots/voronoi-view.png)

## 核心特性

- **GIS 要素服务（OGC API - Features）**：`/api/v1` 落地页、`/conformance`、`layer_catalog` 驱动的 `/collections`、`/:id`、`/:id/items`（`numberMatched`、`numberReturned`、`timeStamp`、分页 `links`、`application/geo+json`）、`/:id/items/:featureId`、`/:id/queryables`（JSON Schema 2020-12），支持 `bbox`、`match_id`、`event_uuid`、`limit/offset` 过滤，错误统一 RFC 7807 `application/problem+json`。
- **MVT 矢量瓦片**：基于 PostGIS `ST_AsMVT` / `ST_AsMVTGeom` 的自定义球场局部瓦片矩阵（`z 0–6`，extent `[0,0,120,80]`，XYZ y 轴向下），输出 TileJSON 与 `.mvt` 二进制，前端 OpenLayers `VectorTileLayer` 直接渲染事件瓦片。
- **Voronoi 空间控制率**：PostGIS `ST_VoronoiPolygons`（`extend_to` 覆盖整个 120×80 球场）+ 最近球员映射 + 裁剪，单元落库 `voronoi_cells`；整场控制率按面积口径聚合，事件占比仅作对照。
- **传球网络**：由事件聚合物化为 `pass_network_nodes` / `pass_network_edges` 要素表，前端通过要素服务直接加载。
- **其它分析**：1m 网格热力图、xG 汇总、10 分钟时间轴、球队风格六维画像与球队对比。
- **可复现数据链路**：Python ETL 支持批量事务、幂等重导、字段语义修正；迁移文件带 sha256 校验与 baseline 记录。
- **GeoServer 互操作**：同一套 PostGIS 图层通过 REST API 自动发布到 GeoServer 2.28，提供 WFS 2.0、WMS 1.1.1 与 GeoServer OGC API - Features 服务；配置与验证脚本见 [geoserver/setup_geoserver.py](geoserver/setup_geoserver.py) 与 [docs/GEOSERVER.md](docs/GEOSERVER.md)。
- **可上线部署**：单 Docker 镜像同源托管前端 + API，启动自动迁移；带 Render Blueprint 配置，见 [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)。
- **工程化**：Docker Compose、迁移运行器、220 个后端单测、30 个真实 PostGIS 集成测试、97 个前端单测、29 个 Playwright E2E。

## 整体架构

```mermaid
flowchart LR
    A["StatsBomb Open Data<br/>events / lineups / three-sixty"] --> B["Python ETL<br/>etl_statsbomb.py"]
    B --> C[("PostGIS 规范表<br/>matches / players / events / player_positions")]
    C --> D["空间分析 SQL<br/>Voronoi / 控域率 / 传球网络 / 热力"]
    D --> E[("物化要素表<br/>voronoi_cells / pass_network_nodes / pass_network_edges")]
    C --> F["OGC API - Features 要素服务<br/>/collections /items /queryables"]
    E --> F
    C --> T["MVT 矢量瓦片<br/>ST_AsMVT /collections/:id/tiles"]
    E --> T
    C --> H["指标接口<br/>/spatial-metrics · /heatmap · /style-dna"]
    C --> GS["GeoServer 2.28（互操作）<br/>WFS 2.0 / WMS / OGC API"]
    E --> GS
    F --> G["React + OpenLayers 前端"]
    T --> G
    H --> G
```

### 空间参考约定

- 全部几何列统一 **SRID 0**，球场局部米制坐标：`x ∈ [0, 120]`、`y ∈ [0, 80]`，全场面积 9600 m²。
- `geometry_columns` 中所有业务表 `srid = 0`；前端用 `proj4` / 归一化函数映射到画布。
- StatsBomb 360 冻结帧偶有原始坐标略微越出边线（约 0.7%），Voronoi 会在球场包络内裁剪。

## 项目结构

```text
workspace/
├── backend/                     # Node.js 20 + Express + TypeScript API
│   ├── migrations/              # 001–010 SQL 迁移（仅追加，不修改历史）
│   ├── scripts/migrate.js       # 迁移运行器（校验和 / baseline / status）
│   ├── src/
│   │   ├── controllers/         # match / spatial / team / gis / tile 接口
│   │   ├── services/            # 要素服务、MVT 瓦片、传球网络、热力、球队风格
│   │   ├── repositories/        # Postgres + PostGIS SQL
│   │   └── use-cases/           # 指标、Voronoi 用例
│   └── __tests__/               # 单测 + 集成测试；integration/db 为真实 PostGIS
├── frontend/                    # React 18 + Vite + TypeScript + OpenLayers 9
│   ├── src/                     # App / components / services / utils / tests
│   └── e2e-tests/               # Playwright E2E
├── python-etl/
│   ├── scripts/etl_statsbomb.py         # StatsBomb → PostGIS 规范表
│   └── scripts/generate_starter_map.py  # lineups → starter_map.json
├── geoserver/setup_geoserver.py # GeoServer REST 发布 + WFS/WMS/OGC API 互操作验证
├── scripts/                     # setup_database(.py/.ps1) 废弃兼容入口
├── docs/                        # VORONOI_ANALYSIS.md、DEPLOYMENT.md、GEOSERVER.md、截图
├── Dockerfile / .dockerignore   # 生产镜像：前端构建 + 后端 API + 自动迁移
├── docker-compose.yml           # 本地 PostGIS + 前后端开发栈
├── docker-compose.geoserver.yml # 可选 GeoServer 互操作环境
└── render.yaml / backend/railway.json / frontend/vercel.json
```

## 数据来源

- **StatsBomb Open Data**（FIFA World Cup 2022，competition 43 / season 106）：
  `football_data/statsbomb/{matches_43_106.json, events/, lineups/, three-sixty/}`。
- 原始数据约 520 MB，不随仓库提交。ETL 默认按以下顺序查找数据目录：
  `STATSBOMB_DATA_DIR` → `workspace/football_data/statsbomb` → `workspace/../football_data/statsbomb`。
- 当前示例库已导入 24 场世界杯比赛：**93,429 条事件、80,895 帧 360、1,219,578 条球员位置、509 名球员、20 支球队**。

## 快速开始

### 0. 前置条件

- Node.js 20+（开发环境验证过 Node 26）
- Docker Desktop（`postgis/postgis:15-3.4`）
- Python 3.10+（`psycopg2-binary`）——仅在导入数据时需要
- 本机 Chrome（仅运行 Playwright 时需要）

### 1. 启动数据库并迁移

```bash
cd workspace
docker compose up -d postgres

cd backend
cp .env.example .env
npm ci
npm run migrate          # 全新库会顺序执行 001–010
npm run migrate:status   # 查看每个迁移的应用状态
```

> 已有业务表但没有 `schema_migrations` 记录的历史库：先 `npm run migrate:baseline` 记录基线，再 `npm run migrate`。
> 已应用的迁移文件不可修改（校验和不一致会报错），结构变更请新增迁移文件。

### 2. 导入数据（首次需要）

```bash
# 在 workspace/ 下
python -m pip install -r python-etl/requirements.txt
python python-etl/scripts/etl_statsbomb.py --match-id 3869685   # 也可传逗号分隔的多个 match_id
python python-etl/scripts/generate_starter_map.py               # 生成 starter_map.json（首发判定）
```

- ETL 每场一个事务：先清理该场派生缓存（`voronoi_cells`、`pass_network_nodes/edges`、`spatial_analysis_results`）与旧 `events/player_positions`，再 upsert 球队/比赛/球员并批量写入事件与位置；可重复执行。
- `events.has_360_frame` 与 `events.visible_area` 由 `three-sixty` 文件推导。
- 示例：`--match-id 3869685` 导入约 4,407 条事件、3,683 帧、61,451 条位置，耗时约 3 秒。

### 3. 启动后端与前端

```bash
# 终端 1：后端（端口 3000）
cd workspace/backend
npm run build && npm start     # 或 npm run dev（ts-node）

# 终端 2：前端（端口 5173，Vite 代理 /api → localhost:3000）
cd workspace/frontend
npm ci
npm run dev
```

打开 <http://localhost:5173>，左侧选择比赛即可查看球场、Voronoi、时间轴、空间指标、传球网络与球队风格。

也可以用 Docker Compose 一键启动全部服务（后端容器启动时自动执行迁移）：

```bash
cd workspace
docker compose up -d --build
```

### 4. 生产部署（可选）

生产环境使用单 Docker 镜像（前端静态构建 + 后端 API + 启动自动迁移），线上只需要 1 个 Web 服务 + 1 个支持 PostGIS 的 PostgreSQL：

- **Render Blueprint（推荐）**：仓库根目录 `render.yaml` 已声明 Docker Web 服务与 Render Postgres，导入仓库即可创建；种子数据用本地 ETL 写入远端库。
- **任意 VPS / Docker 主机**：`docker build` + `docker run`，注入 `DATABASE_URL`。
- **前后端分离**：前端可单独部署到 Vercel（设置 `VITE_API_BASE_URL` 指向后端）。

完整的镜像结构、环境变量、远程种子数据步骤、SSL 与依赖锁定注意事项见 [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)。

## 测试

| 范围 | 命令（对应目录） | 当前结果 |
|---|---|---|
| 后端单元/集成（mock DB） | `cd backend && npm test` | 22 套件 / 220 用例通过 |
| 真实 PostGIS 集成测试 | `cd backend && npm run test:db` | 30 用例通过（独立库 `football_gis_test`，自动重建/清理） |
| 后端构建 | `cd backend && npm run build` | 通过 |
| 前端单测 | `cd frontend && npm test` | 4 文件 / 97 用例通过 |
| 前端 lint | `cd frontend && npm run lint` | 通过（ESLint 8 + `@typescript-eslint`） |
| 前端构建 | `cd frontend && npm run build` | 通过（`tsc && vite build`） |
| 端到端 | `cd frontend && npx playwright test` | 29 用例通过（需先启动前后端，使用本机 Chrome） |
| GeoServer 互操作 | `python geoserver/setup_geoserver.py --verify-only` | 5 项 PASS（需先 `docker compose -f docker-compose.geoserver.yml up -d`） |

- `npm run test:db` 依赖 Docker 中可用的 PostGIS 与 `backend/.env` 的 `DATABASE_URL`（`football` 账号需有 `CREATEDB`）；`globalSetup.js` 重建 `football_gis_test`、跑完全部迁移并写入测试种子，`globalTeardown.js` 删除测试库，不触碰开发库 `football_gis`。
- 真实库用例覆盖：迁移执行记录与 checksum 漂移、SRID 0、要素服务过滤/分页、OGC API 完整化（落地页、conformance、links、`numberMatched`、单要素、queryables）、Voronoi 落库与缓存、整场控域率统一口径、传球网络物化幂等，以及 `ST_AsMVT` 矢量瓦片（TileJSON、过滤、二进制解码、属性白名单、空瓦片与非法坐标）。

## API 一览

### 要素服务（OGC API - Features）

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/v1` | 落地页：服务标题、描述与 `links`（`self` / `conformance` / `data`） |
| GET | `/api/v1/conformance` | 一致性声明：`core`、`geojson`、`queryables` |
| GET | `/api/v1/collections` | 列出 `layer_catalog` 注册的全部图层及统计信息，每个图层带 `links`（`self` / `items` / `queryables`） |
| GET | `/api/v1/collections/:layerId` | 单个图层元数据（含 `links`） |
| GET | `/api/v1/collections/:layerId/items` | 要素查询：`bbox=minx,miny,maxx,maxy`、`match_id`、`event_uuid`、`limit`（默认 100 / 最大 1000）、`offset`；返回 `FeatureCollection`，含 `numberMatched`、`numberReturned`、`timeStamp` 与 `self/collection/next/prev` 链接，媒体类型 `application/geo+json` |
| GET | `/api/v1/collections/:layerId/items/:featureId` | 按要素 ID 返回单个 GeoJSON `Feature`；不存在返回 404 |
| GET | `/api/v1/collections/:layerId/queryables` | 图层可查询字段（JSON Schema 2020-12，`application/schema+json`，排除几何列） |

已注册图层：`pitch`、`events`、`player_positions`、`voronoi_cells`、`pass_network_nodes`、`pass_network_edges`。

- 错误统一返回 RFC 7807 Problem Details（`application/problem+json`：`type`/`title`/`status`/`detail`），并保留旧版 `error` 字段兼容既有客户端。
- `links` 均为相对路径（相对 API 根 `/api/v1`），`next`/`prev` 链接保留 `bbox`、`match_id`、`event_uuid`、`limit`、`offset` 参数，可直接用于 QGIS 等 OGC API - Features 客户端的翻页。
- 同一套 PostGIS 图层的 GeoServer 发布（WFS 2.0 / WMS 1.1.1 / GeoServer OGC API - Features）与验证步骤见 [docs/GEOSERVER.md](docs/GEOSERVER.md)。

### 矢量瓦片（MVT，基于 PostGIS `ST_AsMVT`）

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/v1/collections/:layerId/tiles` | TileJSON 3.0.0：`bounds [0,0,120,80]`、`minzoom 0`、`maxzoom 6`、`scheme: xyz`、`vector_layers` 字段表 |
| GET | `/api/v1/collections/:layerId/tiles/:z/:x/:y.mvt` | 返回 `application/vnd.mapbox-vector-tile`；支持与要素查询一致的 `match_id`、`event_uuid` 过滤（仅对图层支持字段生效） |

- 瓦片矩阵为球场局部坐标系的自定义 XYZ：extent `[0,0,120,80]`，`z 0–6`，y 轴向下（`y=0` 在球场顶部 y=80），瓦片内坐标 extent `4096`、buffer `64`。
- SQL 采用 `ST_AsMVTGeom` 裁剪 + `ST_AsMVT(tile_rows.*, '<layerId>', 4096, 'geom', ...)`，只输出白名单属性（不含 `events.event_params` 等大 JSON）。
- 非法 `z/x/y` 或不支持的过滤字段返回 `400`，未知图层返回 `404`，瓦片范围内无要素返回 `200` 空二进制。
- 前端主界面「事件瓦片」按钮通过 OpenLayers `VectorTileLayer` + `MVT` 格式加载 `events` 图层（按 `event_type` 着色）；`TileJSON` 请求封装在 `frontend/src/services/api.ts` 的 `fetchCollectionTileJson`。

### 业务接口

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/v1/health` | 健康检查（含 `mockMode`） |
| GET | `/api/v1/matches?page=&limit=` | 比赛列表（分页） |
| GET | `/api/v1/matches/:id` | 比赛详情 |
| GET | `/api/v1/matches/:id/timeline` | 事件时间线 |
| GET | `/api/v1/matches/:id/events?type=` | 事件列表（可按类型过滤） |
| GET | `/api/v1/matches/:id/player-positions?event_uuid=` | 某事件帧的球员位置 |
| GET | `/api/v1/matches/:id/voronoi?event_uuid=` | 单帧 Voronoi（无缓存时计算并写入 `voronoi_cells`） |
| GET | `/api/v1/matches/:id/spatial-metrics` | 整场空间控制率（Voronoi 面积口径）、xG、传球长度、10 分钟时间轴 |
| GET | `/api/v1/matches/:id/passing-network` | 传球网络（首次请求物化到要素表，之后直接读取） |
| GET | `/api/v1/matches/:id/heatmap?team=home\|away` | 80×120 事件起点热力矩阵 |
| GET | `/api/v1/matches/:id/pitch-control` | 返回 `501`：Spearman 概率控制面尚未实现，不返回伪数据 |
| GET | `/api/v1/teams/:id/style-dna` | 球队风格六维画像 |
| GET | `/api/v1/teams/compare?team_a=&team_b=` | 两队风格对比 |

`USE_MOCK=true` 会启用演示数据分支（`collections*` 仍始终访问数据库）。

## 数据模型与口径

| 表 | 作用 |
|---|---|
| `teams` / `players` / `matches` | 规范实体表 |
| `events` | 事件（起点 `start_geom`、终点 `end_geom`、`event_params` JSONB、`has_360_frame`、`visible_area`） |
| `player_positions` | 360 冻结帧球员位置（`match_id, event_uuid, frame_idx, player_id, team_type, is_actor, is_keeper, geom`） |
| `voronoi_cells` | 每帧每球员 Voronoi 单元与 `area_sqm`（空间分析物化要素表） |
| `pass_network_nodes` / `pass_network_edges` | 传球网络节点/边要素表（按 `match_id` 物化） |
| `layer_catalog` | 图层目录：表名、几何列、主键、过滤字段、是否派生 |
| `schema_migrations` | 迁移版本、文件名、sha256、耗时、baseline 标记 |

关键口径：

- **空间控制率** = 球队 Voronoi 面积 / 总覆盖面积；单帧面积合计应为 9600 m²；整场取 `NTILE(20)` 均匀抽样的 20 帧；`eventShare` 仅作事件计数对照。详见 [docs/VORONOI_ANALYSIS.md](docs/VORONOI_ANALYSIS.md)。
- **xG**：射门事件 `statsbomb_xg` 求和。
- **传球网络**：从 `events` 的 `pass.recipient` / `pass.outcome` 聚合，边几何为平均起点到平均终点的 LineString。
- **首发判定**：`starter_map.json` 由 `generate_starter_map.py` 从 lineups 生成（`positions[0].from == "00:00"`）。

## 实测数据与性能基线

环境：Windows + Docker Desktop（`postgis/postgis:15-3.4`）+ Node 26 + 24 场世界杯数据（2026-12-25 实测）。

| 项目 | 数值 |
|---|---|
| 数据规模 | 24 场 / 93,429 事件 / 80,895 帧 360 / 1,219,578 条位置 / 509 球员 / 20 球队 |
| 数据一致性 | `has_360_frame`、`visible_area` 与 360 帧数均为 80,895；`geometry_columns` 非 0 SRID 为 0 |
| `GET /collections` | 约 115–127 ms（6 图层） |
| `GET /matches/:id/spatial-metrics` | 约 0.55 s（含 20 帧 Voronoi 重算，首次约 0.8 s） |
| `GET /matches/:id/passing-network` | 缓存命中约 47–55 ms，首次物化约 0.65 s |
| `GET /matches/:id/heatmap` | 约 12 ms |
| `GET /collections/player_positions/items?limit=1000` | 约 116 ms |
| `GET /collections/events/items?match_id=3869685&limit=100` | 约 50 ms（含 `numberMatched` 计数，`numberMatched=4352`） |
| 单帧 Voronoi | 20 个单元，面积合计 9600.00 m² |
| `GET /collections/events/tiles/0/0/0.mvt?match_id=3869685` | 约 315 KB，26–70 ms（整场事件一块 z0 瓦片） |
| `events` z1 单块瓦片 | 60–85 KB（4 块切分） |

## 已知限制与下一步

**已知限制**

- StatsBomb 360 冻结帧不含球员 ID：ETL 中 actor 与 keeper 精确映射，其余同队球员按出场阵容顺序映射（启发式）；**球队级控域可靠，球员级 Voronoi 归属为近似**。
- 控域为静态欧氏 Voronoi，整场仅抽样 20 帧；10 分钟时间轴桶若无采样帧会回落到 0.5。
- OGC API - Features 已实现 Core / GeoJSON / Queryables 常用子集（落地页、`conformance`、`links`、`numberMatched`、单要素、`queryables`、Problem Details）；尚未实现 `datetime`、CQL2 `filter`、多 CRS（`bbox-crs`）、HTML 表示与 OpenAPI 描述。GeoServer 端互操作已实测通过（WFS / WMS / OGC API - Features，见 [docs/GEOSERVER.md](docs/GEOSERVER.md)）；QGIS 客户端尚未实测。
- GeoServer 发布时因业务几何为 SRID 0，图层以 `EPSG:3857` + `FORCE_DECLARED` 声明 SRS（米制坐标可直接出图/过滤，但并非真实 Web 墨卡托语义）；如需真实地理配准需为球场局部坐标定义正式 CRS。
- 矢量瓦片为自定义球场局部矩阵（非 OGC API - Tiles）；异步任务、3D 视图尚未实现；`/pitch-control` 返回 501。
- 前端仍为单页 `App.tsx`，Voronoi 读取旧接口 `/matches/:id/voronoi`（传球网络与事件瓦片已走要素集合/瓦片服务）；无图层管理/URL 状态。
- ETL 仅支持 StatsBomb；`TeamStyleService` 为固定阈值启发式，`confidence` 目前为常量 0.8。
- `scripts/setup_database.py/.ps1` 仅为废弃兼容入口；schema 唯一来源是 `backend/migrations` + `migrate.js`。
- 公网 demo 依赖外部平台账号（Render 等），仓库内已准备镜像与 `render.yaml`，部署步骤见 [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)。

**下一步（按投入产出排序）**

1. QGIS 客户端实测：在 QGIS 中添加自研 `/api/v1` 与 GeoServer WFS/OGC API 图层，并补充 SLD 样式与 GeoServer 代理部署。
2. 控域升级：全帧/步长采样、运动学权重、`control_timeline` 要素表；球队形态与 xT 网格。
3. 前端拆分（组件/样式/请求缓存）、图层管理器、deck.gl 时空回放。
4. CI（lint / build / 单测 / 真实 PostGIS 测试）。

## 数据致谢

数据来源为 **StatsBomb Open Data**（<https://github.com/statsbomb/open-data>），仅用于学习、研究与作品展示；StatsBomb 为其数据与标识的权利人。
