# TruePath™ Engine

> Cut path optimization algorithms — blade compensation, corner smoothing, sequencing (Rust).

## Overview

TruePath Engine is the algorithmic core behind Titan's contour cutting quality. It receives raw vector paths and applies a precise chain of transformations to produce machine-ready cut data: blade offset compensation for drag-knife cutters, corner smoothing arcs, overcut additions, optimal cut sequencing, and weeding aid generation.

## Algorithm Pipeline

1. **Path Normalisation** — Close open contours, remove duplicates, resolve self-intersections
2. **Blade Offset Compensation** — Offset paths by the blade's physical offset from the tool center
3. **Corner Smoothing** — Replace sharp corners with smooth arcs matching blade dynamics
4. **Overcut Injection** — Add micro-overcuts at path endpoints for clean vinyl release
5. **Cut Sequencing** — Travelling salesman heuristic for minimal head travel between paths
6. **Perforations** — Convert solid lines to dashed sequences per material settings
7. **Export Serialisation** — Serialize to HPGL/2, GPGL, or Titan's binary cut format

### Languages & Build

<a href="https://www.rust-lang.org">![Rust](https://img.shields.io/badge/Rust-000000?style=for-the-badge&logo=rust&logoColor=white)</a>

### Tools

<a href="https://nx.dev">![Nx](https://img.shields.io/badge/Nx-ACB6C2?style=for-the-badge&logo=nx&logoColor=white)</a>

## Building

```bash
pnpm nx build truepath-engine
pnpm nx test truepath-engine
```
