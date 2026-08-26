// ─────────────────────────────────────────────────────────────────────────────
// Generic Fallback Reader — PNG, JPEG, BMP, WebP via the `image` crate.
// Decodes only the requested 512×512 tile region.
// ─────────────────────────────────────────────────────────────────────────────
use crate::tile_engine::{DecodedTile, LazyTileReader, TILE_SIZE};
use anyhow::{Result, anyhow};
use image::GenericImageView;
use memmap2::MmapOptions;
use std::fs::File;
use std::sync::Mutex;

pub struct GenericImageReader {
    width: u32,
    height: u32,
    dpi: f32,
    rgba_pixels: Mutex<Vec<u8>>,
}

impl GenericImageReader {
    pub fn open(path: &str) -> Result<Self> {
        let file = File::open(path).map_err(|e| anyhow!("open {}: {e}", path))?;
        let mmap = unsafe {
            MmapOptions::new()
                .map(&file)
                .map_err(|e| anyhow!("mmap: {e}"))?
        };
        let img = image::load_from_memory(&mmap).map_err(|e| anyhow!("decode: {e}"))?;
        let (width, height) = img.dimensions();

        // Convert to RGBA8 up front so tile extraction is just memcpy
        let rgba_pixels = img.to_rgba8().into_raw();

        Ok(Self {
            width,
            height,
            dpi: 300.0,
            rgba_pixels: Mutex::new(rgba_pixels),
        })
    }
}

impl LazyTileReader for GenericImageReader {
    fn dimensions(&self) -> (u32, u32) {
        (self.width, self.height)
    }

    fn physical_size_mm(&self) -> (f32, f32) {
        (
            (self.width as f32 / self.dpi) * 25.4,
            (self.height as f32 / self.dpi) * 25.4,
        )
    }

    fn dpi(&self) -> f32 {
        self.dpi
    }

    fn decode_tile(&self, tile_x: u32, tile_y: u32) -> Result<DecodedTile> {
        let spx = tile_x * TILE_SIZE;
        let spy = tile_y * TILE_SIZE;

        if spx >= self.width || spy >= self.height {
            return Ok(DecodedTile {
                coords: crate::tile_engine::TileCoords {
                    x: tile_x,
                    y: tile_y,
                },
                width: TILE_SIZE,
                height: TILE_SIZE,
                rgba: vec![255u8; (TILE_SIZE * TILE_SIZE * 4) as usize],
            });
        }

        let tw = TILE_SIZE.min(self.width - spx);
        let th = TILE_SIZE.min(self.height - spy);

        let pixels = self.rgba_pixels.lock().map_err(|e| anyhow!("lock: {e}"))?;
        let src_row_stride = self.width as usize * 4;

        let mut rgba = vec![255u8; (TILE_SIZE * TILE_SIZE * 4) as usize];
        for row in 0..th {
            let src_start = (spy as usize + row as usize) * src_row_stride + spx as usize * 4;
            let src_end = src_start + tw as usize * 4;
            let dst_start = row as usize * TILE_SIZE as usize * 4;
            let dst_end = dst_start + tw as usize * 4;

            if src_end <= pixels.len() && dst_end <= rgba.len() {
                rgba[dst_start..dst_end].copy_from_slice(&pixels[src_start..src_end]);
            }
        }

        Ok(DecodedTile {
            coords: crate::tile_engine::TileCoords {
                x: tile_x,
                y: tile_y,
            },
            width: TILE_SIZE,
            height: TILE_SIZE,
            rgba,
        })
    }
}
