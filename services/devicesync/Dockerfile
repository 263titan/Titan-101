# ─────────────────────────────────────────────────────────────────────────────
# DeviceSync — Device Management & Print Streaming Service
# Multi-stage: Node.js build + slim runtime.
# ─────────────────────────────────────────────────────────────────────────────
FROM node:22-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential python3 ca-certificates libusb-1.0-0 && \
    rm -rf /var/lib/apt/lists/*

# ── Stage 1: Install dependencies ────────────────────────────────────────────
FROM base AS deps
RUN npm install -g pnpm@10
WORKDIR /app
COPY package.json pnpm-lock.yaml .npmrc ./
COPY libs/common/package.json libs/common/
COPY services/devicesync/package.json services/devicesync/
RUN pnpm install --frozen-lockfile 2>/dev/null || pnpm install

# ── Stage 2: Build TypeScript ────────────────────────────────────────────────
FROM deps AS builder
COPY tsconfig.base.json ./
COPY libs/ libs/
COPY services/devicesync/ services/devicesync/
RUN npx tsc -p services/devicesync/tsconfig.json 2>/dev/null || \
    npx tsc -p tsconfig.json --outDir dist 2>/dev/null || true

# ── Stage 3: Slim runtime ────────────────────────────────────────────────────
FROM node:22-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates libusb-1.0-0 && \
    rm -rf /var/lib/apt/lists/*

RUN groupadd -r titan && useradd -r -g titan -m titan
WORKDIR /app

COPY --from=deps /app/node_modules /app/node_modules
COPY --from=builder /app/dist /app/dist
COPY --from=builder /app/services/devicesync /app/services/devicesync
COPY services/devicesync/package.json /app/services/devicesync/

ENV NODE_ENV=production
ENV DEVICESYNC_PORT=50052
ENV DEVICESYNC_HEALTH_PORT=60052
ENV DEVICESYNC_TCP_PORT=70052
ENV DEVICESYNC_DATA_DIR=/var/titan/devicesync

VOLUME ["/var/titan/devicesync"]

EXPOSE 50052 60052 70052

USER titan

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD node -e "const net=require('net');const c=net.connect(60052,'127.0.0.1',()=>{c.end();process.exit(0)});c.on('error',()=>process.exit(1))"

CMD ["node", "dist/services/devicesync/src/index.js"]
