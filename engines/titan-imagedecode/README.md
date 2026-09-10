# Titan Image Decode

> Memory-mapped lazy image decoding for grand-format artwork ingestion.

## Overview

`engines/titan-imagedecode` is a Rust crate decoding large (grand-format) artwork images **lazily** using `memmap2`. It probes metadata without decoding, renders low-res thumbnails instantly, and decodes only the tiles the viewport needs with a LOD-priority LRU cache.

## Algorithmic Scope

Four-stage architecture:
1. **Header probe (<5ms)** — mmap + parse metadata, zero pixel decode, any file size.
2. **Low-res thumbnail** — downsampled preview for instant visual feedback.
3. **On-demand tile decode** — decode only the 512×512 region the viewport needs.
4. **LOD-priority LRU cache** — cache keeps overview tiles across zoom/pan.

## Public API Surface

- `probe_artwork(file_path) -> Result<ArtworkInfo, String>` — TIFF (via `bigtiff_reader`) then generic fallback.
- `decode_thumbnail(file_path, max_dim) -> Result<ThumbnailResult, String>`.
- `tile_engine`: `LazyTileReader`, `DecodedTile`, `TileKey`, `TILE_SIZE` (512), `tile_rows`/`tile_cols`.
- `lru_cache::LodPriorityLruCache` (default capacity 256).

## Memory & Threading Safety

- `memmap2` mappings shared read-only; tile cache guarded by a global `RwLock`.
- Tile decode is self-contained per region; parallel viewport fills are caller-driven.

## Benchmarks & Testing

```bash
cargo test -p titan-imagedecode
cargo clippy -p titan-imagedecode -- -D warnings
```

## Status

Implemented and available for PlotSync grand-format import workflows.