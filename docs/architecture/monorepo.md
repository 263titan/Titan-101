# Monorepo Architecture

## Why a Monorepo?

Titan's platform spans 21 apps (10 substantial), 11 services, 9 engines (8 Rust + 1 C++), 6 authorities, 6 libs, and 2 SDKs — 57 packages total. A monorepo enforces code sharing, atomic changes, and consistent tooling — avoiding the version drift and duplication that plague multi-repo architectures.

### Benefits

- **Code Reuse:** `libs/ui`, `libs/common`, `libs/networking`, and `libs/database` are shared once and versioned together. No NPM packages to publish for internal consumption.
- **Atomic Changes:** A breaking change to a gRPC proto definition, shared type, or design system component can be updated across all consumers in a single pull request.
- **Consistent Tooling:** One `package.json` workspace, one `tsconfig`, one lint config, one test runner configuration — for all TypeScript projects.
- **Dependency Graph Visibility:** Nx builds an explicit dependency graph. `pnpm nx graph` shows exactly what depends on what.
- **Selective CI:** Nx's `affected` commands mean CI only rebuilds and retests what changed — keeping pipelines fast as the repo grows.

## Nx Workspace Configuration

Titan uses [Nx](https://nx.dev) as the monorepo build system.

### Workspace Layout

Workspace globs define project locations:

| Glob | Contents |
|---|---|
| `apps/*` | Desktop and mobile applications |
| `services/*` | Backend / cloud services |
| `engines/*` | Rust and C++ computation engines |
| `authorities/*` | Validation authorities |
| `libs/*` | Shared TypeScript libraries |
| `sdk/*` | Public SDK packages |
| `tests/*` | Integration and e2e test projects |

A `.npmrc` at the workspace root configures hoisting for compatibility:

```ini
shamefully-hoist=true
strict-peer-dependencies=false
```

### Key Commands

```bash
# Show what's affected by current changes
pnpm nx affected:graph

# Build only affected projects
pnpm nx affected --target=build

# Run all tests
pnpm nx run-many --target=test --all

# Visualize the dependency graph
pnpm nx graph
```

### Project Tags

Projects are tagged for constraint enforcement:

```json
// project.json example
{
  "tags": ["scope:app", "type:electron", "layer:ui"]
}
```

Tag taxonomy:
- `scope:app` / `scope:service` / `scope:engine` / `scope:authority` / `scope:lib`
- `layer:ui` / `layer:service` / `layer:engine`
- `type:electron` / `type:node` / `type:rust` / `type:cpp` / `type:react-native`

### Dependency Constraints

Enforced via `nx.json` `depConstraints`:

| Source tag | Allowed dependencies |
|---|---|
| `scope:app` | `scope:lib`, `scope:service` (via IPC — not direct import) |
| `scope:service` | `scope:lib`, `scope:engine`, `scope:authority` |
| `scope:engine` | No Titan dependencies (self-contained) |
| `scope:authority` | `scope:engine`, `scope:lib` |
| `scope:lib` | Other `scope:lib` (only downward — no circular deps) |
