// ipc — zero-copy mmap ring-buffer IPC primitives (RFC: docs/architecture/zero-copy-ipc.md).
//
// Phase 0: OsMmapHandle (OS-specific anonymous/shared mapping via raw FFI) and
// RingBufferMmap (lockless SPSC ring with 128-byte header, BYHX-aligned slots).

pub mod osmmap;
pub mod ring_napi;
pub mod ringbuf;

pub use osmmap::{MmapError, OsMmapHandle};
pub use ringbuf::{
    ByhxFrameHeader, CMD_DATA, CMD_JOB_END, CMD_JOB_START, ReadGuard, RingBufferMmap, RingError,
    byhx_checksum, write_byhx_frame,
};
