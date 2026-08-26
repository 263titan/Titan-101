// ─────────────────────────────────────────────────────────────────────────────
// titan-imagedecode — Memory-Mapped Lazy Image Decoding
//
// Architecture:
//   1. Header Probe (<5ms) — mmap + parse metadata, zero pixel decode
//   2. Low-Res Thumbnail — downsampled preview for instant visual feedback
//   3. On-Demand Tile Decode — only the 512×512 region the viewport needs
//   4. LOD-Priority LRU Cache — preserves overview tiles during zoom/pan
// ─────────────────────────────────────────────────────────────────────────────
pub mod bigtiff_reader;
pub mod generic_reader;
pub mod lru_cache;
pub mod tile_engine;

pub use tile_engine::TILE_SIZE;

use bigtiff_reader::BigTiffTileReader;
use generic_reader::GenericImageReader;
use lru_cache::LodPriorityLruCache;
use tile_engine::{ArtworkInfo, DecodedTile, LazyTileReader, TileKey, tile_cols, tile_rows};

use memmap2::MmapOptions;
use std::fs::File;
use std::sync::RwLock;

const DEFAULT_CACHE_CAPACITY: usize = 256;

static TILE_CACHE: RwLock<Option<LodPriorityLruCache<Vec<u8>>>> = RwLock::new(None);

// ── Public API ────────────────────────────────────────────────────────────

/// Probe artwork header — reads only metadata, zero pixel decode. <5ms for any file size.
pub fn probe_artwork(file_path: &str) -> Result<ArtworkInfo, String> {
    if let Ok(info) = probe_tiff(file_path) {
        return Ok(info);
    }
    probe_generic(file_path)
}

/// Decode a downsampled thumbnail (max_dim pixels on longest edge).
pub fn decode_thumbnail(file_path: &str, max_dim: u32) -> Result<ThumbnailResult, String> {
    use image::GenericImageView;

    let file = File::open(file_path).map_err(|e| format!("open: {e}"))?;
    let mmap = unsafe {
        MmapOptions::new()
            .map(&file)
            .map_err(|e| format!("mmap: {e}"))?
    };
    let img = image::load_from_memory(&mmap).map_err(|e| format!("decode: {e}"))?;
    let (w, h) = img.dimensions();

    let (tw, th) = if w > h {
        let s = max_dim as f32 / w as f32;
        (max_dim, (h as f32 * s).max(1.0) as u32)
    } else {
        let s = max_dim as f32 / h as f32;
        ((w as f32 * s).max(1.0) as u32, max_dim)
    };

    let resized = img.resize(tw, th, image::imageops::FilterType::Lanczos3);
    let rgba = resized.to_rgba8().into_raw();

    Ok(ThumbnailResult {
        width: resized.width(),
        height: resized.height(),
        rgba,
    })
}

/// Decode a single tile. Checks the LRU cache first, then decodes from the reader.
pub fn decode_tile(
    file_path: &str,
    tile_x: u32,
    tile_y: u32,
    tile_size: u32,
    _scale: f32,
) -> Result<TileResult, String> {
    let key = TileKey {
        lod: 0,
        x: tile_x,
        y: tile_y,
    };

    // Check cache — get() needs &mut self (moves to MRU), so use write lock
    {
        let mut cache_guard = TILE_CACHE.write().map_err(|e| format!("cache: {e}"))?;
        if let Some(cache) = cache_guard.as_mut() {
            if let Some(cached) = cache.get(&key) {
                let rgba = scale_tile(cached, TILE_SIZE, tile_size)?;
                return Ok(TileResult {
                    tile_x,
                    tile_y,
                    width: tile_size,
                    height: tile_size,
                    rgba,
                });
            }
        }
    }

    // Cache miss — decode from the appropriate reader
    let raw = decode_tile_uncached(file_path, tile_x, tile_y)?;

    // Store in cache
    {
        let mut cache_guard = TILE_CACHE
            .write()
            .map_err(|e| format!("cache write: {e}"))?;
        let cache =
            cache_guard.get_or_insert_with(|| LodPriorityLruCache::new(DEFAULT_CACHE_CAPACITY));
        cache.insert(key, raw.rgba.clone());
    }

    let rgba = scale_tile(&raw.rgba, TILE_SIZE, tile_size)?;
    Ok(TileResult {
        tile_x,
        tile_y,
        width: tile_size,
        height: tile_size,
        rgba,
    })
}

/// Decode a tile bypassing the cache (for forced refresh).
pub fn decode_tile_uncached(
    file_path: &str,
    tile_x: u32,
    tile_y: u32,
) -> Result<DecodedTile, String> {
    if let Ok(reader) = BigTiffTileReader::open(file_path) {
        return reader
            .decode_tile(tile_x, tile_y)
            .map_err(|e| format!("tile decode: {e}"));
    }
    let reader = GenericImageReader::open(file_path).map_err(|e| format!("open: {e}"))?;
    reader
        .decode_tile(tile_x, tile_y)
        .map_err(|e| format!("tile decode: {e}"))
}

/// Get tile grid info for an artwork.
pub fn get_tile_grid(file_path: &str) -> Result<TileGridInfo, String> {
    let info = probe_artwork(file_path)?;
    let cols = tile_cols(info.width_px);
    let rows = tile_rows(info.height_px);
    Ok(TileGridInfo {
        cols,
        rows,
        total_tiles: cols * rows,
        info,
    })
}

/// Initialize the global LRU cache.
pub fn init_cache(capacity: usize) {
    let mut guard = TILE_CACHE.write().unwrap();
    if guard.is_none() {
        *guard = Some(LodPriorityLruCache::new(capacity));
    }
}

/// Get current cache stats.
pub fn cache_stats() -> CacheStats {
    let guard = TILE_CACHE.read().unwrap();
    if let Some(c) = guard.as_ref() {
        CacheStats {
            entries: c.len(),
            capacity: DEFAULT_CACHE_CAPACITY,
        }
    } else {
        CacheStats {
            entries: 0,
            capacity: DEFAULT_CACHE_CAPACITY,
        }
    }
}

// ── Internal ──────────────────────────────────────────────────────────────

fn probe_tiff(file_path: &str) -> Result<ArtworkInfo, String> {
    let reader = BigTiffTileReader::open(file_path).map_err(|e| format!("tiff: {e}"))?;
    let (w, h) = reader.dimensions();
    let (pw, ph) = reader.physical_size_mm();
    Ok(ArtworkInfo {
        width_px: w,
        height_px: h,
        physical_width_mm: pw,
        physical_height_mm: ph,
        dpi: reader.dpi(),
        channels: 4,
    })
}

fn probe_generic(file_path: &str) -> Result<ArtworkInfo, String> {
    let reader = GenericImageReader::open(file_path).map_err(|e| format!("image: {e}"))?;
    let (w, h) = reader.dimensions();
    let (pw, ph) = reader.physical_size_mm();
    Ok(ArtworkInfo {
        width_px: w,
        height_px: h,
        physical_width_mm: pw,
        physical_height_mm: ph,
        dpi: reader.dpi(),
        channels: 4,
    })
}

fn scale_tile(src_rgba: &[u8], src_size: u32, dst_size: u32) -> Result<Vec<u8>, String> {
    if src_size == dst_size {
        return Ok(src_rgba.to_vec());
    }
    let src_img = image::RgbaImage::from_raw(src_size, src_size, src_rgba.to_vec())
        .ok_or_else(|| "invalid tile dimensions".to_string())?;
    let scaled = image::imageops::resize(
        &src_img,
        dst_size,
        dst_size,
        image::imageops::FilterType::Nearest,
    );
    Ok(scaled.into_raw())
}

// ── Result types ──────────────────────────────────────────────────────────

#[derive(Debug, Clone)]
pub struct ThumbnailResult {
    pub width: u32,
    pub height: u32,
    pub rgba: Vec<u8>,
}

#[derive(Debug, Clone)]
pub struct TileResult {
    pub tile_x: u32,
    pub tile_y: u32,
    pub width: u32,
    pub height: u32,
    pub rgba: Vec<u8>,
}

#[derive(Debug, Clone)]
pub struct TileGridInfo {
    pub cols: u32,
    pub rows: u32,
    pub total_tiles: u32,
    pub info: ArtworkInfo,
}

#[derive(Debug, Clone)]
pub struct CacheStats {
    pub entries: usize,
    pub capacity: usize,
}
