# AI Engine

> On-device AI inference runtime (ONNX Runtime) for cut-path optimization, intent recognition, and material classification.

## Overview

`engines/ai-engine` is a Rust crate exposing an on-device inference runtime built on **ONNX Runtime (`ort` v2)** with **`ndarray`** tensors. Models are loaded from raw bytes on demand; no model hosting is performed by this crate.

## Algorithmic Scope

- **Cut Path Optimization** — AI-assisted ordering/prioritization of cut operations.
- **Intent Recognition** — classify user actions/gestures to drive workflow hints.
- **Material Classification** — identify substrate/material from features.
- Lazy-init pattern: ORT global environment configured once via `AIEngine::new()`; inference sessions created per loaded model with intra-thread parallelism (default 4) and `GraphOptimizationLevel::Level3`.

## Public API Surface

- `AIEngine::new()` — initialize engine + ORT environment (call once at startup).
- `AIEngine::load_model_from_memory(&model_bytes) -> ort::Result<AIModel>` — commit an ONNX model for inference.

## Memory & Threading Safety

- Engine configuration is read-only after construction; models own their sessions. No global mutable state in the Rust API.
- Thread safety follows `ort`'s `Session` ownership model (a model is used from one worker or externally synchronized).

## Benchmarks & Testing

```bash
cargo test -p ai-engine
cargo bench -p ai-engine     # if benchmark targets are configured
```

Prebuilt N-API artifacts live in `build/*.node` (darwin-x64/arm64, win32-x64) for JS-side loading; the crate itself is invoked from Rust.

## Status

Implemented (inference substrate). Shipping model artifacts and integration wiring are roadmap items — see [`docs/TODOS.md`](../../docs/TODOS.md).