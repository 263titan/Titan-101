# ADR-003: Desktop Application Framework (Electron)

- **Status:** Accepted
- **Date:** 2024-01-25
- **Authors:** Titan Architecture Team

## Context

Titan's desktop apps (PlotSync, PrintSync, FontSync, Launcher, Production Manager) need a cross-platform desktop framework. Options evaluated:

1. **Electron** (Chromium + Node.js)
2. **Tauri** (WebView + Rust)
3. **Qt** (C++ native UI)
4. **WPF / WinForms** (Windows-only)

## Decision

Use **Electron** with React + TypeScript for all Titan desktop applications.

## Rationale

- **React ecosystem:** Titan's `libs/ui` design system is React-based. Electron allows sharing components between desktop and future web interfaces without abstraction layers.
- **Node.js native:** Electron's main process runs Node.js, making N-API integration with Titan's Rust and C++ engines straightforward and well-documented.
- **Cross-platform:** Windows, macOS, and Linux from one codebase. This is non-negotiable for Titan's market.
- **Team familiarity:** TypeScript + React is the team's primary expertise. Electron minimises the new-technology surface area.
- **Ecosystem maturity:** electron-builder, electron-forge, and auto-updater tooling are battle-tested for distribution and updates.

### Why not Tauri?

Tauri was seriously evaluated. Its advantages (smaller bundle, Rust core, lower memory) are real. However:
- Tauri's WebView-based rendering has inconsistencies across platforms (especially Windows WebView2 vs macOS WKWebView) that would affect PlotSync's canvas rendering
- N-API integration with Titan's Rust engines would require an additional abstraction layer through Tauri's IPC
- Tauri's tooling ecosystem is less mature for complex Electron use cases (custom protocols, deep OS integration)

### Why not Qt?

Qt would require C++ for all UI code, requiring the entire UI team to shift language. It also doesn't share code with any web/mobile components.

## Consequences

### Positive
- Shared design system between desktop and web portal
- Large Electron ecosystem (electron-builder, spectron for testing)
- Straightforward N-API integration for Rust/C++ engines

### Negative
- Larger installation size than native alternatives
- Higher memory usage than Tauri or native
- Chromium security updates require regular Electron version bumps
