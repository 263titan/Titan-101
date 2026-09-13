//! Three-Tier Production Screening Engine — CLASSIC / ADVANCED / TITAN AUTO-SCREEN™
//!
//! Replaces the legacy inline Bayer/Floyd-Steinberg dither of the N-API bridge
//! with a physics-aware, multi-bit droplet placement engine. Validated algorithm
//! reference: `engines/titanrippen/src/screening.cpp` (C++).
//!
//! ```text
//! Contone CMYK → (GCR + Ink Limit) → Tier strategy → Pass weave → Drop matrix
//!                                          ▲
//!                              TITAN AUTO-SCREEN™ (job-aware selection)
//! ```
//!
//! Three tiers:
//! - **CLASSIC**  — traditional AM (Bayer / rosette with screen angles) and
//!   single-bit error diffusion (Floyd-Steinberg / adaptive) for baseline devices.
//! - **ADVANCED** — next-gen multi-bit screening: VSDT variable droplet,
//!   blue/green-noise FM, XM cross-modulated AM/FM hybrid, ring/micro-dot, with
//!   dynamic GCR + TAC ink limiting and integrated pass interleave.
//! - **TITAN AUTO-SCREEN™** — an `AutoScreenSelector` that reads the job profile
//!   (resolution, substrate dot-gain, media absorbency, ink channels, content
//!   type) and selects + configures the optimal strategy automatically.

use rayon::prelude::*;
use serde::{Deserialize, Serialize};

/// Dimension tier of the screening strategy.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Tier {
    /// Baseline AM / error-diffusion screening.
    Classic,
    /// Next-gen multi-bit FM / VSDT / hybrid screening.
    Advanced,
    /// Auto-selected screening driven by TITAN AUTO-SCREEN™.
    Titan,
}

/// Concrete screening technology.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum ScreenKind {
    // ── CLASSIC tier ──────────────────────────────────────────────
    /// Classic AM rosette with per-channel rotated supercells (halftone angles).
    AmRosette,
    /// Ordered Bayer dither (2×2 / 4×4 / 8×8).
    Bayer,
    /// Single-bit Floyd-Steinberg error diffusion.
    FloydSteinberg,
    /// Single-bit adaptive error diffusion (nozzle-aware threshold modulation).
    AdaptiveErrorDiff,
    // ── ADVANCED tier ─────────────────────────────────────────────
    /// Blue-noise 2nd-gen stochastic (FM).
    BlueNoise,
    /// Green-noise 2nd-gen stochastic (absorbent substrates).
    GreenNoise,
    /// Variable Droplet multi-density screening (multi-bit).
    Vsdt,
    /// Cross-modulated AM/FM hybrid.
    XmHybrid,
    /// Ring / concentric micro-dot (TAC / ink optimization).
    MicroDot,

    /// Placeholder mode — engine resolves via the job profile (TITAN tier).
    Auto,
}

/// Output bit depth of the drop matrix.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum DropDepth {
    /// Legacy on/off (0/255 after scaling).
    OneBit = 1,
    /// 3 drop levels (e.g. 4.5 / 9 / 20 pL, Epson XP600 VSDT).
    TwoBit = 2,
    /// 15 drop levels (VSDT).
    FourBit = 4,
}

/// Droplet geometry for VSDT-capable heads.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DropSpec {
    /// Nominal droplet volumes per level, picoliters.
    pub pico_liters: Vec<f32>,
    /// Number of discrete drop levels.
    pub level_count: u8,
}

impl Default for DropSpec {
    fn default() -> Self {
        Self {
            pico_liters: vec![0.0, 4.5, 9.0, 20.0],
            level_count: 4,
        }
    }
}

impl DropSpec {
    /// Maximum representable level (0-based).
    #[inline]
    #[must_use]
    pub fn max_level(&self) -> u8 {
        self.level_count.saturating_sub(1)
    }

    /// Largest nominal droplet volume.
    #[must_use]
    pub fn max_drop_pl(&self) -> f32 {
        self.pico_liters.last().copied().unwrap_or(20.0)
    }
}

/// Full screening configuration.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScreenConfig {
    /// Chosen technology. `Auto` { } resolves through the job profile.
    pub kind: ScreenKind,
    /// Output bit depth.
    pub depth: DropDepth,
    /// Lines per inch for the AM component.
    pub lpi: u32,
    /// CMYK screen angles (degrees).
    pub screen_angles: [f32; 4],
    /// XM AM↔FM transition band (percent, lo/hi).
    pub xm_midtone_lo: f32,
    pub xm_midtone_hi: f32,
    /// Green-noise pairing radius (cells).
    pub green_pair_radius: f32,
    /// Total area coverage limit (percent).
    pub total_ink_limit: f32,
    /// Per-channel ink limit (percent).
    pub max_per_channel: f32,
    /// GCR black-start gray level (percent).
    pub black_start: f32,
    /// GCR maximum K substitution (percent).
    pub black_max: f32,
    /// Pass count for interleave.
    pub pass_count: u8,
    /// Deterministic noise seed.
    pub seed: u64,
    /// Bayer matrix order exponent (n for 2^n × 2^n).
    pub bayer_order: u8,
}

impl Default for ScreenConfig {
    fn default() -> Self {
        Self {
            kind: ScreenKind::Vsdt,
            depth: DropDepth::TwoBit,
            lpi: 175,
            screen_angles: [15.0, 75.0, 0.0, 45.0],
            xm_midtone_lo: 5.0,
            xm_midtone_hi: 95.0,
            green_pair_radius: 1.9,
            total_ink_limit: 320.0,
            max_per_channel: 100.0,
            black_start: 70.0,
            black_max: 100.0,
            pass_count: 4,
            seed: 0xC0FFEE,
            bayer_order: 3,
        }
    }
}

/// Job / device metadata used by TITAN AUTO-SCREEN™.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JobProfile {
    /// Output resolution in DPI.
    pub dpi: u32,
    /// Ink channels (4 = CMYK, ≥5 adds spot).
    pub channels: u8,
    /// Media absorbency 0..1 (0 = low/coated, 1 = high-absorbent/uncoated).
    pub media_absorbency: f32,
    /// Measured dot-gain at midtone (percent, e.g. 20.0 for 20% gain).
    pub dot_gain_percent: f32,
    /// Dominant content: "raster" | "vector" | "text" | "photo" | "mixed".
    pub content_type: String,
    /// True when rich-black / high-coverage output is expected (banner, signage).
    pub high_coverage: bool,
    /// Printhead native resolution (nozzles per inch), used for pass/VSDT bounds.
    pub native_resolution_dpi: u32,
    /// Number of physical print passes.
    pub pass_count: u8,
}

impl Default for JobProfile {
    fn default() -> Self {
        Self {
            dpi: 720,
            channels: 4,
            media_absorbency: 0.35,
            dot_gain_percent: 18.0,
            content_type: "mixed".to_string(),
            high_coverage: false,
            native_resolution_dpi: 720,
            pass_count: 4,
        }
    }
}

/// Ink accounting result.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct InkEstimate {
    /// Total ink dispensed (picoliters-equivalent of largest drop).
    pub cmy_total_pico_l: f64,
    /// Ink saved by GCR + VSDT + ring vs. naive 100% coverage.
    pub saved_pico_l: f64,
    /// Naive total (largest drop fired at every channel/pixel).
    pub total_area: f64,
    /// Cost relative to naive coverage (percent).
    pub cost_percent: f64,
    /// Per-channel dispensed ink (picoliters), channel order matches raster.
    pub per_channel_pico_l: Vec<f64>,
}

impl InkEstimate {
    /// Convenience percent saved.
    #[must_use]
    pub fn saved_percent(&self) -> f64 {
        if self.total_area > 0.0 {
            100.0 - (self.cmy_total_pico_l / self.total_area) * 100.0
        } else {
            0.0
        }
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
// Deterministic PRNG (PCG32) — port of the validated C++ reference
// ═══════════════════════════════════════════════════════════════════════════════

struct Pcg32 {
    state: u64,
    inc: u64,
}

impl Pcg32 {
    fn new(seed: u64) -> Self {
        Self {
            state: 0x0853_c49e_674f_ea9b_u64.wrapping_add(seed),
            inc: 0xda3e_39cb_94b9_5bdb,
        }
    }

    #[inline]
    fn next(&mut self) -> u32 {
        let old = self.state;
        self.state = old
            .wrapping_mul(6364136223846793005)
            .wrapping_add(self.inc | 1);
        let xorshifted = (((old >> 18) ^ old) >> 27) as u32;
        let rot = (old >> 59) as u32;
        xorshifted.rotate_right(rot)
    }

    #[inline]
    fn unit(&mut self) -> f32 {
        self.next() as f32 / 4_294_967_296.0
    }
}

/// Local-index helper for a row-major image with `channels` planes.
#[inline]
fn px(src: &[u8], width: usize, x: usize, y: usize, c: usize, channels: usize) -> u8 {
    let idx = (y * width + x) * channels + c;
    // Bounds-safe: reads only within the provided slice.
    *src.get(idx).unwrap_or(&0)
}

// ═══════════════════════════════════════════════════════════════════════════════
// Threshold-mask builders (periodic arrays used by FM / AM / XM strategies)
// ═══════════════════════════════════════════════════════════════════════════════

const MASK_PERIOD: usize = 64;

/// Build a blue-noise threshold mask via iterative void-and-cluster (port).
fn build_blue_noise_mask(seed: u64) -> Vec<f32> {
    let n = MASK_PERIOD;
    let cells = n * n;
    let mut mask = vec![0.0f32; cells];
    let mut rng = Pcg32::new(seed);

    // Seed ~8% random dots.
    let init_dots = (cells as f32 * 0.08) as usize;
    for _ in 0..init_dots {
        let x = (rng.unit() * n as f32) as usize % n;
        let y = (rng.unit() * n as f32) as usize % n;
        mask[y * n + x] = 1.0;
    }

    let local_density = |x: i64, y: i64, radius: f32| -> f32 {
        let r = radius.ceil() as i64;
        let mut sum = 0.0;
        for dy in -r..=r {
            for dx in -r..=r {
                let nx = (x + dx).rem_euclid(n as i64) as usize;
                let ny = (y + dy).rem_euclid(n as i64) as usize;
                let dist = ((dx * dx + dy * dy) as f32).sqrt();
                if dist <= radius {
                    sum += mask[ny * n + nx];
                }
            }
        }
        sum
    };

    let radius = 3.6f32;
    let mut order: Vec<usize> = (0..cells).collect();
    order.sort_by(|&a, &b| {
        let (ax, ay) = ((a % n) as i64, (a / n) as i64);
        let (bx, by) = ((b % n) as i64, (b / n) as i64);
        local_density(ax, ay, radius)
            .partial_cmp(&local_density(bx, by, radius))
            .unwrap_or(std::cmp::Ordering::Equal)
    });

    for (rank, &idx) in order.iter().enumerate() {
        let x = idx % n;
        let y = idx / n;
        mask[y * n + x] = rank as f32 / cells as f32;
    }

    mask
}

/// Build an AM supercell mask with ellipsoidal dot growth (port).
fn build_am_mask(cfg: &ScreenConfig) -> Vec<f32> {
    let n = MASK_PERIOD;
    let mut mask = vec![0.0f32; n * n];

    let lpi_ratio = if cfg.lpi > 0 {
        cfg.lpi as f32 / 175.0
    } else {
        1.0
    };
    // Clamp cells-per-period so the dot pitch spans ≥2 samples (avoids the
    // degenerate pitch=1 case where every pixel sits at a cell corner).
    let cells_per_dir = ((n as f32 / lpi_ratio) as usize).clamp(2, n / 2);
    let pitch = n as f32 / cells_per_dir as f32;

    for py in 0..n {
        for px in 0..n {
            let cx = pitch * ((px as f32 + 0.5) / pitch).floor() + 0.5 * pitch;
            let cy = pitch * ((py as f32 + 0.5) / pitch).floor() + 0.5 * pitch;
            let dx = (px as f32 - cx) / pitch;
            let dy = (py as f32 - cy) / pitch;
            let r = (dx * dx + dy * dy).sqrt();
            mask[py * n + px] = r.min(1.0);
        }
    }
    mask
}

// ═══════════════════════════════════════════════════════════════════════════════
// CLASSIC tier
// ═══════════════════════════════════════════════════════════════════════════════

/// Classic screening strategies: Bayer ordered dither, AM rosette, and
/// single-bit error diffusion (Floyd-Steinberg + adaptive).
pub struct ClassicScreener;

impl ClassicScreener {
    /// Recursively build an order-n Bayer matrix (cells 2^n × 2^n).
    #[must_use]
    pub fn bayer_matrix(order: u8) -> Vec<u16> {
        let n = 1usize << order;
        let mut m = vec![0u16; n * n];
        m[0] = 0;
        let mut size = 1usize;
        while size < n {
            // Snapshot the current block before overwriting the same array.
            let old = m[..size * size].to_vec();
            let new_stride = size * 2;
            for y in 0..size {
                for x in 0..size {
                    let v = old[y * size + x];
                    m[y * new_stride + x] = 4 * v;
                    m[y * new_stride + x + size] = 4 * v + 2;
                    m[(y + size) * new_stride + x] = 4 * v + 3;
                    m[(y + size) * new_stride + x + size] = 4 * v + 1;
                }
            }
            size *= 2;
        }
        m
    }

    /// Bayer ordered dither, 1-bit output on every channel.
    pub fn screen_bayer(
        src: &[u8],
        width: usize,
        _height: usize,
        channels: usize,
        cfg: &ScreenConfig,
        dst: &mut [u8],
    ) {
        let order = cfg.bayer_order.clamp(1, 4);
        let n = 1usize << order;
        let m = Self::bayer_matrix(order);
        let levels = (n * n) as u16;

        dst.par_chunks_mut(width * channels)
            .enumerate()
            .for_each(|(y, row)| {
                for x in 0..width {
                    let t = m[(y % n) * n + (x % n)] as f32 / levels as f32;
                    for c in 0..channels {
                        let v = px(src, width, x, y, c, channels) as f32 / 255.0;
                        row[x * channels + c] = if v > t { 255 } else { 0 };
                    }
                }
            });
    }

    /// AM rosette with per-channel rotated supercells, 1-bit.
    pub fn screen_am_rosette(
        src: &[u8],
        width: usize,
        _height: usize,
        channels: usize,
        cfg: &ScreenConfig,
        dst: &mut [u8],
    ) {
        let am = build_am_mask(cfg);
        let n = MASK_PERIOD;
        let speed = cfg.lpi as f32 / 175.0;

        dst.par_chunks_mut(width * channels)
            .enumerate()
            .for_each(|(y, row)| {
                for x in 0..width {
                    for c in 0..channels {
                        let angle = cfg.screen_angles[c.min(3)] * std::f32::consts::PI / 180.0;
                        let (cosa, sina) = angle.sin_cos();
                        let rx = x as f32 * cosa + y as f32 * sina;
                        let ry = -(x as f32) * sina + y as f32 * cosa;
                        let mx = (((rx * speed) as isize).rem_euclid(n as isize)) as usize;
                        let my = (((ry * speed) as isize).rem_euclid(n as isize)) as usize;
                        let t = am[my * n + mx];
                        let v = px(src, width, x, y, c, channels) as f32 / 255.0;
                        row[x * channels + c] = if v > t { 255 } else { 0 };
                    }
                }
            });
    }

    /// Floyd-Steinberg error diffusion, 1-bit per channel (serpentine optional).
    pub fn screen_floyd_steinberg(
        src: &[u8],
        width: usize,
        height: usize,
        channels: usize,
        dst: &mut [u8],
    ) {
        // Work in f32 error plane per channel; keep row buffers to bound memory.
        let mut cur = vec![0.0f32; width * channels];
        let mut next = vec![0.0f32; width * channels];
        let mut out_row = vec![0u8; width * channels];

        for y in 0..height {
            // Seed current row from source.
            for x in 0..width {
                for c in 0..channels {
                    cur[x * channels + c] = src[(y * width + x) * channels + c] as f32;
                }
            }
            next.iter_mut().for_each(|v| *v = 0.0);

            let serpentine = y % 2 == 1;
            for xi in 0..width {
                let x = if serpentine { width - 1 - xi } else { xi };
                let dir: isize = if serpentine { -1 } else { 1 };
                for c in 0..channels {
                    let v = cur[x * channels + c].clamp(0.0, 255.0);
                    let on = v > 127.5;
                    let val: u8 = if on { 255 } else { 0 };
                    out_row[x * channels + c] = val;
                    let err = v - if on { 255.0 } else { 0.0 };

                    let right = x as isize + dir;
                    let dst_idx = |nx: isize| -> Option<usize> {
                        if (0..width as isize).contains(&nx) {
                            Some(nx as usize * channels + c)
                        } else {
                            None
                        }
                    };

                    if let Some(i) = dst_idx(right) {
                        cur[i] += err * 7.0 / 16.0;
                    }
                    if y + 1 < height {
                        if let Some(i) = dst_idx(right - dir) {
                            next[i] += err * 3.0 / 16.0;
                        }
                        if let Some(i) = dst_idx(right) {
                            next[i] += err * 5.0 / 16.0;
                        }
                        if let Some(i) = dst_idx(right + dir) {
                            next[i] += err * 1.0 / 16.0;
                        }
                    }
                }
            }

            dst[y * width * channels..(y + 1) * width * channels].copy_from_slice(&out_row);
            std::mem::swap(&mut cur, &mut next);
        }
    }

    /// Adaptive single-bit error diffusion with nozzle-aware threshold
    /// modulation (delegates logic to the shared adaptive path).
    #[allow(clippy::too_many_arguments)]
    pub fn screen_adaptive_error_diff(
        src: &[u8],
        width: usize,
        height: usize,
        channels: usize,
        cfg: &ScreenConfig,
        dst: &mut [u8],
        head_severity: &[f32],
        nozzle_count: usize,
        pass: u32,
    ) {
        // Reuse the adaptive single-bit diffusion with the nozzle-health map.
        adaptive_single_bit(
            src,
            width,
            height,
            channels,
            dst,
            head_severity,
            nozzle_count,
            pass,
            cfg,
        );
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
// Adaptive single-bit diffusion (shared by CLASSIC Adaptive and nozzle-aware
// error diffusion). Threshold rises at defective nozzles and error redistributes.
// ═══════════════════════════════════════════════════════════════════════════════

#[doc(hidden)]
#[allow(clippy::too_many_arguments)]
pub(crate) fn adaptive_single_bit(
    src: &[u8],
    width: usize,
    height: usize,
    channels: usize,
    dst: &mut [u8],
    head_severity: &[f32],
    nozzle_count: usize,
    pass: u32,
    cfg: &ScreenConfig,
) {
    let base_threshold = cfg.max_per_channel / 100.0 * 255.0;
    let mut cur = vec![0.0f32; width * channels];
    let mut next = vec![0.0f32; width * channels];
    let mut out_row = vec![0u8; width * channels];

    for y in 0..height {
        let nozzle = if nozzle_count > 0 {
            (y as u32 + pass) % nozzle_count as u32
        } else {
            0
        };
        let severity = head_severity.get(nozzle as usize).copied().unwrap_or(0.0);

        // Dynamic threshold: dead nozzles never fire, deflected are raised.
        let threshold = if severity > 0.9 {
            f32::INFINITY
        } else if severity > 0.0 {
            base_threshold + severity * 1000.0
        } else {
            base_threshold
        };

        for x in 0..width {
            for c in 0..channels {
                cur[x * channels + c] = src[(y * width + x) * channels + c] as f32;
            }
        }
        next.iter_mut().for_each(|v| *v = 0.0);

        let serpentine = y % 2 == 1;
        for xi in 0..width {
            let x = if serpentine { width - 1 - xi } else { xi };
            let dir: isize = if serpentine { -1 } else { 1 };
            for c in 0..channels {
                let v = cur[x * channels + c].clamp(0.0, 255.0);
                let on = v >= threshold;
                let val: u8 = if on { 255 } else { 0 };
                out_row[x * channels + c] = val;
                let err = v - if on { 255.0 } else { 0.0 };

                let right = x as isize + dir;
                let dst_idx = |nx: isize| -> Option<usize> {
                    if (0..width as isize).contains(&nx) {
                        Some(nx as usize * channels + c)
                    } else {
                        None
                    }
                };

                if let Some(i) = dst_idx(right) {
                    cur[i] += err * 7.0 / 16.0;
                }
                if y + 1 < height {
                    if let Some(i) = dst_idx(right - dir) {
                        next[i] += err * 3.0 / 16.0;
                    }
                    if let Some(i) = dst_idx(right) {
                        next[i] += err * 5.0 / 16.0;
                    }
                    if let Some(i) = dst_idx(right + dir) {
                        next[i] += err * 1.0 / 16.0;
                    }
                }
            }
        }

        dst[y * width * channels..(y + 1) * width * channels].copy_from_slice(&out_row);
        std::mem::swap(&mut cur, &mut next);
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
// ADVANCED tier
// ═══════════════════════════════════════════════════════════════════════════════

/// ADVANCED screening strategies: VSDT, blue/green-noise FM, XM hybrid,
/// micro-dot, plus GCR/ink-limit and pass interleave helpers.
pub struct AdvancedScreener;

impl AdvancedScreener {
    /// Map continuous tone (0..1) to a droplet level for the given depth.
    #[inline]
    fn tone_to_drop_level(tone: f32, max_level: u8, depth: DropDepth) -> u8 {
        match depth {
            DropDepth::OneBit => {
                if tone >= 0.5 {
                    1
                } else {
                    0
                }
            }
            _ => {
                let levels = max_level as f32;
                let scaled = (tone * levels).floor().clamp(0.0, levels);
                scaled as u8
            }
        }
    }

    /// VSDT: multi-bit variable droplet screening (port of screenVsdt).
    pub fn screen_vsdt(
        src: &[u8],
        width: usize,
        _height: usize,
        channels: usize,
        cfg: &ScreenConfig,
        drops: &DropSpec,
        dst: &mut [u8],
    ) {
        let max_level = drops.max_level();
        let chan_limit = (cfg.max_per_channel / 100.0 * max_level as f32).floor() as u8;

        dst.par_chunks_mut(width * channels)
            .enumerate()
            .for_each(|(y, row)| {
                for x in 0..width {
                    for c in 0..channels {
                        let v = px(src, width, x, y, c, channels) as f32 / 255.0;
                        let level = Self::tone_to_drop_level(v, max_level, cfg.depth);
                        let level = level.min(chan_limit);
                        row[x * channels + c] = match cfg.depth {
                            DropDepth::OneBit => {
                                if level > 0 {
                                    255
                                } else {
                                    0
                                }
                            }
                            _ => level,
                        };
                    }
                }
            });
    }

    /// Blue/green noise FM screening (port of screenStochastic).
    pub fn screen_fm(
        src: &[u8],
        width: usize,
        _height: usize,
        channels: usize,
        cfg: &ScreenConfig,
        dst: &mut [u8],
    ) {
        let mask = build_blue_noise_mask(cfg.seed);
        let n = MASK_PERIOD;
        let green = cfg.kind == ScreenKind::GreenNoise;
        let period = if green {
            (cfg.green_pair_radius.max(2.0)) as usize
        } else {
            1
        };

        dst.par_chunks_mut(width * channels)
            .enumerate()
            .for_each(|(y, row)| {
                for x in 0..width {
                    for c in 0..channels {
                        let mx = (x / period) % n;
                        let my = (y / period) % n;
                        let t = mask[my * n + mx];
                        let v = px(src, width, x, y, c, channels) as f32 / 255.0;
                        row[x * channels + c] = if v > t { 255 } else { 0 };
                    }
                }
            });
    }

    /// XM cross-modulated AM/FM hybrid (port of screenXmHybrid).
    pub fn screen_xm_hybrid(
        src: &[u8],
        width: usize,
        _height: usize,
        channels: usize,
        cfg: &ScreenConfig,
        dst: &mut [u8],
    ) {
        let fm = build_blue_noise_mask(cfg.seed);
        let am = build_am_mask(cfg);
        let n = MASK_PERIOD;
        let lo = cfg.xm_midtone_lo / 100.0;
        let hi = cfg.xm_midtone_hi / 100.0;
        let speed = cfg.lpi as f32 / 175.0;

        dst.par_chunks_mut(width * channels)
            .enumerate()
            .for_each(|(y, row)| {
                for x in 0..width {
                    for c in 0..channels {
                        let v = px(src, width, x, y, c, channels) as f32 / 255.0;
                        let angle = cfg.screen_angles[c.min(3)] * std::f32::consts::PI / 180.0;
                        let (cosa, sina) = angle.sin_cos();

                        let dot = if v < lo || v > hi {
                            // FM in extremes.
                            let mx = (x % n) as isize;
                            let my = (y % n) as isize;
                            let ft = fm[my.rem_euclid(n as isize) as usize * n
                                + mx.rem_euclid(n as isize) as usize];
                            if v > hi {
                                // Shadow: modulate paper holes.
                                v > (1.0 - ft)
                            } else {
                                v > ft
                            }
                        } else {
                            // AM midtone.
                            let rx = x as f32 * cosa + y as f32 * sina;
                            let ry = -(x as f32) * sina + y as f32 * cosa;
                            let mx = ((rx * speed) as isize).rem_euclid(n as isize) as usize;
                            let my = ((ry * speed) as isize).rem_euclid(n as isize) as usize;
                            let t = am[my * n + mx];
                            v > t
                        };

                        row[x * channels + c] = if dot { 255 } else { 0 };
                    }
                }
            });
    }

    /// Ring / concentric micro-dot screening (port of screenRingDot).
    pub fn screen_micro_dot(
        src: &[u8],
        width: usize,
        _height: usize,
        channels: usize,
        cfg: &ScreenConfig,
        dst: &mut [u8],
    ) {
        let mask = build_blue_noise_mask(cfg.seed);
        let n = MASK_PERIOD;
        const RING_CUT: f32 = 0.42;

        dst.par_chunks_mut(width * channels)
            .enumerate()
            .for_each(|(y, row)| {
                for x in 0..width {
                    for c in 0..channels {
                        let mx = (x % n) as isize;
                        let my = (y % n) as isize;
                        let t = mask[my.rem_euclid(n as isize) as usize * n
                            + mx.rem_euclid(n as isize) as usize];
                        let v = px(src, width, x, y, c, channels) as f32 / 255.0;
                        let dot = v > (t * (1.0 - RING_CUT) + RING_CUT * 0.35);
                        row[x * channels + c] = if dot { 255 } else { 0 };
                    }
                }
            });
    }

    /// Dynamic GCR + TAC ink limiting on continuous-tone data (port).
    pub fn apply_gcr_and_ink_limit(
        data: &mut [u8],
        width: usize,
        _height: usize,
        channels: usize,
        cfg: &ScreenConfig,
        key_channel: usize,
    ) {
        if channels < 4 {
            return;
        }
        let ink_limit = cfg.total_ink_limit / 100.0;
        let black_start = cfg.black_start / 100.0;
        let black_max = cfg.black_max / 100.0;
        let row_len = width * channels;

        // Run in parallel over scanlines via mutable row chunks; each pixel is
        // independent (continuous-tone GCR substitution).
        data.par_chunks_mut(row_len).for_each(|row| {
            for px_idx in 0..width {
                let off = px_idx * channels;
                let c = row[off] as f32 / 255.0;
                let m = row[off + 1] as f32 / 255.0;
                let yy = row[off + 2] as f32 / 255.0;

                let gcr = c.min(m).min(yy);
                if gcr >= black_start {
                    let gcr_amt = ((gcr - black_start) / (1.0 - black_start)).min(black_max);
                    let k = (gcr * gcr_amt).min(1.0);
                    row[off + key_channel] = (k * 255.0) as u8;
                    let factor = if gcr_amt > 1e-6 { 1.0 - gcr_amt } else { 1.0 };
                    row[off] = (c * factor * 255.0) as u8;
                    row[off + 1] = (m * factor * 255.0) as u8;
                    row[off + 2] = (yy * factor * 255.0) as u8;
                }
            }
        });

        // Global TAC clamp (in-place per scanline).
        data.par_chunks_mut(row_len).for_each(|row| {
            for px_idx in 0..width {
                let off = px_idx * channels;
                let mut sum = 0.0f64;
                for ch in 0..channels {
                    sum += f64::from(row[off + ch]) / 255.0;
                }
                if sum > f64::from(ink_limit) && sum > 1e-9 {
                    let scale = f64::from(ink_limit) / sum;
                    for ch in 0..channels {
                        row[off + ch] = (f64::from(row[off + ch]) * scale) as u8;
                    }
                }
            }
        });
    }

    /// Integrated pass-overlap interweaving / feathering (port of applyPassInterleave).
    pub fn apply_pass_interleave(
        data: &mut [u8],
        width: usize,
        height: usize,
        channels: usize,
        cfg: &ScreenConfig,
    ) {
        if cfg.pass_count < 2 {
            return;
        }
        let band = cfg.pass_count as usize * 8;
        let max_val = data.iter().copied().max().unwrap_or(0);
        if max_val == 0 {
            return;
        }

        for y in 0..height {
            let pos = y % band;
            let env = if pos < band / 2 {
                (2.0 * pos as f32) / band as f32
            } else {
                2.0 * (band - pos) as f32 / band as f32
            };
            let gain = 0.6 + 0.4 * env;
            let off = y * width * channels;
            for v in data[off..off + width * channels].iter_mut() {
                if *v > 0 {
                    let scaled = ((f32::from(*v)) * gain + 0.5) as usize;
                    *v = scaled.min(max_val as usize) as u8;
                }
            }
        }
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
// TITAN AUTO-SCREEN™ tier
// ═══════════════════════════════════════════════════════════════════════════════

/// The result of automatic strategy selection.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AutoScreenDecision {
    pub tier: Tier,
    pub kind: ScreenKind,
    pub config: ScreenConfig,
    /// Human-readable justification for the selection.
    pub rationale: Vec<String>,
}

/// TITAN AUTO-SCREEN™ — automatically chooses and configures the optimal
/// screening strategy from the job/device profile.
pub struct AutoScreenSelector;

impl AutoScreenSelector {
    /// Selects a complete strategy for the given job profile.
    ///
    /// Heuristics (calibration-dependent; conservative defaults):
    /// 1. Low native resolution or 1/2-bit devices → CLASSIC tier.
    /// 2. High resolution + low absorbency + photo content → ADVANCED VSDT / FM.
    /// 3. High-coverage banner/signage → micro-dot / ring for TAC reduction.
    /// 4. Extremely high dot-gain substrates → green-noise / FM pairing.
    #[must_use]
    #[allow(clippy::field_reassign_with_default)]
    pub fn select(profile: &JobProfile) -> AutoScreenDecision {
        let mut rationale = Vec::new();

        // CLASSIC tier gate: coarse heads / low DPI / single-drop devices.
        if profile.dpi < 360 || profile.native_resolution_dpi < 360 || profile.channels < 4 {
            let mut cfg = ScreenConfig::default();
            let kind = if profile.dpi < 300 {
                ScreenKind::AmRosette
            } else {
                ScreenKind::FloydSteinberg
            };
            cfg.kind = kind;
            cfg.depth = DropDepth::OneBit;
            cfg.lpi = (profile.dpi as f32 / 2.0).round().clamp(60.0, 200.0) as u32;
            cfg.pass_count = profile.pass_count.max(1);
            rationale.push(format!(
                "CLASSIC: dpi={} native={} channels={} → coarse-device gate",
                profile.dpi, profile.native_resolution_dpi, profile.channels
            ));
            return AutoScreenDecision {
                tier: Tier::Classic,
                kind,
                config: cfg,
                rationale,
            };
        }

        // Build an ADVANCED base config.
        let mut cfg = ScreenConfig::default();
        cfg.pass_count = profile.pass_count.max(1);
        cfg.depth = if profile.native_resolution_dpi >= 600 {
            DropDepth::TwoBit
        } else {
            DropDepth::OneBit
        };
        cfg.lpi = (profile.dpi as f32 * 0.35).round().clamp(120.0, 240.0) as u32;

        // Media absorbency → noise pairing / strategy.
        let content = profile.content_type.to_lowercase();

        // Decide the specific technology.
        let kind = if profile.high_coverage {
            rationale.push("TITAN: high-coverage job → micro-dot ring (TAC reduction)".to_string());
            ScreenKind::MicroDot
        } else if profile.media_absorbency > 0.65 {
            rationale.push("TITAN: high-absorbency substrate → green-noise FM pairing".to_string());
            ScreenKind::GreenNoise
        } else if content.contains("photo") || content.contains("raster") {
            rationale.push("TITAN: photo/raster content → VSDT multi-bit".to_string());
            ScreenKind::Vsdt
        } else if profile.dot_gain_percent > 22.0 {
            rationale.push("TITAN: high dot-gain → XM hybrid (FM extremes)".to_string());
            ScreenKind::XmHybrid
        } else if content.contains("text") || content.contains("vector") {
            rationale.push("TITAN: text/vector → XM hybrid (sharp AM midtones)".to_string());
            ScreenKind::XmHybrid
        } else {
            rationale.push("TITAN: default profile → blue-noise FM".to_string());
            ScreenKind::BlueNoise
        };

        cfg.kind = kind;
        rationale.push(format!(
            "TITAN: lpi={} depth={:?} passes={}",
            cfg.lpi, cfg.depth, profile.pass_count
        ));

        AutoScreenDecision {
            tier: Tier::Titan,
            kind,
            config: cfg,
            rationale,
        }
    }

    /// Resolves an `Auto` kind placeholder to a concrete kind for a profile.
    #[must_use]
    pub fn resolve_auto(profile: &JobProfile) -> ScreenKind {
        Self::select(profile).kind
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
// ScreeningEngine facade
// ═══════════════════════════════════════════════════════════════════════════════

/// Top-level stateless engine; routes to the correct tier, applies GCR +
/// interleave, and estimates ink cost.
pub struct ScreeningEngine;

impl ScreeningEngine {
    /// Runs the full pipeline for the given config:
    /// `contone → GCR + ink limit → screen → pass interleave`.
    ///
    /// `head_severity`/`nozzle_count` are optional adaptive/health inputs for
    /// CLASSIC Adaptive and the bridge's nozzle-aware path (pass empty slice / 0
    /// to disable).
    #[allow(clippy::too_many_arguments)]
    #[must_use]
    pub fn screen(
        src: &[u8],
        width: usize,
        height: usize,
        channels: usize,
        cfg: &ScreenConfig,
        drops: &DropSpec,
        head_severity: &[f32],
        nozzle_count: usize,
        pass: u32,
    ) -> Option<(Vec<u8>, InkEstimate)> {
        let expected = width * height * channels;
        if src.len() < expected {
            return None;
        }

        // 1) Working copy for GCR + screening.
        let mut work = src[..expected].to_vec();

        // 2) GCR + ink limit (contone). Safe default K index when 4+ channels.
        let key_index = channels.saturating_sub(1).min(3);
        AdvancedScreener::apply_gcr_and_ink_limit(
            &mut work, width, height, channels, cfg, key_index,
        );

        // 3) Screen.
        let mut dst = vec![0u8; expected];
        match cfg.kind {
            ScreenKind::AmRosette => {
                ClassicScreener::screen_am_rosette(&work, width, height, channels, cfg, &mut dst)
            }
            ScreenKind::Bayer => {
                ClassicScreener::screen_bayer(&work, width, height, channels, cfg, &mut dst)
            }
            ScreenKind::FloydSteinberg => {
                ClassicScreener::screen_floyd_steinberg(&work, width, height, channels, &mut dst)
            }
            ScreenKind::AdaptiveErrorDiff if !head_severity.is_empty() => {
                ClassicScreener::screen_adaptive_error_diff(
                    &work,
                    width,
                    height,
                    channels,
                    cfg,
                    &mut dst,
                    head_severity,
                    nozzle_count,
                    pass,
                );
            }
            ScreenKind::AdaptiveErrorDiff => {
                ClassicScreener::screen_floyd_steinberg(&work, width, height, channels, &mut dst)
            }
            ScreenKind::Vsdt => {
                AdvancedScreener::screen_vsdt(&work, width, height, channels, cfg, drops, &mut dst)
            }
            ScreenKind::BlueNoise | ScreenKind::GreenNoise => {
                AdvancedScreener::screen_fm(&work, width, height, channels, cfg, &mut dst)
            }
            ScreenKind::XmHybrid => {
                AdvancedScreener::screen_xm_hybrid(&work, width, height, channels, cfg, &mut dst)
            }
            ScreenKind::MicroDot => {
                AdvancedScreener::screen_micro_dot(&work, width, height, channels, cfg, &mut dst)
            }
            ScreenKind::Auto => {
                return None; // Must be resolved via AutoScreenSelector first.
            }
        }

        // 4) Pass interleave (drop-matrix feathering).
        AdvancedScreener::apply_pass_interleave(&mut dst, width, height, channels, cfg);

        // 5) Ink estimate.
        let ink = Self::estimate_ink(&dst, channels, cfg, drops, expected);
        Some((dst, ink))
    }

    /// Estimates ink usage treating `dst` as fractional drop coverage.
    #[must_use]
    pub fn estimate_ink(
        dst: &[u8],
        channels: usize,
        cfg: &ScreenConfig,
        drops: &DropSpec,
        expected: usize,
    ) -> InkEstimate {
        let max_val = match cfg.depth {
            DropDepth::OneBit => 255.0f64,
            _ => f64::from(drops.max_level()),
        };
        let drop_pl = f64::from(drops.max_drop_pl());
        let mut actual = 0.0f64;
        let mut naive = 0.0f64;
        let ch = channels.max(1);
        let mut per_channel = vec![0.0f64; ch];

        for (i, &v) in dst[..expected.min(dst.len())].iter().enumerate() {
            let frac = v as f64 / max_val;
            actual += frac * drop_pl;
            naive += drop_pl;
            per_channel[i % ch] += frac * drop_pl;
        }

        InkEstimate {
            cmy_total_pico_l: actual,
            total_area: naive,
            saved_pico_l: naive - actual,
            cost_percent: if naive > 0.0 {
                (actual / naive) * 100.0
            } else {
                100.0
            },
            per_channel_pico_l: per_channel,
        }
    }

    /// Convenience single-call path for TITAN AUTO-SCREEN™: derive config from
    /// the profile, then run the pipeline.
    #[must_use]
    pub fn screen_auto(
        src: &[u8],
        width: usize,
        height: usize,
        profile: &JobProfile,
        drops: &DropSpec,
    ) -> Option<(Vec<u8>, InkEstimate, AutoScreenDecision)> {
        let decision = AutoScreenSelector::select(profile);
        let (dst, ink) = Self::screen(
            src,
            width,
            height,
            usize::from(profile.channels),
            &decision.config,
            drops,
            &[],
            0,
            0,
        )?;
        Some((dst, ink, decision))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_gradient(width: usize, height: usize, channels: usize) -> Vec<u8> {
        let mut data = vec![0u8; width * height * channels];
        for y in 0..height {
            for x in 0..width {
                let off = (y * width + x) * channels;
                let v = ((x as f32 / width as f32) * 255.0) as u8;
                for c in 0..channels {
                    data[off + c] = v;
                }
            }
        }
        data
    }

    #[test]
    fn bayer_matrix_is_square_and_normalized() {
        let m = ClassicScreener::bayer_matrix(3);
        let n = 8usize;
        assert_eq!(m.len(), n * n);
        // All values in [0, 63].
        assert!(m.iter().all(|&v| v <= 63));
        // Every cell unique.
        let mut sorted = m.clone();
        sorted.sort_unstable();
        sorted.dedup();
        assert_eq!(sorted.len(), n * n);
    }

    #[test]
    fn bayer_output_only_zero_or_full() {
        let w = 32;
        let h = 32;
        let src = make_gradient(w, h, 4);
        let mut dst = vec![0u8; w * h * 4];
        let cfg = ScreenConfig {
            kind: ScreenKind::Bayer,
            bayer_order: 3,
            ..Default::default()
        };
        ClassicScreener::screen_bayer(&src, w, h, 4, &cfg, &mut dst);
        assert!(dst.iter().all(|&v| v == 0 || v == 255));
        // Gray ramp should produce both on and off dots.
        assert!(dst.contains(&255));
        assert!(dst.contains(&0));
    }

    #[test]
    fn am_rosette_produces_binary() {
        let w = 64;
        let h = 64;
        let src = vec![128u8; w * h * 4];
        let mut dst = vec![0u8; w * h * 4];
        let cfg = ScreenConfig {
            kind: ScreenKind::AmRosette,
            lpi: 175,
            ..Default::default()
        };
        ClassicScreener::screen_am_rosette(&src, w, h, 4, &cfg, &mut dst);
        assert!(dst.iter().all(|&v| v == 0 || v == 255));
        assert!(dst.contains(&255));
    }

    #[test]
    fn floyd_steinberg_full_white_all_on() {
        let w = 32;
        let h = 32;
        let src = vec![255u8; w * h * 4];
        let mut dst = vec![0u8; w * h * 4];
        ClassicScreener::screen_floyd_steinberg(&src, w, h, 4, &mut dst);
        assert!(dst.iter().all(|&v| v == 255));
    }

    #[test]
    fn compact_gradient_conserves_tone() {
        // Full-white is uniform; here we verify tone is fractionally preserved.
        let w = 64;
        let h = 64;
        let src = make_gradient(w, h, 1);
        let mut dst = vec![0u8; w * h];
        ClassicScreener::screen_floyd_steinberg(&src, w, h, 1, &mut dst);
        let on = dst.iter().filter(|&&v| v == 255).count() as f64;
        let mean_src = src.iter().map(|&v| f64::from(v) / 255.0).sum::<f64>() / src.len() as f64;
        let cover = on / dst.len() as f64;
        // Error diffusion should reproduce the mean tone within ±12%.
        assert!(
            (cover - mean_src).abs() < 0.12,
            "coverage {cover:.3} vs tone {mean_src:.3}"
        );
    }

    #[test]
    fn adaptive_diffusion_respects_dead_nozzle() {
        let w = 16;
        let h = 16;
        let src = vec![255u8; w * h];
        let mut dst = vec![0u8; w * h];
        let cfg = ScreenConfig::default();
        let head = vec![1.0f32, 0.0, 0.0, 0.0]; // nozzle 0 dead
        adaptive_single_bit(&src, w, h, 1, &mut dst, &head, 4, 0, &cfg);
        // Row 0 (nozzle 0, dead) must not fire.
        assert_eq!(dst[0], 0, "dead nozzle row must stay off");
    }

    #[test]
    fn vsdt_produces_multi_bit_levels() {
        let w = 16;
        let h = 16;
        let src = vec![255u8; w * h * 4]; // full
        let mut dst = vec![0u8; w * h * 4];
        let cfg = ScreenConfig {
            kind: ScreenKind::Vsdt,
            depth: DropDepth::TwoBit,
            ..Default::default()
        };
        let drops = DropSpec::default();
        AdvancedScreener::screen_vsdt(&src, w, h, 4, &cfg, &drops, &mut dst);
        // Max level is 3 (level_count 4 → levels 0..3).
        assert!(dst.iter().all(|&v| v <= 3));
        assert_eq!(dst.iter().max().unwrap(), &3);
    }

    #[test]
    fn vsdt_per_channel_ink_limit_clamped() {
        let w = 8;
        let h = 8;
        let src = vec![255u8; w * h * 4];
        let mut dst = vec![0u8; w * h * 4];
        let cfg = ScreenConfig {
            kind: ScreenKind::Vsdt,
            depth: DropDepth::TwoBit,
            max_per_channel: 50.0, // half allowed
            ..Default::default()
        };
        let drops = DropSpec::default();
        AdvancedScreener::screen_vsdt(&src, w, h, 4, &cfg, &drops, &mut dst);
        // 2-bit: levels 0..3, 50% limit → max level 1.
        assert!(dst.iter().all(|&v| v <= 1));
    }

    #[test]
    fn fm_screen_binary() {
        let w = 64;
        let h = 64;
        let src = vec![200u8; w * h * 4];
        let mut dst = vec![0u8; w * h * 4];
        let cfg = ScreenConfig {
            kind: ScreenKind::BlueNoise,
            ..Default::default()
        };
        AdvancedScreener::screen_fm(&src, w, h, 4, &cfg, &mut dst);
        assert!(dst.iter().all(|&v| v == 0 || v == 255));
        assert!(dst.contains(&255));
    }

    #[test]
    fn xm_hybrid_binary() {
        let w = 64;
        let h = 64;
        let src = vec![128u8; w * h * 4];
        let mut dst = vec![0u8; w * h * 4];
        let cfg = ScreenConfig {
            kind: ScreenKind::XmHybrid,
            ..Default::default()
        };
        AdvancedScreener::screen_xm_hybrid(&src, w, h, 4, &cfg, &mut dst);
        assert!(dst.iter().all(|&v| v == 0 || v == 255));
        assert!(dst.contains(&255));
        assert!(dst.contains(&0));
    }

    #[test]
    fn micro_dot_binary() {
        let w = 64;
        let h = 64;
        let src = vec![128u8; w * h * 4];
        let mut dst = vec![0u8; w * h * 4];
        let cfg = ScreenConfig {
            kind: ScreenKind::MicroDot,
            ..Default::default()
        };
        AdvancedScreener::screen_micro_dot(&src, w, h, 4, &cfg, &mut dst);
        assert!(dst.iter().all(|&v| v == 0 || v == 255));
    }

    #[test]
    fn gcr_and_ink_limit_lower_total_ink() {
        let w = 16;
        let h = 16;
        let channels = 4;
        let src = make_gradient(w, h, channels);
        let mut data = src.clone();
        let cfg = ScreenConfig {
            total_ink_limit: 150.0, // aggressive TAC
            black_start: 60.0,
            ..Default::default()
        };
        let before: u64 = data.iter().map(|&v| u64::from(v)).sum();
        AdvancedScreener::apply_gcr_and_ink_limit(&mut data, w, h, channels, &cfg, 3);
        let after: u64 = data.iter().map(|&v| u64::from(v)).sum();
        assert!(after < before, "ink limiting should reduce total sum");
    }

    #[test]
    fn pass_interleave_fades_at_band_edges() {
        let w = 8;
        let h = 32;
        let channels = 4;
        let mut data = vec![255u8; w * h * channels];
        let cfg = ScreenConfig {
            pass_count: 4,
            ..Default::default()
        };
        AdvancedScreener::apply_pass_interleave(&mut data, w, h, channels, &cfg);
        // Mid-band rows retain full value; band-edge rows are attenuated.
        assert!(data.contains(&255), "center rows stay full");
        assert!(
            data.iter().any(|&v| v < 255),
            "edge rows attenuated by feathering"
        );
    }

    #[test]
    fn auto_selector_coarse_device_returns_classic() {
        let profile = JobProfile {
            dpi: 200,
            native_resolution_dpi: 200,
            channels: 4,
            ..Default::default()
        };
        let decision = AutoScreenSelector::select(&profile);
        assert_eq!(decision.tier, Tier::Classic);
        assert_eq!(decision.config.depth, DropDepth::OneBit);
    }

    #[test]
    fn auto_selector_photo_returns_vsdt() {
        let profile = JobProfile {
            dpi: 720,
            native_resolution_dpi: 720,
            channels: 4,
            content_type: "photo".to_string(),
            media_absorbency: 0.2,
            high_coverage: false,
            ..Default::default()
        };
        let decision = AutoScreenSelector::select(&profile);
        assert_eq!(decision.kind, ScreenKind::Vsdt);
        assert_eq!(decision.config.depth, DropDepth::TwoBit);
    }

    #[test]
    fn auto_selector_high_coverage_returns_microdot() {
        let profile = JobProfile {
            dpi: 720,
            native_resolution_dpi: 720,
            channels: 4,
            high_coverage: true,
            ..Default::default()
        };
        let decision = AutoScreenSelector::select(&profile);
        assert_eq!(decision.kind, ScreenKind::MicroDot);
    }

    #[test]
    fn auto_selector_absorbent_returns_green_noise() {
        let profile = JobProfile {
            dpi: 720,
            native_resolution_dpi: 720,
            channels: 4,
            media_absorbency: 0.8,
            high_coverage: false,
            content_type: "mixed".to_string(),
            ..Default::default()
        };
        let decision = AutoScreenSelector::select(&profile);
        assert_eq!(decision.kind, ScreenKind::GreenNoise);
    }

    #[test]
    fn auto_selector_resolves_auto_kind() {
        let profile = JobProfile {
            dpi: 720,
            native_resolution_dpi: 720,
            channels: 4,
            content_type: "raster".to_string(),
            high_coverage: false,
            ..Default::default()
        };
        let kind = AutoScreenSelector::resolve_auto(&profile);
        assert_ne!(kind, ScreenKind::Auto);
    }

    #[test]
    fn engine_screen_full_pipeline_in_vsdt() {
        let w = 32;
        let h = 32;
        let src = make_gradient(w, h, 4);
        let cfg = ScreenConfig {
            kind: ScreenKind::Vsdt,
            depth: DropDepth::TwoBit,
            ..Default::default()
        };
        let (dst, ink) =
            ScreeningEngine::screen(&src, w, h, 4, &cfg, &DropSpec::default(), &[], 0, 0)
                .expect("screen should succeed");
        assert_eq!(dst.len(), w * h * 4);
        assert!(ink.cost_percent > 0.0);
        assert!(ink.saved_percent() >= 0.0);
    }

    #[test]
    fn engine_screen_full_pipeline_fm() {
        let w = 32;
        let h = 32;
        let src = make_gradient(w, h, 4);
        let cfg = ScreenConfig {
            kind: ScreenKind::BlueNoise,
            depth: DropDepth::OneBit,
            ..Default::default()
        };
        let (dst, ink) =
            ScreeningEngine::screen(&src, w, h, 4, &cfg, &DropSpec::default(), &[], 0, 0)
                .expect("screen should succeed");
        // FM (1-bit) output; pass interleave may feather 255→153..255.
        assert!(dst.iter().all(|&v| v == 255 || v == 0 || v >= 150));
        assert!(dst.contains(&255));
        assert!(ink.total_area > 0.0);
    }

    #[test]
    fn engine_screen_auto_runs_and_selects() {
        let w = 32;
        let h = 32;
        let src = make_gradient(w, h, 4);
        let profile = JobProfile {
            dpi: 720,
            native_resolution_dpi: 720,
            channels: 4,
            content_type: "photo".to_string(),
            high_coverage: false,
            ..Default::default()
        };
        let (_dst, ink, decision) =
            ScreeningEngine::screen_auto(&src, w, h, &profile, &DropSpec::default())
                .expect("auto screen should succeed");
        assert_eq!(decision.kind, ScreenKind::Vsdt);
        assert!(ink.cmy_total_pico_l > 0.0);
    }

    #[test]
    fn engine_screen_rejects_undersized_buffer() {
        let src = vec![0u8; 10];
        let cfg = ScreenConfig::default();
        let result =
            ScreeningEngine::screen(&src, 100, 100, 4, &cfg, &DropSpec::default(), &[], 0, 0);
        assert!(result.is_none());
    }

    #[test]
    fn engine_screen_auto_rejects_undersized() {
        let src = vec![0u8; 10];
        let profile = JobProfile::default();
        let result = ScreeningEngine::screen_auto(&src, 100, 100, &profile, &DropSpec::default());
        assert!(result.is_none());
    }

    #[test]
    fn pcg32_is_deterministic() {
        let mut a = Pcg32::new(42);
        let mut b = Pcg32::new(42);
        for _ in 0..100 {
            assert_eq!(a.next(), b.next());
        }
    }
}
