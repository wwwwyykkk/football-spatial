# FootballGIS 生产镜像：前端静态构建 + 后端 API + PostGIS 迁移，单服务同源部署
# 构建上下文为 workspace/，见 .dockerignore

# ---------- Stage 1: frontend build ----------
FROM node:20-alpine AS frontend-build
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# ---------- Stage 2: backend build ----------
FROM node:20-alpine AS backend-build
WORKDIR /app/backend
COPY backend/package*.json ./
RUN npm ci
COPY backend/ ./
RUN npm run build

# ---------- Stage 3: runtime ----------
FROM node:20-alpine AS runtime
WORKDIR /app/backend
ENV NODE_ENV=production \
    PORT=3000 \
    USE_MOCK=false

COPY backend/package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=backend-build /app/backend/dist ./dist
COPY backend/migrations ./migrations
COPY backend/scripts ./scripts
COPY starter_map.json /app/starter_map.json
COPY --from=frontend-build /app/frontend/dist /app/frontend/dist

EXPOSE 3000

# 启动前自动执行幂等迁移，再启动同源托管前端与 API 的 Express 服务
CMD ["sh", "-c", "node scripts/migrate.js && node dist/index.js"]
