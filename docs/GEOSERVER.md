# GeoServer 互操作发布

本项目有两种 GIS 要素服务出口，共用同一个 PostGIS 空间事实来源：

| 出口 | 说明 | 入口 |
|---|---|---|
| 自研 OGC API - Features | 与应用同源部署（`/api/v1`），前端直接使用 | 见 [README](../README.md) |
| GeoServer 2.28 | 通过 REST API 把 PostGIS 图层发布为标准 WFS 2.0 / WMS 1.1.1 / OGC API - Features 服务，验证空间数据可被成熟 GIS 平台消费 | `http://localhost:8080/geoserver` |

> GeoServer 只用于**互操作验证与标准服务发布**，不替代后端 API；前端仍走 `/api/v1`。

## 1. 启动 GeoServer

```bash
cd workspace
docker compose -f docker-compose.geoserver.yml up -d
```

- 镜像：`docker.osgeo.org/geoserver:2.28.6.1`（官方镜像，约 1.5 GB）
- 账号：`admin` / `geoserver`（由 `GEOSERVER_ADMIN_PASSWORD` 设置）
- 数据目录：命名卷 `football-geoserver-data` → 容器 `/opt/geoserver_data`
- 扩展：`INSTALL_EXTENSIONS=true` + `STABLE_EXTENSIONS=ogcapi-features`，首次启动时从 GeoServer 官方扩展仓库下载并安装 OGC API - Features 模块
- 容器通过 `host.docker.internal:5432` 访问本机 PostgreSQL（`football-gis-db`，库 `football_gis`）

## 2. 自动发布图层并验证

```bash
cd workspace
python geoserver/setup_geoserver.py
```

脚本为幂等操作（重复运行会更新配置），通过 GeoServer REST API 完成：

1. 创建工作区 `football`
2. 创建 PostGIS datastore `football_gis`（`dbtype=postgis`，连接 `football_gis`）
3. 发布 6 个要素图层（`FORCE_DECLARED` 声明 SRS 为 `EPSG:3857`，原因见第 4 节）

| 图层 | 标题 | 来源表 |
|---|---|---|
| `football:pitch` | 球场 | `pitch` |
| `football:events` | 比赛事件 | `events` |
| `football:voronoi_cells` | Voronoi 单元 | `voronoi_cells` |
| `football:pass_network_nodes` | 传球网络节点 | `pass_network_nodes` |
| `football:pass_network_edges` | 传球网络边 | `pass_network_edges` |
| `football:player_positions` | 球员位置 | `player_positions` |

4. 自动执行互操作验证（也可只跑验证：`python geoserver/setup_geoserver.py --verify-only`）

实测输出（本地库 24 场世界杯数据）：

```text
[PASS] WFS GetCapabilities: HTTP 200, 96429 bytes
[PASS] WFS GetFeature(football:events, CQL match_id=3869685): HTTP 200, features=3, matched=4407, geometry=Point
[PASS] WMS GetMap(football:voronoi_cells): HTTP 200, type=image/png, bytes=28916
[PASS] WMS GetMap(football:pitch): HTTP 200, type=image/png, bytes=2802
[PASS] GeoServer OGC API - Features: HTTP 200, collections=6
GeoServer 互操作验证通过
```

> `voronoi_cells` 的 WMS 出图需先通过后端计算过 Voronoi（本地开发库已有数据，例如 `/api/v1/matches/3869685/spatial-metrics` 会物化 20 帧 Voronoi 单元）。

## 3. 手动验证地址

均需 HTTP Basic 认证 `admin:geoserver`（浏览器访问会弹窗）：

| 服务 | 请求 |
|---|---|
| WFS 2.0 Capabilities | `http://localhost:8080/geoserver/wfs?service=WFS&version=2.0.0&request=GetCapabilities` |
| WFS GetFeature（CQL 属性过滤 + GeoJSON） | `http://localhost:8080/geoserver/wfs?service=WFS&version=2.0.0&request=GetFeature&typeNames=football:events&outputFormat=application/json&count=3&CQL_FILTER=match_id=3869685` |
| WMS GetMap（Voronoi 单元 PNG） | `http://localhost:8080/geoserver/wms?service=WMS&version=1.1.1&request=GetMap&layers=football:voronoi_cells&bbox=0,0,120,80&width=480&height=320&srs=EPSG:3857&format=image/png&transparent=true&CQL_FILTER=match_id=3869685` |
| GeoServer OGC API - Features 集合 | `http://localhost:8080/geoserver/ogc/features/v1/collections?f=json` |
| GeoServer OGC API - Features 要素 | `http://localhost:8080/geoserver/ogc/features/v1/collections/football:voronoi_cells/items?limit=2&f=application/geo%2Bjson` |

GeoServer 的 OGC API - Features 实测返回：

- `/collections`：6 个 `football:*` 集合，支持 `f=json / yaml / html` 多表现
- `/collections/football:voronoi_cells/items?limit=2&f=application/geo+json`：`200`，`application/geo+json`，`numberMatched=1558`、`numberReturned=2`

## 4. 关于 SRID 0 与声明 SRS

本系统全部业务几何列统一 `SRID 0`（120×80 米球场局部坐标），而 GeoServer 发布图层时必须有声明 SRS。脚本因此把图层配置为：

```json
{ "srs": "EPSG:3857", "projectionPolicy": "FORCE_DECLARED" }
```

含义与影响：

- GeoServer 不做重投影，`bbox=0,0,120,80` 直接按米制读取，WMS/WFS 可正常渲染和过滤；
- GeoServer 的 OGC API - Features 在输出 CRS84 范围时会把 0–120 当作 EPSG:3857 米换算成约 `0.0011°` 的 bbox（数值正确但语义上并非真实经纬度）；
- 如需真实地理配准，应给球场局部坐标定义正式 CRS（例如自定义本地工程坐标系）并在发布时声明，而不是使用 `EPSG:3857`。

## 5. 停止与清理

```bash
docker compose -f docker-compose.geoserver.yml down          # 停止并删除容器
docker volume rm football-geoserver-data                     # 可选：清空 GeoServer 配置卷
```
