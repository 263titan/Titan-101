// ─────────────────────────────────────────────────────────────────────────────
// Unified Tile Engine — LazyTileReader Trait
// Every image format (BigTIFF, standard TIFF, generic) implements this trait.
// The canvas renderer only cares about decode_tile(), not the source format.
// ─────────────────────────────────────────────────────────────────────────────

/// Standard tile dimensions — matches WebGL texture atlas convention.
pub const TILE_SIZE: u32 = 512;

/// RGBA bytes per tile = 512 * 512 * 4 = 1,048,576 bytes (1 MB).
pub const TILE_BYTES: usize = (TILE_SIZE * TILE_SIZE * 4) as usize;

/// Unique tile identifier. LOD is reserved for future multi-resolution pyramids.
#[derive(Hash, Eq, PartialEq, Clone, Copy, Debug)]
pub struct TileKey {
    pub lod: u8,
    pub x: u32,
    pub y: u32,
}

/// Identifies a specific tile in the tile grid.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct TileCoords {
    pub x: u32,
    pub y: u32,
}

/// Artwork metadata — returned by probe, consumed by the renderer.
#[derive(Debug, Clone)]
pub struct ArtworkInfo {
    pub width_px: u32,
    pub height_px: u32,
    pub physical_width_mm: f32,
    pub physical_height_mm: f32,
    pub dpi: f32,
    pub channels: u32,
}

/// Decoded tile data — always RGBA8, always TILE_SIZE × TILE_SIZE.
pub struct DecodedTile {
    pub coords: TileCoords,
    pub width: u32,
    pub height: u32,
    /// RGBA8 pixel data, exactly width * height * 4 bytes.
    pub rgba: Vec<u8>,
}

/// Unified contract for lazy tile decoding.
/// Implemented by BigTiffTileReader, GenericImageReader, etc.
pub trait LazyTileReader: Send + Sync {
    /// Image dimensions in pixels.
    fn dimensions(&self) -> (u32, u32);

    /// Physical dimensions in millimeters.
    fn physical_size_mm(&self) -> (f32, f32);

    /// DPI used for the physical size calculation.
    fn dpi(&self) -> f32;

    /// Decode ONLY the 512×512 tile at grid position (tile_x, tile_y).
    /// Returns RGBA8 bytes. Edge tiles are zero-padded to TILE_SIZE × TILE_SIZE.
    fn decode_tile(&self, tile_x: u32, tile_y: u32) -> anyhow::Result<DecodedTile>;
}

/// Number of tile columns for the full image.
pub fn tile_cols(width_px: u32) -> u32 {
    (width_px + TILE_SIZE - 1) / TILE_SIZE
}

/// Number of tile rows for the full image.
pub fn tile_rows(height_px: u32) -> u32 {
    (height_px + TILE_SIZE - 1) / TILE_SIZE
}
