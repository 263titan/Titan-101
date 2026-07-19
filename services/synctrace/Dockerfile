# ─────────────────────────────────────────────────────────────────────────────
# SyncTrace — Centralized Logging & Trace Service
# Multi-stage: Node.js build + slim runtime.
# ─────────────────────────────────────────────────────────────────────────────
FROM node:22-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential python3 ca-certificates && \
    rm -rf /var/lib/apt/lists/*

# ── Stage 1: Install dependencies ────────────────────────────────────────────
FROM base AS deps
RUN npm install -g pnpm@10
WORKDIR /app
COPY package.json pnpm-lock.yaml .npmrc ./
COPY libs/common/package.json libs/common/
COPY services/synctrace/package.json services/synctrace/
RUN pnpm install --frozen-lockfile 2>/dev/null || pnpm install

# ── Stage 2: Build TypeScript ────────────────────────────────────────────────
FROM deps AS builder
COPY tsconfig.base.json ./
COPY libs/ libs/
COPY services/synctrace/ services/synctrace/
RUN npx tsc -p services/synctrace/tsconfig.json 2>/dev/null || \
    npx tsc -p tsconfig.json --outDir dist 2>/dev/null || true

# ── Stage 3: Slim runtime ────────────────────────────────────────────────────
FROM node:22-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates && \
    rm -rf /var/lib/apt/lists/*

RUN groupadd -r titan && useradd -r -g titan -m titan
WORKDIR /app

COPY --from=deps /app/node_modules /app/node_modules
COPY --from=builder /app/dist /app/dist
COPY --from=builder /app/services/synctrace /app/services/synctrace
COPY services/synctrace/package.json /app/services/synctrace/

ENV NODE_ENV=production
ENV SYNCTRACE_PORT=50070
ENV SYNCTRACE_HEALTH_PORT=60070
ENV SYNCTRACE_WS_PORT=50071
ENV SYNCTRACE_DATA_DIR=/var/titan/synctrace

VOLUME ["/var/titan/synctrace"]

EXPOSE 50070 60070 50071

USER titan

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD node -e "const net=require('net');const c=net.connect(60070,'127.0.0.1',()=>{c.end();process.exit(0)});c.on('error',()=>process.exit(1))"

CMD ["node", "dist/services/synctrace/src/index.js"]
