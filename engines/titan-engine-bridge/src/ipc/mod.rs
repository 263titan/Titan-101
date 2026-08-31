// ipc — zero-copy mmap ring-buffer IPC primitives (RFC: docs/architecture/zero-copy-ipc.md).
//
// Phase 0: OsMmapHandle (OS-specific anonymous/shared mapping via raw FFI) and
// RingBufferMmap (lockless SPSC ring with 128-byte header, BYHX-aligned slots).

pub mod osmmap;
pub mod ringbuf;
pub mod ring_napi;

pub use osmmap::{MmapError, OsMmapHandle};
pub use ringbuf::{
    byhx_checksum, write_byhx_frame, ByhxFrameHeader, ReadGuard, RingBufferMmap, RingError,
    CMD_DATA, CMD_JOB_END, CMD_JOB_START,
};
