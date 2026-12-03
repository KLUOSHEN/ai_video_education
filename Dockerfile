# syntax=docker/dockerfile:1
FROM node:20-bookworm-slim AS web-build

ARG NPM_REGISTRY=https://registry.npmmirror.com
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY package.json package-lock.json ./
RUN sed -i "s|https://registry.npmjs.org|${NPM_REGISTRY}|g" package-lock.json \
    && npm ci --no-audit --no-fund --registry="${NPM_REGISTRY}"
COPY app ./app
COPY components ./components
COPY public ./public
COPY next.config.mjs postcss.config.mjs tsconfig.json ./
RUN npm run build

# 预拉取 1,087 张 OpenMoji CC-BY-SA-4.0 中英双语矢量图进镜像种子层（失败不阻断构建）
COPY scripts/sync-openmoji-bank.mjs ./scripts/sync-openmoji-bank.mjs
RUN APP_STORAGE_DIR=/app/seed-storage node scripts/sync-openmoji-bank.mjs || mkdir -p /app/seed-storage/visual-bank

FROM node:20-bookworm-slim AS runtime

LABEL org.opencontainers.image.source="https://github.com/KLUOSHEN/ai_video_education"
LABEL org.opencontainers.image.licenses="Apache-2.0"

ENV NODE_ENV=production \
    PORT=3000 \
    TRUST_PROXY=1 \
    RATE_LIMIT_MAX=300 \
    APP_DATA_DIR=/app/data \
    APP_STORAGE_DIR=/app/storage \
    APP_EXPORTS_DIR=/app/exports

WORKDIR /app
COPY --chown=node:node server.js motion-schema.js edge-tts.js qwen-image.js web-search.js canvas-sandbox.js visual-asset-rag.js rag.js workflow.js ./
COPY --chown=node:node package.json ./
COPY --chown=node:node scripts/docker-start.mjs scripts/sync-openmoji-bank.mjs ./scripts/
COPY --chown=node:node assets ./assets
COPY --chown=node:node lucide-unify.js mdrender.js skilltree-data.js vortex.js ./
COPY --chown=node:node *.html ./
COPY --chown=node:node skill/index.html ./skill/
COPY --chown=node:node skilltree-app/generate.html skilltree-app/lucide-unify.js skilltree-app/skilltree-data.js skilltree-app/skilltree.html ./skilltree-app/
COPY --chown=node:node shu/icon.svg shu/index.html shu/lucide-unify.js shu/manifest.json shu/skilltree-data.js shu/sw.js shu/专升本高数技能树.html ./shu/
COPY --chown=node:node mouse-controlled-gecko/fostindex.html ./mouse-controlled-gecko/
COPY --chown=node:node data/rag-index.json data/rag-index.vectors.bin ./seed-data/
COPY --chown=node:node --from=web-build /app/out ./out
COPY --chown=node:node --from=web-build /app/seed-storage ./seed-storage

RUN mkdir -p /app/data /app/storage /app/exports

# Note: Sealos App Launchpad mounts fresh PVCs as root:root (0755) without exposing fsGroup,
# so keeping default container user avoids EACCES when seeding /app/data and /app/storage.
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/v1/health').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"

CMD ["sh", "-c", "node scripts/docker-start.mjs && exec node server.js"]
