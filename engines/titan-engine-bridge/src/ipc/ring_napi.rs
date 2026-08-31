// ring_napi — N-API surface for the zero-copy mmap ring buffer.
//
// Exposes the Phase-0 RingBufferMmap to Node.js via napi-rs. Rings are held in
// a process-wide registry keyed by name, so the underlying mmap region is
// long-lived and JS `Buffer` views handed out via `from_external` can never
// dangle (the finalize token holds an Arc to the ring until GC).
//
// Producer path (Rust engine thread):
//   ring_write(name, seq, channel, resolution, pass, payload) -> bytes written
//
// Consumer path (V8 main thread):
//   ring_read(name)   -> Option<Buffer> (copy of the oldest frame), OR
//   ring_get(name)    -> zero-copy BufferSlice view of the slot data region
//   ring_commit(name) -> frees the consumed slot (advances rp)

use super::ringbuf::{RingBufferMmap, RingError};
use napi::bindgen_prelude::{Buffer, BufferSlice};
use napi::Env;
use napi_derive::napi;
use std::collections::HashMap;
use std::sync::Arc;
use std::sync::Mutex;

/// Process-wide ring registry. The `Arc` keeps each mapping alive for as long
/// as a JS `Buffer` view holds a finalize token reference.
static RINGS: Mutex<Option<HashMap<String, Arc<RingBufferMmap>>>> = Mutex::new(None);

fn registry() -> std::sync::MutexGuard<'static, Option<HashMap<String, Arc<RingBufferMmap>>>> {
    let mut guard = RINGS.lock().expect("ring registry poisoned");
    if guard.is_none() {
        *guard = Some(HashMap::new());
    }
    guard
}

fn ring_err(e: RingError) -> napi::Error {
    napi::Error::from_reason(format!("ring error: {e}"))
}

fn no_such_ring(name: &str) -> napi::Error {
    napi::Error::from_reason(format!("no such ring: '{name}'"))
}

/// Create a ring buffer with `capacity` (power-of-two) slots of `slot_len`
/// bytes each, registered under `name`.
#[napi]
pub fn ring_create(name: String, capacity: u32, slot_len: u32) -> napi::Result<()> {
    let ring = RingBufferMmap::create(capacity as usize, slot_len as usize)
        .map_err(ring_err)?;
    registry()
        .as_mut()
        .unwrap()
        .insert(name, Arc::new(ring));
    Ok(())
}

/// Remove and free a ring registered under `name`. Pending JS views that still
/// hold a finalize token keep the mapping alive until they are GC'd.
#[napi]
pub fn ring_destroy(name: String) -> napi::Result<bool> {
    Ok(registry().as_mut().unwrap().remove(&name).is_some())
}

fn get_ring(name: &str) -> napi::Result<Arc<RingBufferMmap>> {
    registry()
        .as_ref()
        .unwrap()
        .get(name)
        .cloned()
        .ok_or_else(|| no_such_ring(name))
}

/// Look up a ring handle by name (used by the screening producer path). Errors
/// if no such ring exists.
pub fn ring_handle(name: &str) -> napi::Result<Arc<RingBufferMmap>> {
    get_ring(name)
}

/// Producer write: pack `payload` into the next free slot using the BYHX DATA
/// frame envelope and advance the write cursor. Returns the frame byte length
/// written, or `Full` (as a thrown error) when the ring is full.
#[napi]
pub fn ring_write(
    name: String,
    seq: u32,
    channel_id: u8,
    resolution_flags: u8,
    pass_number: u16,
    payload: Buffer,
) -> napi::Result<u32> {
    let ring = get_ring(&name)?;
    ring.try_write(
        seq as u16,
        channel_id,
        resolution_flags,
        pass_number,
        &payload,
    )
    .map(|n| n as u32)
    .map_err(ring_err)
}

/// Blocking producer write with a timeout in ms. Returns the frame byte length
/// written, or `Full` on timeout.
#[napi]
pub fn ring_write_blocking(
    name: String,
    seq: u32,
    channel_id: u8,
    resolution_flags: u8,
    pass_number: u16,
    payload: Buffer,
    timeout_ms: u32,
) -> napi::Result<u32> {
    let ring = get_ring(&name)?;
    ring.write_blocking(
        seq as u16,
        channel_id,
        resolution_flags,
        pass_number,
        &payload,
        std::time::Duration::from_millis(timeout_ms as u64),
    )
    .map(|n| n as u32)
    .map_err(ring_err)
}

/// Whether the oldest unread slot is available (caller may then use `ring_get`
/// and `ring_commit`). Returns the frame length if readable, else `None`.
#[napi]
pub fn ring_peek(name: String) -> napi::Result<Option<u32>> {
    let ring = get_ring(&name)?;
    Ok(ring.try_begin_read().map(|_g| ring.slot_len() as u32))
}

/// Consumer read: return a copy of the oldest unread frame as a `Buffer`
/// without consuming the slot. Call `ring_commit` to free it.
#[napi]
pub fn ring_read(name: String) -> napi::Result<Option<Buffer>> {
    let ring = get_ring(&name)?;
    let Some(guard) = ring.try_begin_read() else {
        return Ok(None);
    };
    Ok(Some(Buffer::from(guard.frame().to_vec())))
}

/// Free the oldest slot (advance the read cursor one).
#[napi]
pub fn ring_commit(name: String) -> napi::Result<bool> {
    let ring = get_ring(&name)?;
    Ok(ring.commit_one())
}

/// The current production/consumption and telemetry statistics for a ring.
#[napi]
pub fn ring_stats(name: String) -> napi::Result<serde_json::Value> {
    let ring = get_ring(&name)?;
    let s = ring.stats();
    Ok(serde_json::json!({
        "slotLen": s.slot_len,
        "capacity": s.capacity,
        "produced": s.produced,
        "consumed": s.consumed,
        "occupancy": s.cursor_lag,
        "cursorLag": s.cursor_lag,
        "capacityPct": s.capacity_pct,
        "free": (s.capacity - s.cursor_lag.min(s.capacity)),
        "seq": ring.seq(),
        "bytesWritten": s.bytes_written,
        "bytesTransferred": s.bytes_transferred,
        "peakMbps": s.peak_mbps,
    }))
}

/// Zero-copy external `Buffer` view over the ring's slot data region.
///
/// The returned `BufferSlice` aliases the mmap region directly (no copy). The
/// finalize token holds an `Arc<RingBufferMmap>` so the mapping is guaranteed
/// to outlive the JS Buffer. NOTE: this is a writer-permission view of the raw
/// data region; cooperative producers/consumers must remain within the
/// logical cursor protocol when writing.
#[napi]
pub fn ring_view(env: Env, name: String) -> napi::Result<BufferSlice<'static>> {
    let ring = get_ring(&name)?;
    let data_len = ring.data_len();
    // SAFETY: the mapping outlives every JS view because the finalize token
    // keeps the Arc alive until GC. The region is valid and writable for
    // `data_len` bytes.
    unsafe {
        BufferSlice::from_external(
            &env,
            ring.data_ptr(),
            data_len,
            Arc::clone(&ring),
            |_env, _keep_alive| {
                // Dropping the Arc releases the registry reference when GC.
                let _ = _keep_alive;
            },
        )
    }
}

/// Convenience: does a ring with this name exist?
#[napi]
pub fn ring_exists(name: String) -> napi::Result<bool> {
    Ok(registry().as_ref().unwrap().contains_key(&name))
}

/// Zero-copy external `Buffer` view of the oldest unread frame in a ring.
///
/// This is the consumer-side primitive for the screening barrier: after the
/// producer writes a frame via `ring_write`/`screenBufferTitanAutoRing`, the
/// consumer obtains a `Buffer` aliasing exactly that frame (16-byte BYHX header
/// + payload + checksum), reads it, then calls `ring_commit`.
///
/// LIFETIME CONTRACT: the returned view stays valid until the producer
/// overwrites the backing slot, which only happens once `ring_commit` frees it
/// (backpressure keeps the producer out of un-consumed slots). The finalize
/// token holds an `Arc` so the mapping cannot be unmapped while the view lives.
/// Call `ring_commit` after reading, and `ring_destroy` only after the Buffer
/// is no longer needed.
#[napi]
pub fn ring_frame_view(env: Env, name: String) -> napi::Result<Option<BufferSlice<'static>>> {
    let ring = get_ring(&name)?;
    let Some((offset, frame_len)) = ring.try_peek_frame() else {
        return Ok(None);
    };
    let ptr = unsafe { ring.data_ptr().add(offset) };
    // SAFETY: `frame_len` bytes at `ptr` are a valid, cache-backed subrange of
    // the long-lived mmap region; the finalize token keeps the Arc alive.
    unsafe {
        BufferSlice::from_external(
            &env,
            ptr,
            frame_len,
            Arc::clone(&ring),
            |_env, _keep_alive| {
                let _ = _keep_alive;
            },
        )
        .map(Some)
    }
}
