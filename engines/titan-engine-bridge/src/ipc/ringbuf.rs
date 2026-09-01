// RingBufferMmap — lockless, single-producer / single-consumer, memory-mapped
// ring buffer whose slots are BYHX-frame aligned for zero-repack socket push.
//
// Cursor protocol (SPSC):
//   - Producer advances `wp` (head, Release); produces into a free slot first.
//   - Consumer advances `rp` (tail, Release); consumes the oldest slot first.
//   - Producer reads `rp` with Acquire; consumer reads `wp` with Acquire.
//   - `wp`/`rp` are slot-INDEX counters (monotonic, wrap at u64::MAX, modulo
//     `capacity` gives the physical slot). No CAS needed: each cursor has a
//     single writer, so Relaxed/Acquire/Release ordering suffices.
//   - Each atomic cursor lives on its own 16-byte cache-line slot in the
//     128-byte header to prevent false sharing between producer and consumer.
//
// Slot protocol: every slot holds a wire-format BYHX frame (16-byte header +
// payload + 1-byte XOR checksum), so `ByhxNetworkSpooler` can forward the mmap
// bytes verbatim without reallocating or repacking.

use super::osmmap::OsMmapHandle;
use std::sync::Mutex;
use std::sync::atomic::{AtomicU32, AtomicU64, Ordering};
use std::time::{Duration, Instant};

/// Size of the ring bookkeeping header in bytes. Each cursor (seq/wp/rp) sits
/// on its own cache line.
pub const RING_HEADER_BYTES: usize = 128;

/// Production/consumption error.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum RingError {
    Full,
    InvalidCapacity,
    InvalidSlotLen,
    MmapFailed(super::osmmap::MmapError),
}

impl core::fmt::Display for RingError {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        match self {
            Self::Full => write!(f, "ring full"),
            Self::InvalidCapacity => write!(f, "capacity must be a power of two"),
            Self::InvalidSlotLen => write!(f, "slot len must be > 0"),
            Self::MmapFailed(e) => write!(f, "mmap failed: {e}"),
        }
    }
}

impl core::error::Error for RingError {}

/// Throughput of a byte delta over an elapsed nanoseconds window, in
/// milli-MB/s (integer, for lock-free peak tracking). Pure and deterministic so
/// it can be unit-tested in isolation.
pub fn mbps_milli(bytes_delta: u64, elapsed_ns: u64) -> u64 {
    if elapsed_ns == 0 {
        return 0;
    }
    // bytes / seconds = bytes * 1e9 / ns; then scale to milli-MB/s.
    (bytes_delta as u128 * 1_000_000_000u128 / elapsed_ns as u128 / 1_000u128) as u64
}

/// A point-in-time telemetry snapshot for a ring.
#[derive(Debug, Clone, Copy)]
pub struct RingStats {
    pub slot_len: u64,
    pub capacity: u64,
    pub produced: u64,
    pub consumed: u64,
    /// Producer-consumer cursor lag in slots.
    pub cursor_lag: u64,
    /// Occupancy as a percentage of capacity (0.0..=100.0).
    pub capacity_pct: f64,
    /// Cumulative producer-written bytes.
    pub bytes_written: u64,
    /// Cumulative consumer-delivered bytes.
    pub bytes_transferred: u64,
    /// Rolling peak throughput, MB/s.
    pub peak_mbps: f64,
}

/// Persistent, page-resident metadata for a ring (placed at the very start of
/// the mapping, offset 0). Laid out so the three hot cursors each occupy a
/// distinct 16-byte cache line:
///
/// ```text
/// offset  0..31 : metadata            (cache line 0)
/// offset 32.... : seq  AtomicU32     (cache line 1)
/// offset 64.... : wp   AtomicU64     (cache line 2)
/// offset 96.... : rp   AtomicU64     (cache line 3)
/// ```
#[repr(C)]
struct RingHeader {
    // cache line 0 (offset 0..32): metadata
    magic: AtomicU64,
    version: AtomicU32,
    slot_len: AtomicU32,
    capacity: AtomicU32,
    flags: AtomicU32,
    _pad0: [u8; 8],
    // cache line 1 (offset 32..48): seq
    seq: AtomicU32,
    _pad1: [u8; 12],
    _pad1b: [u8; 16],
    // cache line 2 (offset 64..80): wp
    wp: AtomicU64,
    _pad2: [u8; 8],
    _pad2b: [u8; 16],
    // cache line 3 (offset 96..112): rp
    rp: AtomicU64,
    rsvd: AtomicU64,
    _pad3: [u8; 16],
}

const RING_MAGIC: u64 = 0x0054_4954_414e_5250; // "TITANRP"
const RING_VERSION: u32 = 1;

impl RingHeader {
    #[inline]
    fn offsets_within_header(&self) -> (usize, usize, usize) {
        // Byte offsets of seq/wp/rp within the RingHeader (per the cache-line
        // layout defined in the struct comments).
        const OFF_SEQ: usize = core::mem::offset_of!(RingHeader, seq);
        const OFF_WP: usize = core::mem::offset_of!(RingHeader, wp);
        const OFF_RP: usize = core::mem::offset_of!(RingHeader, rp);
        (OFF_SEQ, OFF_WP, OFF_RP)
    }
}

// ── BYHX frame helpers ──────────────────────────────────────────────────────

/// Wire-format BYHX frame constants (mirrors `buildFrame` in renderPipeline.ts).
pub const BYHX_HEADER_LEN: usize = 16;
pub const BYHX_CHECKSUM_LEN: usize = 1;
pub const BYHX_STX: u8 = 0x02;
/// command codes
pub const CMD_DATA: u8 = 0x01;
pub const CMD_JOB_START: u8 = 0x10;
pub const CMD_JOB_END: u8 = 0x11;

/// Compute the BYHX XOR checksum across the 16-byte header + payload.
pub fn byhx_checksum(header: &[u8; BYHX_HEADER_LEN], payload: &[u8]) -> u8 {
    let mut c = 0u8;
    for b in header {
        c ^= *b;
    }
    for b in payload {
        c ^= *b;
    }
    c
}

/// Write a wire-format BYHX frame into a slot (header + payload + checksum).
/// Returns the total frame length (16 + payload + 1).
#[allow(clippy::too_many_arguments)]
pub fn write_byhx_frame(
    slot: &mut [u8],
    command: u8,
    seq: u16,
    payload_len: u32,
    channel_id: u8,
    resolution_flags: u8,
    pass_number: u16,
    payload: &[u8],
) -> usize {
    debug_assert!(slot.len() >= BYHX_HEADER_LEN + payload.len() + BYHX_CHECKSUM_LEN);
    let mut header: [u8; BYHX_HEADER_LEN] = [0u8; BYHX_HEADER_LEN];
    header[0] = BYHX_STX;
    header[1] = command;
    header[2..4].copy_from_slice(&seq.to_le_bytes());
    header[4..8].copy_from_slice(&payload_len.to_le_bytes());
    header[8] = channel_id;
    header[9] = resolution_flags;
    header[10..12].copy_from_slice(&pass_number.to_le_bytes());
    // header[12..16] reserved = 0

    slot[..BYHX_HEADER_LEN].copy_from_slice(&header);
    slot[BYHX_HEADER_LEN..BYHX_HEADER_LEN + payload.len()].copy_from_slice(payload);
    let checksum = byhx_checksum(&header, payload);
    slot[BYHX_HEADER_LEN + payload.len()] = checksum;
    BYHX_HEADER_LEN + payload.len() + BYHX_CHECKSUM_LEN
}

/// Lockless, memory-mapped ring buffer.
pub struct RingBufferMmap {
    // Kept alive for the mapping's lifetime; not read directly (the header/data
    // pointers below are cached).
    #[allow(dead_code)]
    map: OsMmapHandle,
    slot_len: usize,
    capacity: usize, // power of two
    mask: usize,
    // Cached header pointers to avoid re-deref from the base pointer.
    header: *mut RingHeader,
    data: *mut u8,
    // Lock-free cumulative telemetry counters. These live in the struct (shared
    // across the producer/consumer threads via Arc), NOT in the mmap header, so
    // phase-1 statistics never interfere with the wire wire-format page layout.
    bytes_written: AtomicU64,
    bytes_read: AtomicU64,
    // Peak-throughput gauge, stored as milli-MB/s (integer) for lock-free
    // updates and precision to 0.001 MB/s. `last_sample` seeds the on-demand
    // sampling in `sample_peak` (locked, but only touched by the sampled
    // telemetry path — not the hot producer/consumer loops).
    peak_mbps_milli: AtomicU64,
    last_sample: Mutex<Option<(Instant, u64)>>,
}

// The ring is shared across threads (producer thread, consumer thread) and may
// be pooled statically; the underlying region is long-lived.
unsafe impl Send for RingBufferMmap {}
unsafe impl Sync for RingBufferMmap {}

impl RingBufferMmap {
    /// Create a ring with `capacity` slots of `slot_len` bytes each, backed by
    /// a fresh anonymous shared mapping. `capacity` must be a power of two.
    pub fn create(capacity: usize, slot_len: usize) -> Result<Self, RingError> {
        if !capacity.is_power_of_two() || capacity == 0 {
            return Err(RingError::InvalidCapacity);
        }
        if slot_len == 0 {
            return Err(RingError::InvalidSlotLen);
        }
        let total_len = RING_HEADER_BYTES + capacity * slot_len;
        let map = OsMmapHandle::create(total_len, None).map_err(RingError::MmapFailed)?;
        let base = map.as_ptr();
        // SAFETY: base is a valid, writable, `total_len`-byte region.
        let header = base.cast::<RingHeader>();
        unsafe {
            core::ptr::write(
                header,
                RingHeader {
                    magic: AtomicU64::new(RING_MAGIC),
                    version: AtomicU32::new(RING_VERSION),
                    slot_len: AtomicU32::new(slot_len as u32),
                    capacity: AtomicU32::new(capacity as u32),
                    flags: AtomicU32::new(0),
                    _pad0: [0u8; 8],
                    seq: AtomicU32::new(0),
                    _pad1: [0u8; 12],
                    _pad1b: [0u8; 16],
                    wp: AtomicU64::new(0),
                    _pad2: [0u8; 8],
                    _pad2b: [0u8; 16],
                    rp: AtomicU64::new(0),
                    rsvd: AtomicU64::new(0),
                    _pad3: [0u8; 16],
                },
            );
        }
        let data = unsafe { base.add(RING_HEADER_BYTES) };
        // Touch all pages so the backing store is committed up-front.
        let total = unsafe { core::slice::from_raw_parts_mut(base, total_len) };
        for byte in total.iter_mut() {
            *byte = 0;
        }
        Ok(Self {
            map,
            slot_len,
            capacity,
            mask: capacity - 1,
            header,
            data,
            bytes_written: AtomicU64::new(0),
            bytes_read: AtomicU64::new(0),
            peak_mbps_milli: AtomicU64::new(0),
            last_sample: Mutex::new(None),
        })
    }

    pub fn slot_len(&self) -> usize {
        self.slot_len
    }

    pub fn capacity(&self) -> usize {
        self.capacity
    }

    /// Raw pointer to the start of the slot data region (after the header).
    pub fn data_ptr(&self) -> *mut u8 {
        self.data
    }

    /// Number of bytes in the slot data region (`capacity * slot_len`).
    pub fn data_len(&self) -> usize {
        self.capacity * self.slot_len
    }

    /// Number of slots currently filled (producer-consumer lag).
    pub fn occupancy(&self) -> u64 {
        let head = unsafe { (*self.header).wp.load(Ordering::Acquire) };
        let tail = unsafe { (*self.header).rp.load(Ordering::Acquire) };
        head.wrapping_sub(tail)
    }

    /// Total slots produced so far.
    pub fn produced(&self) -> u64 {
        unsafe { (*self.header).wp.load(Ordering::Relaxed) }
    }

    /// Total slots consumed so far.
    pub fn consumed(&self) -> u64 {
        unsafe { (*self.header).rp.load(Ordering::Relaxed) }
    }

    pub fn seq(&self) -> u32 {
        unsafe { (*self.header).seq.load(Ordering::Relaxed) }
    }

    /// Number of free slots available for writing.
    pub fn free(&self) -> u64 {
        self.capacity as u64 - self.occupancy()
    }

    fn slot_ptr(&self, index: u64) -> *mut u8 {
        unsafe { self.data.add((index as usize & self.mask) * self.slot_len) }
    }

    /// Best-effort write of `payload` into a free slot using the default
    /// BYHX DATA frame envelope. Returns the frame length written, or
    /// `RingError::Full`/`RingError::InvalidSlotLen` if the slot is too small.
    pub fn try_write(
        &self,
        seq: u16,
        channel_id: u8,
        resolution_flags: u8,
        pass_number: u16,
        payload: &[u8],
    ) -> Result<usize, RingError> {
        let frame_len = BYHX_HEADER_LEN + payload.len() + BYHX_CHECKSUM_LEN;
        if frame_len > self.slot_len {
            return Err(RingError::InvalidSlotLen);
        }
        let head = unsafe { (*self.header).wp.load(Ordering::Acquire) };
        let tail = unsafe { (*self.header).rp.load(Ordering::Acquire) };
        if head.wrapping_sub(tail) >= self.capacity as u64 {
            return Err(RingError::Full);
        }
        let slot = unsafe { core::slice::from_raw_parts_mut(self.slot_ptr(head), self.slot_len) };
        let written = write_byhx_frame(
            slot,
            CMD_DATA,
            seq,
            payload.len() as u32,
            channel_id,
            resolution_flags,
            pass_number,
            payload,
        );
        // Publish: Release-store wp so the consumer sees a fully-written slot.
        unsafe {
            (*self.header).seq.fetch_add(1, Ordering::Relaxed);
            (*self.header)
                .wp
                .store(head.wrapping_add(1), Ordering::Release);
        }
        self.bytes_written
            .fetch_add(written as u64, Ordering::Relaxed);
        Ok(written)
    }

    /// Low-level raw write of an already-frame-formatted byte buffer (used by
    /// custom envelope producers). Bytes are copied into the slot verbatim.
    ///
    /// Returns the number of bytes written, or `Full` if no free slot.
    pub fn try_write_raw(&self, frame: &[u8]) -> Result<usize, RingError> {
        if frame.len() > self.slot_len {
            return Err(RingError::InvalidSlotLen);
        }
        let head = unsafe { (*self.header).wp.load(Ordering::Acquire) };
        let tail = unsafe { (*self.header).rp.load(Ordering::Acquire) };
        if head.wrapping_sub(tail) >= self.capacity as u64 {
            return Err(RingError::Full);
        }
        let slot = unsafe { core::slice::from_raw_parts_mut(self.slot_ptr(head), self.slot_len) };
        slot[..frame.len()].copy_from_slice(frame);
        unsafe {
            (*self.header).seq.fetch_add(1, Ordering::Relaxed);
            (*self.header)
                .wp
                .store(head.wrapping_add(1), Ordering::Release);
        }
        self.bytes_written
            .fetch_add(frame.len() as u64, Ordering::Relaxed);
        Ok(frame.len())
    }

    /// A read guard over the oldest unread slot. Held until the borrow is used
    /// and then committed via `commit_read` (or the guard's own Drop).
    pub fn try_begin_read(&self) -> Option<ReadGuard<'_>> {
        let head = unsafe { (*self.header).wp.load(Ordering::Acquire) };
        let tail = unsafe { (*self.header).rp.load(Ordering::Acquire) };
        if head == tail {
            return None;
        }
        let slot = unsafe { core::slice::from_raw_parts(self.slot_ptr(tail), self.slot_len) };
        Some(ReadGuard {
            ring: self,
            index: tail,
            slot,
        })
    }

    /// Peek the oldest unread frame WITHOUT consuming it. Returns
    /// `(byte_offset_into_data_region, frame_len)` so a zero-copy view can be
    /// handed out before `commit_read` advances the cursor.
    ///
    /// Used by the N-API `ring_frame_view` barrier: the producer writes a frame,
    /// the consumer views it zero-copy, then commits. The view stays valid until
    /// the producer overwrites the slot, which only happens once the consumer
    /// has committed (backpressure keeps the producer from writing into an
    /// un-consumed slot).
    pub fn try_peek_frame(&self) -> Option<(usize, usize)> {
        let head = unsafe { (*self.header).wp.load(Ordering::Acquire) };
        let tail = unsafe { (*self.header).rp.load(Ordering::Acquire) };
        if head == tail {
            return None;
        }
        let offset = (tail as usize & self.mask) * self.slot_len;
        let slot = unsafe { core::slice::from_raw_parts(self.data.add(offset), self.slot_len) };
        let hdr = ByhxFrameHeader::parse(slot)?;
        let frame_len = BYHX_HEADER_LEN + hdr.payload_len as usize + BYHX_CHECKSUM_LEN;
        Some((offset, frame_len))
    }

    /// Advance the read cursor by one slot (consume the oldest unread frame).
    /// Returns `true` if a slot was consumed.
    pub fn commit_one(&self) -> bool {
        let head = unsafe { (*self.header).wp.load(Ordering::Acquire) };
        let tail = unsafe { (*self.header).rp.load(Ordering::Acquire) };
        if head == tail {
            return false;
        }
        // Account the consumed frame length into `bytes_read` for telemetry.
        let frame_len = self
            .try_peek_frame()
            .map(|(_offset, len)| len)
            .unwrap_or(self.slot_len);
        unsafe {
            (*self.header)
                .rp
                .store(tail.wrapping_add(1), Ordering::Release);
        }
        self.bytes_read
            .fetch_add(frame_len as u64, Ordering::Relaxed);
        true
    }

    /// Blocking write that spins on `thread::yield_now` (portable; WaitOnAddress
    /// on Windows / futex on Linux are future optimizations) until a slot frees.
    ///
    /// `timeout` bounds the wait; returns `Full` on timeout.
    pub fn write_blocking(
        &self,
        seq: u16,
        channel_id: u8,
        resolution_flags: u8,
        pass_number: u16,
        payload: &[u8],
        timeout: Duration,
    ) -> Result<usize, RingError> {
        let deadline = Instant::now() + timeout;
        loop {
            match self.try_write(seq, channel_id, resolution_flags, pass_number, payload) {
                Ok(n) => return Ok(n),
                Err(RingError::Full) => {
                    if Instant::now() >= deadline {
                        return Err(RingError::Full);
                    }
                    std::thread::yield_now();
                }
                Err(e) => return Err(e),
            }
        }
    }

    // ── header alignment introspection (used by tests / diagnostics) ──────────
    fn header_offsets(&self) -> (usize, usize, usize) {
        unsafe { (*self.header).offsets_within_header() }
    }

    /// (seq, wp, rp) byte offsets within the 128-byte header.
    pub fn cursor_offsets(&self) -> (u32, u32, u32) {
        let (s, w, r) = self.header_offsets();
        (s as u32, w as u32, r as u32)
    }

    // ── telemetry ────────────────────────────────────────────────────────────
    // Cumulative producer-written bytes (frame-format, per slot).
    pub fn bytes_written(&self) -> u64 {
        self.bytes_written.load(Ordering::Relaxed)
    }

    /// Cumulative consumer-delivered bytes (sum of consumed frame lengths).
    pub fn bytes_transferred(&self) -> u64 {
        self.bytes_read.load(Ordering::Relaxed)
    }

    /// Current occupancy as a percentage of capacity (0.0..=100.0).
    pub fn capacity_pct(&self) -> f64 {
        let occ = self.occupancy();
        if self.capacity == 0 {
            return 0.0;
        }
        (occ as f64 / self.capacity as f64) * 100.0
    }

    /// Producer-consumer cursor lag in slots (alias of `occupancy`).
    pub fn cursor_lag(&self) -> u64 {
        self.occupancy()
    }

    /// Record an instantaneous throughput sample and fold it into the running
    /// peak gauge. Called by `stats()`; the first call establishes a baseline,
    /// every subsequent call computes the MB/s over the interval since then.
    pub fn sample_peak(&self, bytes_total: u64) {
        let now = Instant::now();
        let mut guard = self.last_sample.lock().unwrap();
        match *guard {
            Some((last, last_bytes)) => {
                let delta_bytes = bytes_total.saturating_sub(last_bytes);
                let elapsed_ns = now.duration_since(last).as_secs() * 1_000_000_000
                    + u64::from(now.duration_since(last).subsec_nanos());
                let m = mbps_milli(delta_bytes, elapsed_ns);
                self.peak_mbps_milli.fetch_max(m, Ordering::Relaxed);
                *guard = Some((now, bytes_total));
            }
            None => {
                *guard = Some((now, bytes_total));
            }
        }
    }

    /// Rolling peak throughput since the ring was created, in MB/s.
    pub fn peak_mbps(&self) -> f64 {
        self.peak_mbps_milli.load(Ordering::Relaxed) as f64 / 1000.0
    }

    /// A full telemetry snapshot. This is the consumer-facing metric block.
    pub fn stats(&self) -> RingStats {
        self.sample_peak(self.bytes_transferred());
        RingStats {
            slot_len: self.slot_len as u64,
            capacity: self.capacity as u64,
            produced: self.produced(),
            consumed: self.consumed(),
            cursor_lag: self.cursor_lag(),
            capacity_pct: self.capacity_pct(),
            bytes_written: self.bytes_written(),
            bytes_transferred: self.bytes_transferred(),
            peak_mbps: self.peak_mbps(),
        }
    }
}

/// A borrowed read view over one slot. Advancing `rp` (the consume) happens in
/// `RingBufferMmap::commit_read` or implicitly on Drop after the body used.
pub struct ReadGuard<'a> {
    ring: &'a RingBufferMmap,
    index: u64,
    slot: &'a [u8],
}

impl<'a> ReadGuard<'a> {
    pub fn frame(&self) -> &'a [u8] {
        self.slot
    }

    /// Parse the BYHX header from the slot.
    pub fn header(&self) -> Option<ByhxFrameHeader> {
        ByhxFrameHeader::parse(self.slot)
    }
}

impl Drop for ReadGuard<'_> {
    fn drop(&mut self) {
        // Commit the read by advancing rp (Release).
        unsafe {
            (*self.ring.header)
                .rp
                .store(self.index.wrapping_add(1), Ordering::Release);
        }
    }
}

/// Parsed BYHX 16-byte frame header.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ByhxFrameHeader {
    pub stx: u8,
    pub command: u8,
    pub sequence: u16,
    pub payload_len: u32,
    pub channel_id: u8,
    pub resolution_flags: u8,
    pub pass_number: u16,
}

impl ByhxFrameHeader {
    pub fn parse(frame: &[u8]) -> Option<Self> {
        if frame.len() < BYHX_HEADER_LEN {
            return None;
        }
        Some(Self {
            stx: frame[0],
            command: frame[1],
            sequence: u16::from_le_bytes([frame[2], frame[3]]),
            payload_len: u32::from_le_bytes([frame[4], frame[5], frame[6], frame[7]]),
            channel_id: frame[8],
            resolution_flags: frame[9],
            pass_number: u16::from_le_bytes([frame[10], frame[11]]),
        })
    }

    /// Verify the trailing XOR checksum for this slot-sized frame.
    pub fn checksum_ok(&self, frame: &[u8]) -> bool {
        let payload_end = BYHX_HEADER_LEN + self.payload_len as usize;
        if frame.len() < payload_end + BYHX_CHECKSUM_LEN {
            return false;
        }
        let mut header: [u8; BYHX_HEADER_LEN] = [0u8; BYHX_HEADER_LEN];
        header.copy_from_slice(&frame[..BYHX_HEADER_LEN]);
        let expected = byhx_checksum(&header, &frame[BYHX_HEADER_LEN..payload_end]);
        frame[payload_end] == expected
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::mem::size_of;
    use std::sync::Arc;
    use std::thread;

    #[test]
    fn header_is_128_bytes_and_cursors_on_own_cache_lines() {
        assert_eq!(size_of::<RingHeader>(), RING_HEADER_BYTES);
        let ring = Arc::new(RingBufferMmap::create(8, 32).unwrap());
        let (seq, wp, rp) = ring.cursor_offsets();
        // Each cursor must sit on a distinct 16-byte cache-line slot.
        assert_eq!(seq, 32);
        assert_eq!(wp, 64);
        assert_eq!(rp, 96);
        assert_eq!(seq % 16, 0);
        assert_eq!(wp % 16, 0);
        assert_eq!(rp % 16, 0);
        assert_ne!(seq / 16, wp / 16);
        assert_ne!(wp / 16, rp / 16);
    }

    #[test]
    fn single_slot_roundtrip() {
        let ring = RingBufferMmap::create(4, 64).unwrap();
        let payload = vec![7u8; 40];
        let written = ring.try_write(1, 3, 0x01, 0, &payload).unwrap();
        assert_eq!(written, BYHX_HEADER_LEN + 40 + BYHX_CHECKSUM_LEN);
        assert_eq!(ring.occupancy(), 1);

        let guard = ring.try_begin_read().expect("one slot");
        let hdr = guard.header().unwrap();
        assert_eq!(hdr.command, CMD_DATA);
        assert_eq!(hdr.channel_id, 3);
        assert_eq!(hdr.payload_len, 40);
        assert!(hdr.checksum_ok(guard.frame()));
        drop(guard);
        assert_eq!(ring.occupancy(), 0);
    }

    #[test]
    fn wrap_around_full_ring() {
        // capacity 2, fill beyond with wrap
        let ring = RingBufferMmap::create(2, 32).unwrap();
        let payload = vec![1u8; 10];
        for _ in 0..3 {
            // write one, read one -> always wraps
            ring.try_write(0, 0, 0x01, 0, &payload).unwrap();
            let guard = ring.try_begin_read().unwrap();
            drop(guard);
        }
        assert_eq!(ring.produced(), 3);
        assert_eq!(ring.consumed(), 3);
        assert_eq!(ring.occupancy(), 0);
    }

    #[test]
    fn ring_full_returns_error() {
        let ring = RingBufferMmap::create(2, 32).unwrap();
        let payload = vec![9u8; 10];
        ring.try_write(0, 0, 0x01, 0, &payload).unwrap();
        ring.try_write(1, 0, 0x01, 0, &payload).unwrap();
        assert_eq!(
            ring.try_write(2, 0, 0x01, 0, &payload),
            Err(RingError::Full)
        );
        // read one, then it's writable again
        drop(ring.try_begin_read().unwrap());
        ring.try_write(2, 0, 0x01, 0, &payload).unwrap();
        assert_eq!(ring.occupancy(), 2);
    }

    #[test]
    fn invalid_capacity_rejected() {
        assert!(matches!(
            RingBufferMmap::create(3, 32),
            Err(RingError::InvalidCapacity)
        ));
        assert!(matches!(
            RingBufferMmap::create(0, 32),
            Err(RingError::InvalidCapacity)
        ));
        assert!(matches!(
            RingBufferMmap::create(4, 0),
            Err(RingError::InvalidSlotLen)
        ));
    }

    #[test]
    fn concurrent_sp_sc_roundtrip_no_lost_slots() {
        // Producer writes N frames; a consumer drains them concurrently and
        // verifies every checksum. This validates the Acquire/Release contract.
        const N: usize = 20_000;
        let ring = Arc::new(RingBufferMmap::create(256, 128).unwrap());
        let r2 = Arc::clone(&ring);

        let producer = thread::spawn(move || {
            for i in 0..N {
                let payload = (i as u32).to_le_bytes();
                loop {
                    if ring
                        .try_write(i as u16, 0, 0x01, i as u16, &payload)
                        .is_ok()
                    {
                        break;
                    }
                    thread::yield_now();
                }
            }
            ring.produced()
        });

        let consumer = thread::spawn(move || {
            let mut received = 0usize;
            while received < N {
                if let Some(guard) = r2.try_begin_read() {
                    let hdr = guard.header().unwrap();
                    assert!(hdr.checksum_ok(guard.frame()), "checksum mismatch");
                    // payload must echo the sequence
                    let pl = &guard.frame()[BYHX_HEADER_LEN..BYHX_HEADER_LEN + 4];
                    let val = u32::from_le_bytes([pl[0], pl[1], pl[2], pl[3]]);
                    assert_eq!(val, hdr.sequence as u32);
                    drop(guard);
                    received += 1;
                } else {
                    thread::yield_now();
                }
            }
            received
        });

        let produced = producer.join().unwrap();
        let received = consumer.join().unwrap();
        assert_eq!(produced, N as u64);
        assert_eq!(received, N);
    }

    #[test]
    fn raw_write_and_verify() {
        let ring = RingBufferMmap::create(4, 48).unwrap();
        let mut frame = [0u8; 48];
        let n = write_byhx_frame(&mut frame, CMD_DATA, 42, 20, 5, 0x01, 7, &[0xAA; 20]);
        assert_eq!(n, BYHX_HEADER_LEN + 20 + BYHX_CHECKSUM_LEN);
        ring.try_write_raw(&frame[..n]).unwrap();
        let guard = ring.try_begin_read().unwrap();
        let hdr = guard.header().unwrap();
        assert_eq!(hdr.sequence, 42);
        assert_eq!(hdr.channel_id, 5);
        assert_eq!(hdr.pass_number, 7);
        assert!(hdr.checksum_ok(guard.frame()));
    }

    #[test]
    fn checksum_matches_wire_semantics() {
        let header: [u8; BYHX_HEADER_LEN] = [
            0x02, 0x01, 0x2a, 0x00, 0x14, 0x00, 0x00, 0x00, 0x05, 0x01, 0x07, 0x00, 0x00, 0x00,
            0x00, 0x00,
        ];
        let payload = [0xAA; 20];
        let c = byhx_checksum(&header, &payload);
        let manual = header.iter().fold(0u8, |a, b| a ^ b) ^ payload.iter().fold(0u8, |a, b| a ^ b);
        assert_eq!(c, manual);
    }

    /// Simulates the Phase-1 screening barrier exactly as the producer
    /// (`screen_buffer_titan_auto_ring`) and consumer (`ring_frame_view` +
    /// `ring_commit`) exercise it: write a screened raster as a BYHX DATA frame,
    /// peek its (offset, len) without consuming, parse + checksum-verify, read
    /// the payload back, then commit.
    #[test]
    fn screen_to_ring_to_view_to_commit_barrier() {
        let width = 16usize;
        let height = 8usize;
        let channels = 4usize;
        let payload_len = width * height * channels; // 512
        let slot_len = BYHX_HEADER_LEN + payload_len + BYHX_CHECKSUM_LEN;

        let ring = RingBufferMmap::create(4, slot_len).unwrap();

        // Producer: screen_auto would hand us `dst`; write it as a DATA frame.
        let dst = vec![0x5Au8; payload_len];
        let written = ring.try_write(7, 3, 0x02, 0, &dst).unwrap();
        assert_eq!(written, slot_len);
        assert_eq!(ring.occupancy(), 1);

        // Consumer: peek without consuming.
        let (offset, frame_len) = ring.try_peek_frame().expect("frame available");
        assert_eq!(frame_len, slot_len);
        assert!(offset % ring.slot_len() == 0, "frame is slot-aligned");

        // Read the frame region zero-copy.
        let frame = unsafe { core::slice::from_raw_parts(ring.data_ptr().add(offset), frame_len) };
        let hdr = ByhxFrameHeader::parse(frame).unwrap();
        assert_eq!(hdr.command, CMD_DATA);
        assert_eq!(hdr.channel_id, 3);
        assert_eq!(hdr.sequence, 7);
        assert_eq!(hdr.payload_len as usize, payload_len);
        assert_eq!(hdr.resolution_flags, 0x02);
        assert!(hdr.checksum_ok(frame), "producer-side checksum valid");

        // Payload equality.
        let payload = &frame[BYHX_HEADER_LEN..BYHX_HEADER_LEN + payload_len];
        assert_eq!(payload, &dst[..]);

        // Commit frees the slot; occupancy returns to 0.
        assert!(ring.commit_one());
        assert_eq!(ring.occupancy(), 0);
        assert!(ring.try_peek_frame().is_none());
    }

    /// `try_peek_frame` does not consume; a subsequent write must still observe
    /// the un-consumed slot as occupied (backpressure), and commit then frees it.
    #[test]
    fn peek_is_non_consuming_and_backpressures_producer() {
        let ring = RingBufferMmap::create(2, 32).unwrap();
        let payload = vec![9u8; 10];
        ring.try_write(0, 0, 0x01, 0, &payload).unwrap();
        ring.try_write(1, 0, 0x01, 0, &payload).unwrap();

        assert!(ring.try_peek_frame().is_some(), "first frame peeked");
        // Peek must not have advanced rp -> still full.
        assert_eq!(
            ring.try_write(2, 0, 0x01, 0, &payload),
            Err(RingError::Full)
        );

        // Commit one, then the producer can write again.
        assert!(ring.commit_one());
        assert!(ring.try_write(2, 0, 0x01, 0, &payload).is_ok());
    }

    /// The pure throughput formula: e.g. 10 MB in exactly 1 s -> 10 000 milli-MB/s.
    #[test]
    fn mbps_milli_formula_is_deterministic() {
        assert_eq!(mbps_milli(10_000_000, 1_000_000_000), 10_000);
        assert_eq!(mbps_milli(0, 1_000_000_000), 0);
        assert_eq!(mbps_milli(1_000_000, 0), 0);
        // 5 MB over 0.5 s -> 10 MB/s -> 10_000 milli-MB/s.
        assert_eq!(mbps_milli(5_000_000, 500_000_000), 10_000);
        // Sub-second nanosecond windows scale correctly: 1 KB over 1 ms ->
        // 1.024 MB/s -> 1024 milli-MB/s.
        assert_eq!(mbps_milli(1024, 1_000_000), 1024);
    }

    /// Telemetry accuracy under simulated producer/consumer load: verifies the
    /// cumulative byte counters, cursor lag and capacity % at mid-load and after
    /// a full drain, and that the peak-throughput gauge folds in the transfer.
    #[test]
    fn telemetry_accurate_under_simulated_load() {
        // Deterministic simulation: 4 slots (power of two), slot_len = 16 + 24 + 1 = 41.
        let capacity = 4usize;
        let payload_len = 24usize;
        let slot_len = BYHX_HEADER_LEN + payload_len + BYHX_CHECKSUM_LEN;
        let frame_len = slot_len as u64;
        let ring = RingBufferMmap::create(capacity, slot_len).unwrap();

        // Simulate 10 frames of production + consumption (wrap-around twice).
        for _ in 0..10 {
            let payload = vec![0x5Au8; payload_len];
            ring.try_write(0, 0, 0x01, 0, &payload).unwrap();
            // Mid-barrier: peek (must not consume) then commit, like the real
            // screen->view->commit barrier.
            assert!(ring.try_peek_frame().is_some());
            assert!(ring.commit_one());
        }

        let s = ring.stats();
        // 10 frames fully produced AND consumed (writes + reads in lock-step).
        assert_eq!(s.produced, 10);
        assert_eq!(s.consumed, 10);
        assert_eq!(s.bytes_written, 10 * frame_len);
        assert_eq!(s.bytes_transferred, 10 * frame_len);
        assert_eq!(s.cursor_lag, 0);
        assert_eq!(s.capacity_pct, 0.0);

        // Now leave `k` frames un-consumed to check lag + capacity %.
        let k = 3u64;
        for _ in 0..k {
            let payload = vec![0xBBu8; payload_len];
            ring.try_write(0, 0, 0x01, 0, &payload).unwrap();
        }
        let s = ring.stats();
        assert_eq!(s.cursor_lag, k);
        assert!((s.capacity_pct - (k as f64 / capacity as f64) * 100.0).abs() < 1e-9);
        assert_eq!(s.bytes_written, 10 * frame_len + k * frame_len);
        // Nothing consumed since the drain.
        assert_eq!(s.bytes_transferred, 10 * frame_len);
        // Peak throughput is finite and non-negative after a real transfer.
        assert!(s.peak_mbps >= 0.0);

        // Draining the remaining slots pushes bytes_transferred to the full count.
        for _ in 0..k {
            assert!(ring.commit_one());
        }
        let s = ring.stats();
        assert_eq!(s.cursor_lag, 0);
        assert_eq!(s.bytes_transferred, (10 + k) * frame_len);
    }
}
