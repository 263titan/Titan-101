// ─────────────────────────────────────────────────────────────────────────────
// Titan Multi-Pass Interlacer — Wave-Feathering Anti-Banding Engine
//
// Splits a continuous-tone 2-bit variable-dot buffer into N distinct pass
// sub-buffers using sinusoidal/Gaussian feathering masks at pass boundaries.
//
// CONSERVATION LAW: For every pixel (x, y): Σ Weight_pass(p, x, y) = 1.0
// Guarantee: Exactly 1 pass fires each 2-bit dot → 0% density shift, 0% moiré.
//
// ARCHITECTURE:
//   Contone CMYK → Adaptive Halftoner → [MultiPassInterlacer] → N pass buffers
//                                                               ↓
//                                                     BYHX Spooler (per-pass)
// ─────────────────────────────────────────────────────────────────────────────

use serde::{Deserialize, Serialize};
use std::f32::consts::PI;

/// Feathering curve profiles for anti-banding pass transition.
///
/// Each profile defines how nozzle firing weight transitions from 0% → 100%
/// at pass boundaries. The conservation law ensures total weight across all
/// passes sums to exactly 1.0 for every nozzle position.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum FeatherProfile {
    /// Linear interpolation: `w = t`. Simplest, acceptable for low-pass modes.
    Linear,
    /// Sinusoidal: `w = sin²(πt/2)`. Industry standard — smooth C¹ transition.
    Sinusoidal,
    /// Gaussian: `w = exp(-0.5 * ((1-t) * 3)²)`. Aggressive fade, best for ≥8-pass.
    Gaussian,
    /// No feathering — rectangular pass boundaries. Fastest, highest banding risk.
    None,
}

/// Configuration for the multi-pass interlacer.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InterlaceConfig {
    /// Number of physical passes (2, 4, 8, or 16).
    pub pass_count: usize,
    /// Total nozzle count on the printhead (e.g. 3200 for Epson I3200).
    pub nozzle_count: usize,
    /// Feathering curve profile.
    pub feather_profile: FeatherProfile,
    /// Percentage of nozzle array used for boundary overlap (0.0–0.5).
    /// E.g. 0.25 means the top/bottom 25% of nozzles blend between passes.
    pub feather_percentage: f32,
}

impl Default for InterlaceConfig {
    fn default() -> Self {
        Self {
            pass_count: 4,
            nozzle_count: 3200,
            feather_profile: FeatherProfile::Sinusoidal,
            feather_percentage: 0.25,
        }
    }
}

/// Multi-pass interlacer with wave-feathering mask generation.
///
/// Processes a packed 2-bit variable-dot buffer and distributes each dot
/// deterministically to one of N pass sub-buffers using spatial blue-noise
/// thresholding and feathering-weighted probability assignment.
pub struct MultiPassInterlacer {
    config: InterlaceConfig,
    step_nozzles: usize,
}

impl MultiPassInterlacer {
    /// Creates a new interlacer with the given configuration.
    ///
    /// # Panics
    /// Panics if `pass_count` is 0 or `nozzle_count` is not divisible by `pass_count`.
    pub fn new(config: InterlaceConfig) -> Self {
        assert!(config.pass_count > 0, "Pass count must be > 0");
        assert!(
            config.nozzle_count.is_multiple_of(config.pass_count),
            "Nozzle count ({}) must be divisible by pass count ({})",
            config.nozzle_count,
            config.pass_count
        );

        let step_nozzles = config.nozzle_count / config.pass_count;

        Self {
            config,
            step_nozzles,
        }
    }

    /// Calculates the nozzle firing weight `W(p, nozzle_y)` for a given
    /// nozzle index relative to the physical printhead.
    ///
    /// At the top and bottom edges of the nozzle array, the weight fades
    /// from 0% to 100% according to the configured feathering profile.
    /// The center region fires at full 100% weight.
    #[inline]
    pub fn calculate_nozzle_weight(&self, nozzle_idx: usize) -> f32 {
        if self.config.feather_profile == FeatherProfile::None {
            return 1.0;
        }

        let total = self.config.nozzle_count as f32;
        let y = nozzle_idx as f32;
        let feather_zone = total * self.config.feather_percentage;

        if feather_zone <= 0.0 {
            return 1.0;
        }

        // Top edge: fade-in from 0% to 100%
        if y < feather_zone {
            let t = y / feather_zone;
            return match self.config.feather_profile {
                FeatherProfile::Linear => t,
                FeatherProfile::Sinusoidal => (t * PI * 0.5).sin().powi(2),
                FeatherProfile::Gaussian => (-0.5 * ((1.0 - t) * 3.0).powi(2)).exp(),
                FeatherProfile::None => 1.0,
            };
        }

        // Bottom edge: fade-out from 100% to 0%
        if y > (total - feather_zone) {
            let t = (total - y) / feather_zone;
            return match self.config.feather_profile {
                FeatherProfile::Linear => t,
                FeatherProfile::Sinusoidal => (t * PI * 0.5).sin().powi(2),
                FeatherProfile::Gaussian => (-0.5 * ((1.0 - t) * 3.0).powi(2)).exp(),
                FeatherProfile::None => 1.0,
            };
        }

        // Center region: full output
        1.0
    }

    /// Precomputes the nozzle weight array for the entire printhead.
    pub fn nozzle_weights(&self) -> Vec<f32> {
        (0..self.config.nozzle_count)
            .map(|idx| self.calculate_nozzle_weight(idx))
            .collect()
    }

    /// Fast spatial hash producing a deterministic pseudo-random threshold
    /// in the range [0.0, 1.0). Used for blue-noise dot assignment.
    #[inline]
    fn spatial_threshold(x: usize, y: usize) -> f32 {
        let mut h = (x as u32).wrapping_mul(0x45d9f3b) ^ (y as u32).wrapping_mul(0x119de1f3);
        h = ((h >> 16) ^ h).wrapping_mul(0x45d9f3b);
        h = (h >> 16) ^ h;
        (h as f32) / (u32::MAX as f32)
    }

    /// Splits a packed 2-bit variable-dot channel buffer into N distinct
    /// pass sub-buffers.
    ///
    /// **Input:** Packed 2-bit dot buffer (4 pixels per byte, MSB-first).
    /// Each pixel's 2-bit code: `00`=off, `01`=small, `10`=medium, `11`=large.
    ///
    /// **Output:** `Vec` of N pass buffers, each with the same packed layout.
    /// Every non-zero dot from the input appears in exactly one output buffer
    /// (conservation guarantee).
    pub fn split_channel_into_passes(
        &self,
        packed_dots: &[u8],
        width: usize,
        height: usize,
    ) -> Vec<Vec<u8>> {
        let n_passes = self.config.pass_count;
        let bytes_per_line = width.div_ceil(4);
        let mut pass_buffers = vec![vec![0u8; bytes_per_line * height]; n_passes];

        // Precompute nozzle weights across the printhead array
        let weights = self.nozzle_weights();

        for y in 0..height {
            let line_byte_start = y * bytes_per_line;

            for x in 0..width {
                let byte_idx = line_byte_start + (x / 4);
                let bit_shift = 6 - ((x % 4) * 2);

                // Extract 2-bit dot code (00, 01, 10, 11)
                let dot_code = (packed_dots[byte_idx] >> bit_shift) & 0b11;

                if dot_code == 0b00 {
                    continue; // Skip empty pixels
                }

                // Compute pass weights for this physical scanline
                let mut pass_weights = [0.0f32; 16]; // Max 16 passes
                let mut sum_weights = 0.0f32;

                for (p, pw) in pass_weights.iter_mut().enumerate().take(n_passes) {
                    // Calculate relative nozzle position for pass p
                    let nozzle_y = (y + p * self.step_nozzles) % self.config.nozzle_count;
                    let w = weights[nozzle_y];
                    *pw = w;
                    sum_weights += w;
                }

                // Normalize pass weights so total probability = 1.0
                let threshold = Self::spatial_threshold(x, y);
                let mut accum = 0.0f32;
                let mut selected_pass = n_passes - 1;

                if sum_weights > 0.0 {
                    for (p, &pw) in pass_weights.iter().enumerate().take(n_passes) {
                        accum += pw / sum_weights;
                        if threshold < accum {
                            selected_pass = p;
                            break;
                        }
                    }
                }

                // Write dot code into selected pass buffer
                pass_buffers[selected_pass][byte_idx] |= dot_code << bit_shift;
            }
        }

        pass_buffers
    }

    /// Splits all 4 CMYK channels into pass sub-buffers.
    ///
    /// **Input:** 4 packed 2-bit buffers in CMYK order: `[C, M, Y, K]`.
    /// **Output:** `Vec` of N pass groups, each containing 4 channel buffers.
    pub fn split_cmyk_into_passes(
        &self,
        cmyk_packed: &[Vec<u8>],
        width: usize,
        height: usize,
    ) -> Vec<Vec<Vec<u8>>> {
        let n_passes = self.config.pass_count;
        let channel_passes: Vec<Vec<Vec<u8>>> = (0..4)
            .map(|ch| self.split_channel_into_passes(&cmyk_packed[ch], width, height))
            .collect();

        // Transpose: from [channel][pass] → [pass][channel]
        let mut result = Vec::with_capacity(n_passes);
        for (p, _) in channel_passes[0].iter().enumerate().take(n_passes) {
            let pass_group: Vec<Vec<u8>> = (0..4).map(|ch| channel_passes[ch][p].clone()).collect();
            result.push(pass_group);
        }
        result
    }

    /// Returns the interlace configuration.
    pub fn config(&self) -> &InterlaceConfig {
        &self.config
    }

    /// Returns the step size in nozzles per pass.
    pub fn step_nozzles(&self) -> usize {
        self.step_nozzles
    }
}

/// Lightweight stats for a split operation (returned alongside pass buffers).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InterlaceStats {
    pub total_dots: u64,
    pub dots_per_pass: Vec<u64>,
    pub conservation_ok: bool,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_conservation_of_dots_4pass() {
        let config = InterlaceConfig {
            pass_count: 4,
            nozzle_count: 3200,
            feather_profile: FeatherProfile::Sinusoidal,
            feather_percentage: 0.25,
        };
        let interlacer = MultiPassInterlacer::new(config);

        let width = 64;
        let height = 64;
        let bytes_per_line = (width + 3) / 4;
        let mut input_dots = vec![0u8; bytes_per_line * height];

        // Fill test pattern with 2-bit large drops (0b11)
        for byte in input_dots.iter_mut() {
            *byte = 0b11_11_11_11;
        }

        let passes = interlacer.split_channel_into_passes(&input_dots, width, height);
        assert_eq!(passes.len(), 4);

        // Verify every drop was assigned to exactly one pass without loss
        for y in 0..height {
            for x in 0..width {
                let byte_idx = y * bytes_per_line + (x / 4);
                let shift = 6 - ((x % 4) * 2);

                let mut total_fires = 0;
                for p in 0..4 {
                    let code = (passes[p][byte_idx] >> shift) & 0b11;
                    if code == 0b11 {
                        total_fires += 1;
                    }
                }
                assert_eq!(
                    total_fires, 1,
                    "Pixel at ({}, {}) was fired {} times instead of exactly 1!",
                    x, y, total_fires
                );
            }
        }
    }

    #[test]
    fn test_conservation_of_dots_2pass() {
        let config = InterlaceConfig {
            pass_count: 2,
            nozzle_count: 1280,
            feather_profile: FeatherProfile::Linear,
            feather_percentage: 0.3,
        };
        let interlacer = MultiPassInterlacer::new(config);

        let width = 128;
        let height = 32;
        let bytes_per_line = (width + 3) / 4;
        let mut input_dots = vec![0u8; bytes_per_line * height];

        // Mix of small/medium/large drops
        for (i, byte) in input_dots.iter_mut().enumerate() {
            *byte = match i % 4 {
                0 => 0b01_01_01_01, // all small
                1 => 0b10_10_10_10, // all medium
                2 => 0b11_11_11_11, // all large
                _ => 0b01_10_11_01, // mixed
            };
        }

        let passes = interlacer.split_channel_into_passes(&input_dots, width, height);
        assert_eq!(passes.len(), 2);

        for y in 0..height {
            for x in 0..width {
                let byte_idx = y * bytes_per_line + (x / 4);
                let shift = 6 - ((x % 4) * 2);
                let input_code = (input_dots[byte_idx] >> shift) & 0b11;

                let mut total_fires = 0;
                let mut fired_code = 0u8;
                for p in 0..2 {
                    let code = (passes[p][byte_idx] >> shift) & 0b11;
                    if code != 0b00 {
                        total_fires += 1;
                        fired_code = code;
                    }
                }
                assert_eq!(
                    total_fires, 1,
                    "Pixel ({},{}) fired {} times",
                    x, y, total_fires
                );
                assert_eq!(
                    fired_code, input_code,
                    "Pixel ({},{}) dot code changed",
                    x, y
                );
            }
        }
    }

    #[test]
    fn test_empty_buffer_produces_empty_passes() {
        let config = InterlaceConfig {
            pass_count: 4,
            nozzle_count: 3200,
            feather_profile: FeatherProfile::Gaussian,
            feather_percentage: 0.2,
        };
        let interlacer = MultiPassInterlacer::new(config);

        let width = 32;
        let height = 16;
        let bytes_per_line = (width + 3) / 4;
        let input_dots = vec![0u8; bytes_per_line * height];

        let passes = interlacer.split_channel_into_passes(&input_dots, width, height);
        for pass in &passes {
            assert!(
                pass.iter().all(|&b| b == 0),
                "Empty input should produce empty passes"
            );
        }
    }

    #[test]
    fn test_no_feather_profile() {
        let config = InterlaceConfig {
            pass_count: 2,
            nozzle_count: 640,
            feather_profile: FeatherProfile::None,
            feather_percentage: 0.0,
        };
        let interlacer = MultiPassInterlacer::new(config);

        // All nozzle weights should be 1.0
        let weights = interlacer.nozzle_weights();
        for w in &weights {
            assert_eq!(
                *w, 1.0,
                "No-feather profile should give weight 1.0 everywhere"
            );
        }
    }

    #[test]
    fn test_sinusoidal_weights_symmetry() {
        let config = InterlaceConfig {
            pass_count: 4,
            nozzle_count: 3200,
            feather_profile: FeatherProfile::Sinusoidal,
            feather_percentage: 0.25,
        };
        let interlacer = MultiPassInterlacer::new(config);
        let weights = interlacer.nozzle_weights();

        // Verify symmetry: weight[i] should approximately equal weight[N-1-i]
        // (small asymmetry at edges is expected due to discrete nozzle indexing)
        let n = weights.len();
        for i in 0..n / 2 {
            let diff = (weights[i] - weights[n - 1 - i]).abs();
            assert!(
                diff < 0.02,
                "Weights not symmetric at {}: {} vs {}",
                i,
                weights[i],
                weights[n - 1 - i]
            );
        }

        // Center should be 1.0
        let center = n / 2;
        assert!(
            (weights[center] - 1.0).abs() < 1e-6,
            "Center weight should be 1.0, got {}",
            weights[center]
        );
    }

    #[test]
    fn test_cmyk_split_transpose() {
        let config = InterlaceConfig {
            pass_count: 2,
            nozzle_count: 640,
            feather_profile: FeatherProfile::Sinusoidal,
            feather_percentage: 0.2,
        };
        let interlacer = MultiPassInterlacer::new(config);

        let width = 16;
        let height = 8;
        let bytes_per_line = (width + 3) / 4;
        let cmyk: Vec<Vec<u8>> = (0..4)
            .map(|ch| {
                let mut buf = vec![0u8; bytes_per_line * height];
                for byte in buf.iter_mut() {
                    *byte = 0b01_01_01_01 << ch; // Different dot density per channel
                }
                buf
            })
            .collect();

        let result = interlacer.split_cmyk_into_passes(&cmyk, width, height);
        assert_eq!(result.len(), 2, "Should have 2 pass groups");
        assert_eq!(result[0].len(), 4, "Each pass group should have 4 channels");
        assert_eq!(result[1].len(), 4, "Each pass group should have 4 channels");
    }

    #[test]
    fn test_step_nozzles() {
        let config = InterlaceConfig {
            pass_count: 4,
            nozzle_count: 3200,
            feather_profile: FeatherProfile::Sinusoidal,
            feather_percentage: 0.25,
        };
        let interlacer = MultiPassInterlacer::new(config);
        assert_eq!(interlacer.step_nozzles(), 800);
    }

    #[test]
    #[should_panic(expected = "Pass count must be > 0")]
    fn test_zero_pass_count_panics() {
        let config = InterlaceConfig {
            pass_count: 0,
            nozzle_count: 3200,
            feather_profile: FeatherProfile::Sinusoidal,
            feather_percentage: 0.25,
        };
        MultiPassInterlacer::new(config);
    }

    #[test]
    #[should_panic(expected = "divisible by pass count")]
    fn test_indivisible_nozzle_count_panics() {
        let config = InterlaceConfig {
            pass_count: 3,
            nozzle_count: 3200,
            feather_profile: FeatherProfile::Sinusoidal,
            feather_percentage: 0.25,
        };
        MultiPassInterlacer::new(config);
    }
}
