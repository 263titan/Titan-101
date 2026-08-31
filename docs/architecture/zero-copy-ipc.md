# Zero-Copy mmap Ring-Buffer IPC — RFC

**Status:** Draft (Phase 0 in progress)
**Owner:** PrintSync / TitanEngine-Bridge
**Related code:**

- `engines/titan-engine-bridge/src/lib.rs` — N-API bridge; buffer pool at `:1745-1816`, `screenBufferTitanAuto` at `:1610`, `BUFFER_POOL` at `:1745`.
- `apps/titan-printsync/src/main/pipeline.ts` — base64 encode at `:307`, decode (`base64ToBuffer`) at `:152-153` + `:463`.
- `apps/titan-printsync/src/main/renderPipeline.ts` — `ByhxNetworkSpooler.buildFrame` at `:730-758`.

---

## 1. Problem Statement

The highest-cost data path in the screening pipeline today is the **AUTO raster path**:

1. Rust produces a raster `Vec<u8>` (owned by the addon).
2. It is base64-**encoded** to a string (`pipeline.ts:307`) — ~33% memory bloat and a full copy.
3. It crosses the V8 boundary as a JS string, then is base64-**decoded** (`pipeline.ts:152-153`, `:463`) — a second full copy.
4. `ByhxNetworkSpooler.buildFrame` (`renderPipeline.ts:730-758`) copies the decoded payload into a fresh frame buffer (third copy) and recomputes an XOR checksum before writing to the socket.

Total: **three copies** plus a serialization round-trip, plus V8/GC pressure and napi tax per stage call.

This RFC replaces that path with a **zero-copy, lockless, memory-mapped ring buffer** whose slot format is **BYHX-frame aligned**, so `ByhxNetworkSpooler` can push the underlying mmap slots straight to the socket with no reallocation and no repack.

---

## 2. Goals / Non-Goals

### Goals

- Eliminate the base64 encode/decode cycle in the AUTO path (root-cause fix).
- Eliminate the `buildFrame` repack by making slots already frame-formatted.
- Non-blocking lockless producer/consumer handoff with backpressure on the engine thread only.
- Keep the V8 main thread lock-free; no `Mutex`/`Condvar` on the hot path.
- Add telemetry for cursor lag, occupancy %, and throughput.

### Non-Goals (Phase 0)

- Not multi-process (deferred to Phase 2).
- Not replacing the existing `Vec<u8>` pool (`BUFFER_POOL`) — that stays as the legacy path.
- Not the thermal/acoustic/GPU frontiers.

---

## 3. Design Overview

A single shared, memory-mapped ring whose cursor bookkeeping lives in a **64-byte, cache-line-aligned header** immediately before the data region.

- **Producer** = Rust engine thread (screening writes slots).
- **Consumer** = V8 main thread (JS reads slots, pushes frames to the spooler).

```
 mmap region (page-granular):
 ┌───────────────────────────────────────────────────────────────┐
 │ RingHeader (64 B, cache-line aligned)                          │
 │   magic u64 │ version u32 │ slot_len u32 │ capacity u32         │
 │   flags u32 │ rsvd u32 → pad to 32                             │
 │   seq  AtomicU32 (cache line 0)                                │
 │   wp   AtomicU64 (cache line 1)                                │
 │   rp   AtomicU64 (cache line 2)                                │
 │   rsvd AtomicU64 (cache line 3)  → total 64 B                  │
 ├───────────────────────────────────────────────────────────────┤
 │ Slot[0]   BYHX frame (mixed/write/read)                        │
 │ Slot[1]   ...                                                   │
 │ Slot[n-1] ...                                                   │
 └───────────────────────────────────────────────────────────────┘
```

### Atomic / ordering contract

- Producers advance `wp` with `Release`; consumers advance `rp` with `Release`.
- Consumers read `wp` with `Acquire`; producers read `rp` with `Acquire`.
- `seq` increments per committed slot (wraps) and is used for **ABA-safety** on wrap detection and to detect genuinely-new slots after a full ring recycle.
- Each cursor lives on its own cache line (header split 16 B / 16 B / 16 B / 16 B) so producer and consumer writes never **false-share**.

### Backpressure

- The consumer never blocks (poll or events). The **engine thread** blocks (spins on `WaitOnAddress` on Windows, `futex` on Linux) when the ring is full and the caller requested blocking semantics.

---

## 4. Slot Format — BYHX Zero-Repack Alignment

A slot is **exactly** the wire-format frame so `ByhxNetworkSpooler` can hand the mmap bytes to the socket verbatim.

| Offset | Size | Field | Notes |
|---:|---:|---|---|
| 0 | 1 | STX | `0x02` |
| 1 | 1 | command | `0x01` Data / `0x10` JobStart / `0x11` JobEnd |
| 2 | 2 | sequence | u16 LE (`wp`-derived) |
| 4 | 4 | payloadLen | u32 LE |
| 8 | 1 | channelId | |
| 9 | 1 | resolution flags | `0x01` <1200 dpi / `0x02` ≥1200 dpi |
| 10 | 2 | passNumber | u16 LE |
| 12 | 4 | reserved | zero |
| 16 | payloadLen | payload | interleaved 2-bit screening levels |
| 16+len | 1 | checksum | XOR of header(16) XOR payload |

This mirrors `renderPipeline.ts:730-758` **offset-for-offset**, so the consumer's socket write is a single contiguous read of the slot. `ByhxNetworkSpooler` becomes a pure byte-forwarding loop with no copy.

> Note: the XOR checksum is a **single-thread** computation today (main-thread-only in `buildFrame`). Under the ring, checksum computation moves onto the **engine (producer) thread**, which owns the payload — a deliberate TBH follows to move it off the V8 main thread.

---

## 5. Phase 0 — Primitive & N-API External View (IN PROGRESS)

### 5.1 `OsMmapHandle` — OS-specific mapping wrapper

Dependency-free (uses raw extern FFI only; the monorepo is network-gated and `Cargo.lock` has **no** `windows-sys`/`libc`/`memmap2`):

- **Windows:** `CreateFileMappingW` (with `INVALID_HANDLE_VALUE` + `PAGE_READWRITE` for anonymous shared memory) + `MapViewOfFile` (`FILE_MAP_ALL_ACCESS`); name via UTF-16. Cleanup: `UnmapViewOfFile` + `CloseHandle`.
- **POSIX:** `shm_open` + `ftruncate` + `mmap` (`PROT_READ|PROT_WRITE`, `MAP_SHARED`); cleanup `munmap` + `shm_unlink`.
- Exposes `as_ptr()`, `len()`, and a `Drop` that unmaps/maps/unlinks.

### 5.2 `RingBufferMmap`

- Allocates `RingHeader` + `capacity` slots, page-aligned.
- `try_write(&[u8]) -> Result<usize, RingFull>` — copy into a free slot, `Release` store `wp`, bump `seq`.
- `try_read() -> Option<&[u8]>` — snapshot the oldest unread slot.
- `acquire_read() -> ReadGuard` / `commit_read()` — hold a borrow, then advance `rp` `Release`.
- `wait_full(blocking)` — engine-side backpressure (spin `WaitOnAddress`/`futex`).
- Cursor helpers: `head()`, `tail()`, `occupancy()`, `available_contiguous()`.
- **Alignment guarantee:** header base is 64 B aligned; each cursor on its own cache line.

### 5.3 N-API external view (`titan-engine-bridge`)

Using `napi::bindgen_prelude::BufferSlice::from_external` (napi 3.10.5, `buffer.rs:115`):

```rust
#[napi]
pub fn ring_view(env: &Env, name: String, len: u32) -> Result<BufferSlice> {
    // locate the ring, hand a zero-copy &mut [u8] slice over the ring data region
    unsafe {
        BufferSlice::from_external(
            env,
            ring.base_ptr(),
            len as usize,
            ring_registry_entry_id, // drop token -> no-op finalize (region is long-lived)
            noop_finalize,
        )
    }
}
```

**Lifetime guarantee:** because the mmap region is **long-lived for the process** (owned by a static registry, never freed while the entry is alive), the `finalize_callback` is a **no-op**. There is no risk of a dangling pointer — the region outlives every JS `Buffer`. JS-side writes to the view land directly in the shared memory (writer-permission contract from the consumer side).

Also expose:
- `ring_create(name, capacity_slots, slot_len) -> RingInfo`
- `ring_open(name) -> RingInfo`
- `ring_write(name, data: &[u8] | Buffer) -> u32` (producer path)
- `ring_read(name) -> Option<BufferSlice>` (consumer zero-copy)
- `ring_commit(name)` (advance consumer cursor)
- `ring_stats(name) -> RingBufferStats`
- `ring_destroy(name)`

### 5.4 Unit tests (Phase 0)

1. Producer/consumer single-slot round-trip.
2. Multi-slot round-trip with wrap-around (fill a ring smaller than the producer batch to force wrap).
3. Atomic ordering: concurrent producer/consumer threads on the same ring — no lost slots, no torn reads (validated by checksum).
4. Header alignment: assert `RingHeader` base is 64 B aligned and cursors on distinct cache lines.
5. Backpressure: blocking mode returns only when a slot frees.
6. Checksum recomputation on the producer side matches `buildFrame` XOR semantics.

---

## 6. Phase 1 — AUTO Path Rewiring & Telemetry

1. Replace `base64ToBuffer`/`toString('base64')` in `pipeline.ts:152-153,307,463` with ring-slot writes; producer writes frame-formatted slots directly (already checksummed).
2. Rework `ByhxNetworkSpooler.writeTile` to forward mmap slots to the socket verbatim (drop the `buildFrame` repack).
3. `RingBufferStats` alongside `BufferPoolStats`:
   - cursor lag (`wp - rp`)
   - ring occupancy %
   - write throughput MB/s (sliding window)
   - blocking wait counts (backpressure events)
4. Benchmark 32 MB raster pass: base64 path vs mmap-slot path — target: eliminate ≥ 2 copies and the 33% base64 bloat.

---

## 7. Phase 2 — Multi-Process Isolation (Future)

- Extend the shared ring to run `titan-rip` / `titanrippen` as isolated **standalone background daemons** (separate process), communicating over the same mmap ring (`shm_open` name / `CreateFileMappingW` name shared across processes).
- Cursor protocol unchanged — atomics work cross-process on shared memory.
- Add `O_NONBLOCK`/named-pipe handshake for daemon lifecycle and reconnection.

---

## 8. Known Risks & Follow-ups

- **Electron note:** `BufferSlice::from_external` falls back to `napi_create_buffer_copy` on runtimes without external-buffer support; verify desktop Electron target still benefits (or keep the direct-mmap pointer path when supported).
- **Main-thread checksum:** moving XOR checksum to the producer thread is required for true off-main-thread push (documented in §4). Do this in Phase 1 alongside the spooler rewrite; do **not** alter `renderPipeline.ts` until the spooler handoff lands, since that is currently untestable hardware code.
- **napi4 / external buffers:** requires `napi4` runtime support for cross-thread buffer GC; if production Node lacks napi4, the long-lived-region no-op-finalize design is unaffected (region never freed).

---

## 9. Task Checklist

### Phase 0 (done)
- [x] Persist this RFC
- [x] `OsMmapHandle` (Win `CreateFileMappingW`+`MapViewOfFile` / POSIX `shm_open`+`mmap`)
- [x] `RingBufferMmap` + 128 B cache-line-aligned `RingHeader` atomics (`seq`/`wp`/`rp`) + BYHX slot protocol (committed `f9022fb`)
- [x] N-API exports: `ring_create/destroy/write/write_blocking/peek/read/commit/stats/view/exists` + `ring_frame_view` external-buffer
- [x] Phase 0 unit tests (round-trip, wrap, atomic, alignment, backpressure, checksum) — 10/10 pass

### Phase 1
- [x] Rewire AUTO path (`stageScreen` → `screenBufferTitanAutoRing` ring slots, no base64) — native + pure-JS fallback
- [x] XOR checksum computed on producer thread (`write_byhx_frame` in the ring slot)
- [x] `RingBufferStats` telemetry (cursor lag, capacity %, byte counters, peak MB/s) in `ring_stats` + hooked into pipeline diagnostics alongside `BufferPoolStats`
- [ ] `ByhxNetworkSpooler` verbatim slot forwarding (drop `buildFrame` repack) — deferred until the ring path is live (native addon rebuild)
- [ ] 32 MB raster benchmark (base64 vs mmap)

### Phase 2 (future)
- [ ] Standalone daemon process isolation over shared ring
- [ ] Cross-process lifecycle / reconnect
