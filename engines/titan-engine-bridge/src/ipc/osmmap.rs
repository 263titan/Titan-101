// OsMmapHandle — dependency-free, cross-platform anonymous/shared memory mapping.
//
// Rationale: the monorepo is network-gated and Cargo.lock contains NO
// windows-sys / libc / memmap2 crates, so we cannot add a third-party os crate.
// This module uses raw extern "system" FFI directly:
//   - Windows: CreateFileMappingW + MapViewOfFile (+ OpenFileMappingW for Phase 2)
//   - POSIX:   shm_open + ftruncate + mmap (+ shm_unlink)
//
// SAFETY: all pointers are checked for null / INVALID_HANDLE_VALUE before use;
// the mapping is unmap/free'd exactly once on Drop.

use std::ptr;

#[cfg(windows)]
pub type OsRawFd = isize; // HANDLE

#[cfg(not(windows))]
pub type OsRawFd = i32; // POSIX fd

// ── Windows constants (kernel32) ────────────────────────────────────────────
#[cfg(windows)]
mod winc {
    pub const PAGE_READWRITE: u32 = 0x04;
    pub const FILE_MAP_ALL_ACCESS: u32 = 0x000F_001F;
    pub const INVALID_HANDLE_VALUE: isize = -1;
}

// ── POSIX constants ─────────────────────────────────────────────────────────
#[cfg(not(windows))]
mod posixc {
    pub const O_RDWR: i32 = 0o0002;
    pub const O_CREAT: i32 = 0o0100;
    pub const PROT_READ: i32 = 0x1;
    pub const PROT_WRITE: i32 = 0x2;
    pub const MAP_SHARED: i32 = 0x01;
    pub const MAP_ANON: i32 = 0x20;
    pub const MAP_FAILED: *mut u8 = usize::MAX as *mut u8;
    pub const S_IRWXU: u32 = 0o700;
}

#[cfg(windows)]
unsafe extern "system" {
    #[link_name = "CreateFileMappingW"]
    fn create_file_mapping(
        h_file: isize,
        lp_attributes: *mut u8,
        fl_protect: u32,
        dw_maximum_size_high: u32,
        dw_maximum_size_low: u32,
        lp_name: *const u16,
    ) -> isize;
    #[link_name = "MapViewOfFile"]
    fn map_view_of_file(
        h_file_mapping_object: isize,
        dw_desired_access: u32,
        dw_file_offset_high: u32,
        dw_file_offset_low: u32,
        dw_number_of_bytes_to_map: usize,
    ) -> *mut u8;
    #[link_name = "UnmapViewOfFile"]
    fn unmap_view_of_file(lp_base_address: *const u8) -> i32;
    #[link_name = "CloseHandle"]
    fn close_handle(h_object: isize) -> i32;
    // Phase 2 (cross-process open by name) placeholder.
    #[allow(dead_code)]
    #[link_name = "OpenFileMappingW"]
    fn open_file_mapping(
        dw_desired_access: u32,
        b_inherit_handle: i32,
        lp_name: *const u16,
    ) -> isize;
    #[allow(dead_code)]
    #[link_name = "GetLastError"]
    fn get_last_error() -> u32;
}

#[cfg(not(windows))]
unsafe extern "C" {
    fn shm_open(name: *const i8, oflag: i32, mode: u32) -> i32;
    fn shm_unlink(name: *const i8) -> i32;
    fn ftruncate(fd: i32, length: i64) -> i32;
    fn mmap(
        addr: *mut u8,
        length: usize,
        prot: i32,
        flags: i32,
        fd: i32,
        offset: i64,
    ) -> *mut u8;
    fn munmap(addr: *mut u8, length: usize) -> i32;
    fn close(fd: i32) -> i32;
}

/// List of error reasons surfaced to caller diagnostics.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum MmapError {
    CreateFailed,
    MapViewFailed,
    OpenFailed(String),
    FtruncateFailed,
    MmapFailed,
    InvalidSize,
}

impl core::fmt::Display for MmapError {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        match self {
            Self::CreateFailed => write!(f, "CreateFileMappingW failed"),
            Self::MapViewFailed => write!(f, "MapViewOfFile failed"),
            Self::OpenFailed(n) => write!(f, "OpenFileMappingW failed for '{n}'"),
            Self::FtruncateFailed => write!(f, "ftruncate failed"),
            Self::MmapFailed => write!(f, "mmap failed"),
            Self::InvalidSize => write!(f, "zero-length map requested"),
        }
    }
}

impl core::error::Error for MmapError {}

/// A zero-copy, shared, anonymous memory-mapped region.
///
/// On Windows the backing store is an anonymous `CreateFileMappingW` handle
/// (`INVALID_HANDLE_VALUE` + `PAGE_READWRITE`); on POSIX it is `shm_open`
/// + `mmap(MAP_SHARED)`.
pub struct OsMmapHandle {
    ptr: *mut u8,
    len: usize,
    #[cfg(windows)]
    handle: isize,
    // `name` is kept alive for the mapping's lifetime (named mappings live as
    // long as a handle is open); not read directly.
    #[allow(dead_code)]
    #[cfg(windows)]
    name: Option<Box<[u16]>>,
    #[allow(dead_code)]
    #[cfg(not(windows))]
    name: Option<Box<[u8]>>,
}

// raw ptr is Send/Sync-safe here because the region is never freed while the
// handle is alive and all access is internally synchronized by the ring.
unsafe impl Send for OsMmapHandle {}
unsafe impl Sync for OsMmapHandle {}

impl OsMmapHandle {
    /// Create a new anonymous shared mapping of `len` bytes.
    ///
    /// `name` (optional) registers the mapping under a name so it can be shared
    /// across processes in Phase 2. On Windows the name is UTF-16; on POSIX it
    /// is passed to `shm_open` (and unlinked on Drop).
    pub fn create(len: usize, name: Option<&str>) -> Result<Self, MmapError> {
        if len == 0 {
            return Err(MmapError::InvalidSize);
        }
        #[cfg(windows)]
        {
            use std::os::windows::ffi::OsStrExt;
            let wname: Option<Box<[u16]>> = name
                .map(|n| {
                    std::ffi::OsStr::new(n)
                        .encode_wide()
                        .chain(std::iter::once(0))
                        .collect::<Box<[u16]>>()
                });
            // dwMaximumSizeLow must account for the header + data; the caller
            // passes the full mapped size (header + slots).
            let size_low = len as u32;
            let size_high = (len as u64 >> 32) as u32;
            let handle = unsafe {
                create_file_mapping(
                    winc::INVALID_HANDLE_VALUE,
                    ptr::null_mut(),
                    winc::PAGE_READWRITE,
                    size_high,
                    size_low,
                    wname.as_deref().map_or(ptr::null(), |w| w.as_ptr()),
                )
            };
            if handle == winc::INVALID_HANDLE_VALUE || handle == 0 {
                return Err(MmapError::CreateFailed);
            }
            let base = unsafe {
                map_view_of_file(handle, winc::FILE_MAP_ALL_ACCESS, 0, 0, len)
            };
            if base.is_null() {
                unsafe {
                    close_handle(handle);
                }
                return Err(MmapError::MapViewFailed);
            }
            // MapViewOfFile on a PAGE_READWRITE mapping commits the view; no
            // separate VirtualAlloc step is required.
            Ok(Self {
                ptr: base,
                len,
                handle,
                name: wname,
            })
        }
        #[cfg(not(windows))]
        {
            // Anonymous (Phase 0, in-process): mmap(MAP_ANONYMOUS).
            // Named (Phase 2, cross-process): shm_open + mmap(MAP_SHARED).
            use core::ptr as cptr;
            if name.is_none() {
                let base = unsafe {
                    mmap(
                        cptr::null_mut(),
                        len,
                        posixc::PROT_READ | posixc::PROT_WRITE,
                        posixc::MAP_SHARED | posixc::MAP_ANON,
                        -1,
                        0,
                    )
                };
                if base == posixc::MAP_FAILED {
                    return Err(MmapError::MmapFailed);
                }
                return Ok(Self {
                    ptr: base,
                    len,
                    name: None,
                });
            }

            let name_owned = name
                .unwrap()
                .as_bytes()
                .iter()
                .chain(core::iter::once(&0))
                .copied()
                .collect::<Box<[u8]>>();
            let fd =
                unsafe { shm_open(name_owned.as_ptr().cast(), posixc::O_CREAT | posixc::O_RDWR, posixc::S_IRWXU) };
            if fd < 0 {
                return Err(MmapError::CreateFailed);
            }
            if unsafe { ftruncate(fd, len as i64) } != 0 {
                unsafe {
                    close(fd);
                }
                return Err(MmapError::FtruncateFailed);
            }
            let base = unsafe {
                mmap(
                    cptr::null_mut(),
                    len,
                    posixc::PROT_READ | posixc::PROT_WRITE,
                    posixc::MAP_SHARED,
                    fd,
                    0,
                )
            };
            unsafe {
                close(fd);
            }
            if base == posixc::MAP_FAILED {
                return Err(MmapError::MmapFailed);
            }
            Ok(Self {
                ptr: base,
                len,
                name: Some(name_owned),
            })
        }
    }

    /// Base pointer of the mapped region (never null for a live handle).
    pub fn as_ptr(&self) -> *mut u8 {
        self.ptr
    }

    pub fn len(&self) -> usize {
        self.len
    }

    pub fn is_empty(&self) -> bool {
        self.len == 0
    }

    /// Mutable byte slice view over the entire mapping.
    pub fn as_mut_slice(&mut self) -> &mut [u8] {
        // SAFETY: region is valid for `len`; exclusive borrow.
        unsafe { core::slice::from_raw_parts_mut(self.ptr, self.len) }
    }
}

impl Drop for OsMmapHandle {
    fn drop(&mut self) {
        #[cfg(windows)]
        {
            if !self.ptr.is_null() {
                unsafe {
                    unmap_view_of_file(self.ptr);
                }
            }
            if self.handle != winc::INVALID_HANDLE_VALUE && self.handle != 0 {
                unsafe {
                    close_handle(self.handle);
                }
            }
        }
        #[cfg(not(windows))]
        {
            if !self.ptr.is_null() {
                unsafe {
                    munmap(self.ptr, self.len);
                }
            }
            if let Some(ref name) = self.name {
                // unlink the shared object; failing is fine (already unlinked).
                unsafe {
                    let _ = shm_unlink(name.as_ptr().cast());
                }
            }
        }
    }
}
