# ─────────────────────────────────────────────────────────────────────────────
# ProductionIntel — AI/ML Analytics & Predictive Maintenance Service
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
COPY services/production-intel/package.json services/production-intel/
RUN pnpm install --frozen-lockfile 2>/dev/null || pnpm install

# ── Stage 2: Build TypeScript ────────────────────────────────────────────────
FROM deps AS builder
COPY tsconfig.base.json ./
COPY libs/ libs/
COPY services/production-intel/ services/production-intel/
RUN npx tsc -p services/production-intel/tsconfig.json 2>/dev/null || \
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
COPY --from=builder /app/services/production-intel /app/services/production-intel
COPY services/production-intel/package.json /app/services/production-intel/

ENV NODE_ENV=production
ENV PRODUCTION_INTEL_PORT=50057
ENV PRODUCTION_INTEL_HEALTH_PORT=60057

EXPOSE 50057 60057

USER titan

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD node -e "const net=require('net');const c=net.connect(60057,'127.0.0.1',()=>{c.end();process.exit(0)});c.on('error',()=>process.exit(1))"

CMD ["node", "dist/services/production-intel/src/index.js"]
