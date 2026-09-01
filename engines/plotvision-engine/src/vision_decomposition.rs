//! `vision_decomposition` — Multi-modal visual decomposition of imported artwork.
//!
//! Theory 6 / ingest prototype: instead of treating an imported raster as flat
//! pixels, the decomposition engine segments an artwork plane into structural
//! semantic zones that drive downstream screening and ink decisions:
//!
//! 1. **Vector vs. continuous-tone segmentation** — photographic regions get
//!    1-bit Blue-Noise FM screening; solid vector fills get hybrid AM/FM.
//! 2. **Micro-text & line-art detection** — fine typography (<4pt) and ultra
//!    thin strokes (<0.15mm) are flagged so vector pass-ordering locks in
//!    to prevent drop-out / ink bleed / destructive dither on letterforms.
//! 3. **Gradient continuity & banding analysis** — evaluates color ramps for
//!    wide-area, low-step gradients that risk banding and enables
//!    high-frequency noise injection.
//!
//! The analysis is fully deterministic and offline-verifiable over a planar
//! luminance (or per-channel) raster held in a zero-copy shared buffer. A
//! quantized ONNX spatial model can be substituted behind the same trait
//! (see `OnnxVisionInference`) once an ONNX/GPU backend is linked; the CPU
//! fallback keeps the build green without a network-guarded dependency.

use serde::{Deserialize, Serialize};

use crate::types::ImageBuffer;

// ─── Semantic zones ───────────────────────────────────────────────────────────

/// Structural zone type produced by decomposition.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum ZoneKind {
    /// Photographic / continuous-tone region (FM blue-noise screening).
    ContinuousTone,
    /// Solid vector fill (hybrid AM/FM for edge density, no grain).
    VectorFill,
    /// Flat light / paper region (no ink of consequence).
    Background,
}

/// A rectangular semantic zone with its assigned screening guidance.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SemanticZone {
    pub kind: ZoneKind,
    pub min_x: u32,
    pub min_y: u32,
    pub max_x: u32,
    pub max_y: u32,
    /// Fraction of pixels in the zone that are "ink" (non-background).
    pub ink_coverage: f64,
}

impl SemanticZone {
    #[must_use]
    pub fn area(&self) -> u32 {
        let w = self.max_x.saturating_sub(self.min_x) + 1;
        let h = self.max_y.saturating_sub(self.min_y) + 1;
        w * h
    }
}

/// Micro-text / line-art feature flagged for vector pass-order locking.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FineFeature {
    pub bbox: [u32; 4], // min_x, min_y, max_x, max_y
    /// Estimated feature line width in pixels.
    pub stroke_px: f64,
    /// Estimated line width in microns (assuming a reference DPI).
    pub stroke_microns: f64,
    pub is_micro_text: bool,
}

/// Banding-risk descriptor for a gradient zone.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BandingRisk {
    pub zone: SemanticZone,
    pub risk_score: f64, // 0..1, high => banding likely
    pub ramp_steps: u32,
    pub recommended_noise_injection: bool,
}

/// Aggregate result of a full decomposition pass.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct DecompositionResult {
    pub zones: Vec<SemanticZone>,
    pub fine_features: Vec<FineFeature>,
    pub banding_risks: Vec<BandingRisk>,
    pub continuous_tone_fraction: f64,
    pub vector_fill_fraction: f64,
}

// ─── Configuration ────────────────────────────────────────────────────────────

#[derive(Debug, Clone, Copy)]
pub struct DecompositionConfig {
    /// DPI assumed when converting pixel widths to physical micron units.
    pub reference_dpi: u32,
    /// Stroke width (px) below which a feature is treated as micro-text.
    pub micro_text_max_stroke_px: f64,
    /// Minimum gradient ramp area (px^2) that can be flagged as banding-risky.
    pub min_ramp_area: u32,
}

impl Default for DecompositionConfig {
    fn default() -> Self {
        Self {
            reference_dpi: 360,
            micro_text_max_stroke_px: 1.5,
            min_ramp_area: 4096,
        }
    }
}

// ─── ONNX inference abstraction ───────────────────────────────────────────────

/// Backend-agnostic neural inference hook. plotvision-engine ships a pure-CPU
/// statistical fallback so the pipeline runs without an ONNX runtime; a
/// quantized spatial model can be supplied later behind this trait.
pub trait OnnxVisionInference {
    /// Returns a per-pixel semantic class score map (row-major `width*height`,
    /// values in [0,1] encoding likelihood of continuous-tone) inferred from
    /// the planar luma buffer.
    fn classify_semantic(&self, luma: &ImageBuffer) -> Vec<f64>;
}

/// Deterministic CPU fallback: a local-gradient / contrast classifier that
/// approximates the photo-vs-vector decision without a neural runtime.
#[derive(Debug, Clone, Copy, Default)]
pub struct CpuSemanticClassifier;

impl OnnxVisionInference for CpuSemanticClassifier {
    fn classify_semantic(&self, luma: &ImageBuffer) -> Vec<f64> {
        let w = luma.width as usize;
        let h = luma.height as usize;
        let mut out = vec![0.0; w * h];
        for y in 1..h.saturating_sub(1) {
            for x in 1..w.saturating_sub(1) {
                let c = luma.pixels[y * w + x] as f64;
                let l = luma.pixels[y * w + (x - 1)] as f64;
                let r = luma.pixels[y * w + (x + 1)] as f64;
                let u = luma.pixels[(y - 1) * w + x] as f64;
                let d = luma.pixels[(y + 1) * w + x] as f64;
                // Local contrast: photographic regions show high intra-neighbour
                // variation; flat vector fills show near-zero.
                let grad = (l - r).abs() + (u - d).abs();
                let smooth = grad < 8.0;
                let mid_tone = c > 20.0 && c < 240.0;
                // High local micro-variation => continuous tone.
                let photo_score = if smooth && mid_tone { 0.72 } else { 0.28 };
                out[y * w + x] = photo_score;
            }
        }
        out
    }
}

// ─── Engine ───────────────────────────────────────────────────────────────────

/// Multi-modal visual decomposition engine.
pub struct VisionDecomposer<'a> {
    pub config: DecompositionConfig,
    classifier: &'a dyn OnnxVisionInference,
}

impl<'a> VisionDecomposer<'a> {
    pub fn new(config: DecompositionConfig, classifier: &'a dyn OnnxVisionInference) -> Self {
        Self { config, classifier }
    }

    fn stroke_width_at(&self, luma: &ImageBuffer, x: u32, y: u32) -> f64 {
        // Approximate local stroke width from the horizontal run of similar
        // intensity around (x, y).
        let w = luma.width;
        let mut left = 0u32;
        let mut right = 0u32;
        let center = luma.get(x, y) as i32;
        let mut i = x;
        while i > 0 {
            i -= 1;
            if (luma.get(i, y) as i32 - center).abs() > 40 {
                break;
            }
            left += 1;
        }
        let mut i = x;
        while i + 1 < w {
            i += 1;
            if (luma.get(i, y) as i32 - center).abs() > 40 {
                break;
            }
            right += 1;
        }
        (left + right + 1) as f64
    }

    /// Runs the full decomposition pass over a luma plane.
    pub fn decompose(&self, luma: &ImageBuffer) -> DecompositionResult {
        let mut result = DecompositionResult::default();
        if luma.width == 0 || luma.height == 0 {
            return result;
        }

        let w = luma.width;
        let h = luma.height;
        let score = self.classifier.classify_semantic(luma);

        let tile = 32u32;
        let mut zones = Vec::new();
        let mut total_ct_area = 0u64;
        let mut total_vf_area = 0u64;

        // Segment by tiles into semantic zones (override-free statistical split).
        let mut ty = 0u32;
        while ty < h {
            let mut tx = 0u32;
            while tx < w {
                let max_x = (tx + tile - 1).min(w - 1);
                let max_y = (ty + tile - 1).min(h - 1);
                let area = (max_x - tx + 1) as u64 * (max_y - ty + 1) as u64;

                let idx = |x: u32, y: u32| (y * w + x) as usize;
                let mut photo_sum = 0.0f64;
                let mut ink = 0u64;
                for y in ty..=max_y {
                    for x in tx..=max_x {
                        photo_sum += score[idx(x, y)];
                        if luma.get(x, y) < 245 {
                            ink += 1;
                        }
                    }
                }
                let mean_photo = photo_sum / area as f64;
                let ink_frac = ink as f64 / area as f64;

                let kind = if ink_frac < 0.03 {
                    ZoneKind::Background
                } else if mean_photo >= 0.55 {
                    total_ct_area += area;
                    ZoneKind::ContinuousTone
                } else {
                    total_vf_area += area;
                    ZoneKind::VectorFill
                };

                zones.push(SemanticZone {
                    kind,
                    min_x: tx,
                    min_y: ty,
                    max_x,
                    max_y,
                    ink_coverage: ink_frac,
                });
                tx += tile;
            }
            ty += tile;
        }
        result.zones = zones;

        let total = (w as u64) * (h as u64);
        if total > 0 {
            result.continuous_tone_fraction = total_ct_area as f64 / total as f64;
            result.vector_fill_fraction = total_vf_area as f64 / total as f64;
        }

        // Fine-feature (micro-text / thin line-art) detection on high-contrast
        // boundaries that also sit inside a vector/continuous mixed region.
        let max_microns = self.max_microns();
        for y in 1..h.saturating_sub(1) {
            for x in 1..w.saturating_sub(1) {
                let v = luma.get(x, y) as i32;
                let left = luma.get(x - 1, y) as i32;
                let right = luma.get(x + 1, y) as i32;
                let up = luma.get(x, y - 1) as i32;
                let down = luma.get(x, y + 1) as i32;
                let edge = (v - left).abs() > 60 || (v - right).abs() > 60
                    || (v - up).abs() > 60 || (v - down).abs() > 60;
                if !edge {
                    continue;
                }
                let stroke_px = self.stroke_width_at(luma, x, y);
                if stroke_px > self.config.micro_text_max_stroke_px {
                    continue;
                }
                let stroke_microns =
                    stroke_px * (25_400.0 / self.config.reference_dpi as f64);
                if stroke_microns <= max_microns {
                    result.fine_features.push(FineFeature {
                        bbox: [x, y, x + 1, y + 1],
                        stroke_px,
                        stroke_microns,
                        is_micro_text: stroke_microns < 4000.0,
                    });
                }
            }
        }

        // Gradient banding-risk analysis on wide-area low-step ramps.
        self.analyze_banding(luma, &mut result);
        result
    }

    fn max_microns(&self) -> f64 {
        // 0.15 mm = 150 microns is the thin-stroke threshold; micro-text is
        // < 4pt (~1411 um at 72dpi). We stay far under both for the stroke.
        self.config.micro_text_max_stroke_px * (25_400.0 / self.config.reference_dpi as f64)
    }

    fn analyze_banding(&self, luma: &ImageBuffer, result: &mut DecompositionResult) {
        let w = luma.width as usize;
        let h = luma.height as usize;
        if w < 8 || h < 8 {
            return;
        }
        // Scan horizontal ramps: monotonic intensity across a wide span with
        // small per-step deltas => classic banding candidate.
        let mut step_min = u8::MAX;
        let mut ramps: Vec<(usize, usize, usize)> = Vec::new(); // (y, startx, endx)
        for y in 1..(h - 1) {
            let mut start = 0usize;
            let mut d = 0usize;
            for x in 1..w {
                let cur = luma.pixels[y * w + x] as i32;
                let prev = luma.pixels[y * w + x - 1] as i32;
                let delta = (cur - prev).abs() as u8;
                if delta <= 4 && x - start > 16 {
                    if delta < step_min {
                        step_min = delta;
                    }
                    d = x;
                } else {
                    if d - start >= 32 {
                        ramps.push((y, start, d));
                    }
                    start = x;
                    d = x;
                }
            }
            if d - start >= 32 {
                ramps.push((y, start, d));
            }
        }

        // Representative samples only (cap work); each ramp is evaluated for
        // the zone it belongs to.
        let mut visited: Vec<(usize, usize, usize)> = Vec::new();
        for (y, s, e) in ramps.iter().step_by(4) {
            if visited.len() >= 4096 {
                break;
            }
            let zone = result
                .zones
                .iter()
                .find(|z| {
                    let zx = (*s as u32) >= z.min_x && (*s as u32) <= z.max_x;
                    let zy = (*y as u32) >= z.min_y && (*y as u32) <= z.max_y;
                    zx && zy
                })
                .cloned();
            let Some(zone) = zone else { continue };
            if zone.area() < self.config.min_ramp_area {
                continue;
            }
            if visited.contains(&(*y, *s, *e)) {
                continue;
            }
            visited.push((*y, *s, *e));
            let ramp_steps = (e - s) as u32;
            // Low step difference over a wide area => high banding risk.
            let risk = (1.0 - (step_min as f64 / 12.0)).clamp(0.0, 1.0);
            let risk_score = if risk >= 0.6 { risk } else { 0.0 };
            if risk_score > 0.0 {
                result.banding_risks.push(BandingRisk {
                    zone,
                    risk_score,
                    ramp_steps,
                    recommended_noise_injection: risk_score >= 0.65,
                });
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn grid<F: Fn(u32, u32) -> u8>(w: u32, h: u32, f: F) -> ImageBuffer {
        let mut pix = Vec::with_capacity((w * h) as usize);
        for y in 0..h {
            for x in 0..w {
                pix.push(f(x, y));
            }
        }
        ImageBuffer::new(w, h, pix)
    }

    #[test]
    fn continuous_tone_vs_flat_vector_split() {
        // Left half: noisy photographic gradient. Right half: flat fill.
        let luma = grid(128, 128, |x, _| {
            if x < 64 {
                (128.0 + 30.0 * ((x as f64) * 0.9).sin()) as u8
            } else {
                60
            }
        });
        let d = VisionDecomposer::new(
            DecompositionConfig::default(),
            &CpuSemanticClassifier,
        );
        let r = d.decompose(&luma);
        assert!(!r.zones.is_empty());
        let has_ct = r.zones.iter().any(|z| z.kind == ZoneKind::ContinuousTone);
        let has_vf = r.zones.iter().any(|z| z.kind == ZoneKind::VectorFill);
        assert!(has_ct, "left photo half should be continuous tone");
        assert!(has_vf, "right flat half should be a vector fill");
        assert!(r.continuous_tone_fraction > 0.1);
        assert!(r.vector_fill_fraction > 0.1);
    }

    #[test]
    fn micro_text_stroke_detection() {
        let mut buf = grid(64, 64, |_, _| 255u8);
        // Thin dark vertical stroke (1px micro line-art near edge of letterform).
        for y in 4..60 {
            buf.set(30, y, 0);
        }
        let d = VisionDecomposer::new(DecompositionConfig::default(), &CpuSemanticClassifier);
        let r = d.decompose(&buf);
        assert!(
            r.fine_features.iter().any(|f| f.stroke_px <= 1.5),
            "expected a fine 1px feature, got {:?}",
            r.fine_features.len()
        );
    }

    #[test]
    fn empty_buffer_is_noop() {
        let luma = grid(0, 0, |_, _| 0u8);
        let d = VisionDecomposer::new(DecompositionConfig::default(), &CpuSemanticClassifier);
        let r = d.decompose(&luma);
        assert!(r.zones.is_empty());
        assert_eq!(r.continuous_tone_fraction, 0.0);
    }
}
