# Scripts

Build, development, and release automation scripts.

## Structure

```
scripts/
├── build/    # Production build helpers
├── dev/      # Local development environment setup
└── release/  # Release automation (versioning, changelogs, tagging)
```

## Common Scripts

```bash
# Set up a complete local dev environment
./scripts/dev/setup.sh

# Start all services for local development
./scripts/dev/start-services.sh

# Build all desktop apps for all platforms
./scripts/build/build-all-platforms.sh

# Cut a new release
./scripts/release/cut-release.sh --version=1.2.0
```
