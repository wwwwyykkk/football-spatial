# 部署与上线指南

本项目提供**单镜像生产部署**：一个 Docker 镜像同时包含

- React 构建产物（`frontend/dist`，由 Express 同源托管并处理 SPA fallback）
- Express API（`backend/dist`）
- 迁移脚本与 `migrations/*.sql`（容器启动前自动执行 `node scripts/migrate.js`，幂等）

因此线上只需要 **1 个 Web 服务 + 1 个支持 PostGIS 的 PostgreSQL**（如 Render Postgres、云数据库或自建 PostGIS）。

---

## 1. 镜像内容

`workspace/Dockerfile` 为三阶段构建（基础镜像 `node:20-alpine`）：

| 阶段 | 作用 |
|---|---|
| `frontend-build` | `npm ci && npm run build`，产出 `frontend/dist` |
| `backend-build` | `npm ci && npm run build`，产出 `backend/dist` |
| `runtime` | 只安装生产依赖（`npm ci --omit=dev`），复制后端 `dist`、`migrations`、`scripts`、`starter_map.json` 与前端 `dist` |

运行时环境变量：

| 变量 | 说明 |
|---|---|
| `DATABASE_URL` | **必填**，支持 PostGIS 的 PostgreSQL 连接串 |
| `PORT` | 监听端口，默认 `3000`（Render / Railway 会自动注入） |
| `USE_MOCK` | 默认 `false`；线上请保持 `false` |
| `NODE_ENV` | `production` |
| `CORS_ORIGIN` | 仅前后端分离部署时需要，指向前端域名 |

启动命令：

```sh
node scripts/migrate.js && node dist/index.js
```

- 前端同源托管逻辑在 `backend/src/app.ts`：当 `../../frontend/dist/index.html` 存在时启用静态托管与 SPA fallback，`/api/*` 仍走 API。
- `scripts/migrate.js` 是纯 JS，直接随镜像复制；它会按路径向上查找 `migrations/`，因此在镜像内 `/app/backend` 下可直接运行。

---

## 2. 方案 A：Render Blueprint（推荐）

仓库根目录的 `render.yaml` 已声明：

- Web Service `football-spatial`：`runtime: docker`、`plan: free`、`dockerfilePath: ./Dockerfile`、健康检查 `/api/v1/health`
- PostgreSQL `football-db`：`plan: free`，连接串自动注入 `DATABASE_URL`

### 步骤

1. 把代码推送到 GitHub（只推 `workspace/` 仓库内容即可，勿包含 `.env`、`football_data`、`node_modules`）。
2. 登录 [Render](https://render.com) → **New +** → **Blueprint** → 选择该仓库 → Apply。
   Render 会按 `render.yaml` 同时创建数据库与 Web 服务，并在首次构建后自动执行迁移。
3. 打开 `https://<service>.onrender.com/api/v1/health`，确认返回 `200` 且 `mockMode: false`。
4. 打开首页 `https://<service>.onrender.com/`，应看到前端页面。

### 写入种子数据

镜像启动时只建表，不含比赛数据；数据由本地 ETL 直接写入远端数据库（不要提交原始数据）。

1. 在 Render 的 `football-db` 页面复制 **External Database URL**。
2. 先触发一次 Web 服务部署（启动时已自动迁移），或在本地显式执行迁移：

   ```bash
   cd workspace/backend
   npm run migrate -- --database-url="postgresql://user:pass@host/dbname?sslmode=require"
   ```

3. 导入 1 场比赛作为 demo 数据（单场约 4,400 事件 / 6 万条位置，适合免费库容量）：

   ```bash
   cd workspace
   python python-etl/scripts/etl_statsbomb.py \
     --database-url "postgresql://user:pass@host/dbname?sslmode=require" \
     --data-dir football_data/statsbomb \
     --match-id 3869685
   ```

   需要更多比赛时把 `--match-id` 改为逗号分隔列表（如 `3869685,3869686`），注意免费数据库容量上限。

4. 刷新线上页面验证：比赛列表出现数据、事件瓦片（MVT）、Voronoi、传球网络可用。

### 注意事项

- **SSL**：Render 要求 SSL。`psycopg2`（本地 ETL）直接用 `sslmode=require` 即可；Node 端 `pg` 较新版本会把部分 `sslmode` 按校验 CA 处理，如报证书错误，把环境变量里的 `DATABASE_URL` 改成 `...?sslmode=no-verify`（仅 node-postgres 支持，本地 ETL 不要带该参数）。
- **免费实例**：免费 Web Service 闲置后会休眠，首次访问有冷启动；启动时会再跑一遍幂等迁移，属正常现象。免费 Postgres 容量与保留期限以 Render 控制台当前说明为准（免费库可能 30 天后过期）。
- **构建速度**：Render 使用境外网络，不依赖本地 Docker Hub 镜像源。

---

## 3. 方案 B：任意 VPS / Docker 主机

```bash
cd workspace
docker build -t football-gis-demo .

docker run -d --name football-gis -p 3000:3000 \
  -e DATABASE_URL="postgresql://user:pass@db-host:5432/football_gis?sslmode=require" \
  football-gis-demo
```

数据库可以是同机或远程 PostGIS 15+（需启用 `postgis` 扩展）。容器启动时会自动迁移；种子数据同样用上面的 ETL 命令写入。

### 本地验证镜像（Windows PowerShell）

```powershell
docker build -t football-gis-demo .

docker run --rm -p 3100:3000 `
  -e DATABASE_URL="postgresql://football:football_pwd@host.docker.internal:5432/football_gis" `
  football-gis-demo
```

另开终端检查：

```powershell
Invoke-WebRequest http://localhost:3100/api/v1/health -UseBasicParsing | Select-Object StatusCode
Invoke-WebRequest http://localhost:3100/ -UseBasicParsing | Select-Object StatusCode
Invoke-WebRequest "http://localhost:3100/api/v1/collections/events/tiles/0/0/0.mvt?match_id=3869685" -UseBasicParsing | Select-Object StatusCode, Headers
```

- `docker build` 无法直连 Docker Hub 时，可先拉镜像源再本地打 tag：

  ```powershell
  docker pull docker.m.daocloud.io/library/node:20-alpine
  docker tag docker.m.daocloud.io/library/node:20-alpine node:20-alpine
  ```

- `host.docker.internal` 在 Linux 上需额外 `--add-host=host.docker.internal:host-gateway`，或直接填宿主机内网 IP。

---

## 4. 方案 C：前后端分离（Vercel + 远程后端）

如果只想把前端放到 Vercel：

1. 后端按方案 A 或 B 部署，确保公网可访问 `https://<backend>/api/v1`。
2. Vercel 导入仓库，Root Directory 设为 `workspace/frontend`（`frontend/vercel.json` 已配置 `npm run build` / `dist`），环境变量设置
   `VITE_API_BASE_URL=https://<backend>/api/v1` 后重新部署。
3. 后端环境变量设置 `CORS_ORIGIN=https://<vercel-domain>`。

前端所有请求都走 `VITE_API_BASE_URL`（缺省 `/api/v1` 走同源），因此前后端分离不需要改代码。

---

## 5. 依赖锁定说明

`frontend/package-lock.json` 与 `backend/package-lock.json` 由 Node 20 自带的 npm 10 在 Linux 容器中生成，包含 Linux 平台的原生可选依赖（`@rollup/rollup-linux-x64-musl`、`@esbuild/linux-x64` 等）。

- 镜像内 `npm ci` 严格按 lockfile 安装，这是它能跨平台构建的前提。
- 若升级依赖，请在与运行时一致的环境中重新生成 lockfile（例如临时容器里执行 `npm install --package-lock-only`），否则可能在镜像构建时出现 `Cannot find module @rollup/rollup-linux-x64-musl` 之类的平台包缺失。注意不要在带有 Windows `node_modules` 的目录里生成 lockfile，否则 lockfile 会只包含 win32 平台包。

---

## 6. 上线后自检清单

- [ ] `GET /api/v1/health` 返回 `200`，`mockMode: false`
- [ ] `GET /` 返回前端页面，刷新任意路由不 404
- [ ] `GET /api/v1` 返回 OGC 落地页，`GET /api/v1/conformance` 返回 3 个一致性类
- [ ] `GET /api/v1/collections` 返回 6 个图层，且每个图层带 `self / items / queryables` 链接
- [ ] `GET /api/v1/collections/events/items?limit=2` 返回 `numberMatched`、`next` 链接与 `application/geo+json`
- [ ] `GET /api/v1/collections/events/queryables` 返回 JSON Schema（`application/schema+json`）
- [ ] `GET /api/v1/collections/events/tiles` 返回 TileJSON（`tilejson: 3.0.0`）
- [ ] `GET /api/v1/collections/events/tiles/0/0/0.mvt?match_id=<id>` 返回 `application/vnd.mapbox-vector-tile` 且非空
- [ ] 前端能选择比赛、打开事件瓦片、计算 Voronoi、展示传球网络
