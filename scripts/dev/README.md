# Development Scripts

## setup.sh
Bootstraps a fresh development environment:
- Checks prerequisites (Node, pnpm, Nx, Rust, CMake)
- Installs npm dependencies (`pnpm install`)
- Builds all Rust engines
- Starts Docker services (PostgreSQL, Redis)
- Generates development SSL certificates for Cert Authority

```bash
./scripts/dev/setup.sh
```

## start-services.sh
Starts all Titan background services in development mode:
- TitanDaemon, DeviceSync, SyncTrace, TitanFlow, FontSrv

```bash
./scripts/dev/start-services.sh
```

## docker-compose.dev.yml
Docker Compose file providing development infrastructure:
- PostgreSQL 16 (port 5432)
- Redis 7 (port 6379)
- ClickHouse (port 8123, for production-intel dev)
