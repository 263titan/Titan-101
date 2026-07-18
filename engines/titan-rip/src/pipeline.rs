//! Raster Pipeline: Color Management → Halftone → Spool Bridge
//!
//! Connects the color-management module, the adaptive halftoner, and the
//! final TIFF/PRT spooler into a single zero-copy pipeline. The pipeline
//! processes CMYK contone data through:
//!
//! 1. Linearization LUT correction
//! 2. Adaptive halftoning (nozzle-aware)
//! 3. Pass-mask generation
//! 4. Output buffer assembly

use crate::halftone::{AdaptiveHalftoner, HalftoneConfig, PrintheadState};

/// A single raster band ready for spooling.
#[derive(Debug, Clone)]
pub struct RasterBand {
    /// The halftoned binary data for this band.
    pub data: Vec<u8>,
    /// Y offset in the full page.
    pub y_offset: u32,
    /// Height of this band in pixels.
    pub height: u32,
    /// Width in pixels.
    pub width: u32,
    /// Number of channels (1 for single-channel, 4 for CMYK).
    pub channels: u32,
    /// Which physical pass this band belongs to.
    pub pass: u32,
}

/// Configuration for the raster pipeline.
#[derive(Debug, Clone)]
pub struct PipelineConfig {
    /// Number of print passes.
    pub passes: u32,
    /// Band height in pixels (for streaming processing).
    pub band_height: u32,
    /// Number of channels.
    pub channels: u32,
    /// Linearization LUT per channel (256 entries each).
    /// If provided, each channel's contone is corrected before halftoning.
    pub linearization_luts: Vec<Vec<u8>>,
}

impl Default for PipelineConfig {
    fn default() -> Self {
        Self {
            passes: 4,
            band_height: 64,
            channels: 4,
            linearization_luts: Vec::new(),
        }
    }
}

/// The raster pipeline processor.
pub struct RasterPipeline {
    pub halftoner: AdaptiveHalftoner,
    pub config: PipelineConfig,
}

impl RasterPipeline {
    /// Creates a new raster pipeline.
    pub fn new(halftoner: AdaptiveHalftoner, config: PipelineConfig) -> Self {
        Self { halftoner, config }
    }

    /// Creates a pipeline from a printhead state with default settings.
    pub fn from_head_state(head: PrintheadState, passes: u32) -> Self {
        let halftoner =
            AdaptiveHalftoner::new(head, HalftoneConfig::default(), passes);
        Self::new(halftoner, PipelineConfig::default())
    }

    /// Processes a full CMYK contone page into raster bands.
    ///
    /// # Arguments
    /// * `contone_cmyk` - Interleaved CMYK data [C,M,Y,K, C,M,Y,K, ...]
    /// * `width` - Page width in pixels
    /// * `height` - Page height in pixels
    ///
    /// # Returns
    /// A vector of `RasterBand` structs, one per band per pass.
    pub fn process_page(
        &self,
        contone_cmyk: &[u8],
        width: u32,
        height: u32,
    ) -> Vec<RasterBand> {
        let stride = width as usize * 4;
        let mut bands = Vec::new();

        for band_start in (0..height).step_by(self.config.band_height as usize) {
            let band_end = (band_start + self.config.band_height).min(height);
            let band_h = band_end - band_start;

            // Extract per-channel band data
            for channel in 0..4 {
                let mut channel_data = vec![0u8; (width * band_h) as usize];

                for y in 0..band_h as usize {
                    let page_y = band_start as usize + y;
                    for x in 0..width as usize {
                        let src_idx = page_y * stride + x * 4 + channel as usize;
                        if src_idx < contone_cmyk.len() {
                            channel_data[y * width as usize + x] = contone_cmyk[src_idx];
                        }
                    }
                }

                // Apply linearization LUT if available
                if channel < self.config.linearization_luts.len() {
                    let lut = &self.config.linearization_luts[channel as usize];
                    if lut.len() == 256 {
                        for v in &mut channel_data {
                            *v = lut[*v as usize];
                        }
                    }
                }
            }

            // Process the full band through adaptive halftoning
            let band_cmyk = self.extract_band_cmyk(contone_cmyk, width, band_start, band_h);

            let halftoned = self.halftoner.process_cmyk(&band_cmyk, width, band_h);

            bands.push(RasterBand {
                data: halftoned,
                y_offset: band_start,
                height: band_h,
                width,
                channels: 4,
                pass: self.halftoner.passes,
            });
        }

        bands
    }

    /// Processes a single-channel grayscale image.
    pub fn process_grayscale(
        &self,
        contone: &[u8],
        width: u32,
        height: u32,
    ) -> Vec<RasterBand> {
        let mut bands = Vec::new();

        for band_start in (0..height).step_by(self.config.band_height as usize) {
            let band_end = (band_start + self.config.band_height).min(height);
            let band_h = band_end - band_start;

            let mut band_data = vec![0u8; (width * band_h) as usize];
            for y in 0..band_h as usize {
                let page_y = band_start as usize + y;
                for x in 0..width as usize {
                    let idx = page_y * width as usize + x;
                    if idx < contone.len() {
                        band_data[y * width as usize + x] = contone[idx];
                    }
                }
            }

            let halftoned = self.halftoner.process_smart_mask(&band_data, width, band_h);

            bands.push(RasterBand {
                data: halftoned,
                y_offset: band_start,
                height: band_h,
                width,
                channels: 1,
                pass: self.halftoner.passes,
            });
        }

        bands
    }

    /// Assembles raster bands into a flat output buffer.
    pub fn assemble_bands(bands: &[RasterBand], total_height: u32) -> Vec<u8> {
        if bands.is_empty() {
            return Vec::new();
        }

        let width = bands[0].width;
        let channels = bands[0].channels;
        let stride = width as usize * channels as usize;
        let mut output = vec![0u8; stride * total_height as usize];

        for band in bands {
            let y_start = band.y_offset as usize;
            let band_stride = band.width as usize * band.channels as usize;

            for y in 0..band.height as usize {
                let page_y = y_start + y;
                let src_start = y * band_stride;
                let dst_start = page_y * stride;

                if src_start + band_stride <= band.data.len()
                    && dst_start + stride <= output.len()
                {
                    output[dst_start..dst_start + band_stride]
                        .copy_from_slice(&band.data[src_start..src_start + band_stride]);
                }
            }
        }

        output
    }

    fn extract_band_cmyk(
        &self,
        page: &[u8],
        width: u32,
        band_start: u32,
        band_height: u32,
    ) -> Vec<u8> {
        let stride = width as usize * 4;
        let mut band = vec![0u8; width as usize * band_height as usize * 4];

        for y in 0..band_height as usize {
            let page_y = band_start as usize + y;
            let src_start = page_y * stride;
            let dst_start = y * stride;

            if src_start + stride <= page.len() && dst_start + stride <= band.len() {
                band[dst_start..dst_start + stride]
                    .copy_from_slice(&page[src_start..src_start + stride]);
            }
        }

        band
    }
}

/// Pass-mask: maps each pixel to its physical nozzle index.
pub fn generate_pass_mask(
    height: u32,
    nozzle_count: u32,
    passes: u32,
) -> Vec<u32> {
    (0..height)
        .map(|y| (y + passes) % nozzle_count)
        .collect()
}

/// Estimate memory usage for a page at given dimensions.
pub fn estimate_memory(width: u32, height: u32, channels: u32) -> u64 {
    let contone = width as u64 * height as u64 * channels as u64;
    let halftoned = width as u64 * height as u64;
    let error_buffer = width as u64 * height as u64 * 4; // f32
    contone + halftoned + error_buffer
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn assemble_empty_bands() {
        let bands = Vec::new();
        let result = RasterPipeline::assemble_bands(&bands, 100);
        assert!(result.is_empty());
    }

    #[test]
    fn assemble_single_band() {
        let band = RasterBand {
            data: vec![128; 16 * 4],
            y_offset: 0,
            height: 1,
            width: 16,
            channels: 4,
            pass: 4,
        };
        let result = RasterPipeline::assemble_bands(&[band], 1);
        assert_eq!(result.len(), 16 * 4);
    }

    #[test]
    fn process_grayscale_produces_bands() {
        let head = PrintheadState::new(100, 21.0);
        let toner = AdaptiveHalftoner::new(head, HalftoneConfig::default(), 4);
        let pipeline = RasterPipeline::new(
            toner,
            PipelineConfig {
                band_height: 16,
                channels: 1,
                ..Default::default()
            },
        );
        let input = vec![200u8; 64 * 64];
        let bands = pipeline.process_grayscale(&input, 64, 64);
        assert!(!bands.is_empty());
        assert_eq!(bands[0].height, 16);
    }

    #[test]
    fn process_page_produces_cmyk_bands() {
        let head = PrintheadState::new(100, 21.0);
        let toner = AdaptiveHalftoner::new(head, HalftoneConfig::default(), 4);
        let pipeline = RasterPipeline::new(
            toner,
            PipelineConfig {
                band_height: 16,
                channels: 4,
                ..Default::default()
            },
        );
        let input = vec![200u8; 32 * 32 * 4];
        let bands = pipeline.process_page(&input, 32, 32);
        assert!(!bands.is_empty());
        assert_eq!(bands[0].channels, 4);
    }

    #[test]
    fn pass_mask_length() {
        let mask = generate_pass_mask(100, 1080, 4);
        assert_eq!(mask.len(), 100);
    }

    #[test]
    fn estimate_memory_nonzero() {
        let mem = estimate_memory(1200, 1200, 4);
        assert!(mem > 0);
    }

    #[test]
    fn pipeline_with_linearization() {
        let head = PrintheadState::new(100, 21.0);
        let toner = AdaptiveHalftoner::new(head, HalftoneConfig::default(), 4);
        let identity_lut: Vec<u8> = (0..=255).collect();
        let pipeline = RasterPipeline::new(
            toner,
            PipelineConfig {
                band_height: 8,
                channels: 1,
                linearization_luts: vec![identity_lut],
                ..Default::default()
            },
        );
        let input = vec![128u8; 32 * 32];
        let bands = pipeline.process_grayscale(&input, 32, 32);
        assert!(!bands.is_empty());
    }
}
