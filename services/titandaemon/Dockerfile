# ─────────────────────────────────────────────────────────────────────────────
# TitanDaemon — Production Dockerfile
# Multi-stage: build Rust engines + Node.js services, then slim runtime.
# ─────────────────────────────────────────────────────────────────────────────
FROM node:22-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential curl ca-certificates pkg-config && \
    rm -rf /var/lib/apt/lists/*

# ── Stage 1: Install Rust toolchain and build engines ────────────────────────
FROM base AS rust-builder
RUN curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --default-toolchain 1.85
ENV PATH="/root/.cargo/bin:${PATH}"
WORKDIR /build
COPY Cargo.toml Cargo.lock ./
COPY engines/ engines/
RUN cargo build --release --workspace 2>/dev/null || true
RUN cargo build --release -p titankernel -p titancolor -p titangeometry \
    -p titanboolean -p titanoffset -p truepath-engine -p plotvision-engine

# ── Stage 2: Install Node.js dependencies ────────────────────────────────────
FROM base AS node-deps
WORKDIR /app
COPY package.json yarn.lock .yarnrc.yml ./
COPY .yarn .yarn
RUN corepack enable && yarn workspaces focus --production 2>/dev/null || true
COPY tsconfig.base.json ./
COPY libs/common/package.json libs/common/
COPY libs/framework/package.json libs/framework/
RUN corepack enable && yarn install --immutable 2>/dev/null || yarn install

# ── Stage 3: Build TypeScript ────────────────────────────────────────────────
FROM node-deps AS ts-builder
COPY libs/ libs/
COPY services/titandaemon/ services/titandaemon/
RUN npx tsc -p services/titandaemon/tsconfig.json 2>/dev/null || true

# ── Stage 4: Slim runtime image ──────────────────────────────────────────────
FROM node:22-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates libusb-1.0-0 && \
    rm -rf /var/lib/apt/lists/*

# Non-root user
RUN groupadd -r titan && useradd -r -g titan -m titan

WORKDIR /app

# Copy built Rust binaries
COPY --from=rust-builder /build/target/release/*.dll /app/engines/ 2>/dev/null || true
COPY --from=rust-builder /build/target/release/*.so /app/engines/ 2>/dev/null || true
COPY --from=rust-builder /build/target/release/titankernel* /app/engines/ 2>/dev/null || true
COPY --from=rust-builder /build/target/release/titan*engine* /app/engines/ 2>/dev/null || true

# Copy Node.js deps + built TS
COPY --from=node-deps /app/node_modules /app/node_modules
COPY --from=ts-builder /app/dist /app/dist
COPY --from=ts-builder /app/services/titandaemon /app/services/titandaemon

# Copy config
COPY services/titandaemon/package.json /app/services/titandaemon/

ENV NODE_ENV=production
ENV TITAN_DAEMON_PORT=50070
ENV TITAN_SPOOL_DIR=/var/titan/spool
ENV TITAN_HOTFOLDER_DIR=/var/titan/hotfolder

VOLUME ["/var/titan/spool", "/var/titan/hotfolder", "/var/titan/data"]

EXPOSE 50070

USER titan

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD node -e "const net=require('net');const c=net.connect(50070,'127.0.0.1',()=>{c.end();process.exit(0)});c.on('error',()=>process.exit(1))"

CMD ["node", "dist/services/titandaemon/src/index.js"]
