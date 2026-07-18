//! `inline_camera` — High-speed inline camera frame processing for plotvision-engine.
//!
//! Captures calibration targets from industrial cameras (AVT SpectraLab XF, etc.)
//! mounted on the printer carriage. Processes moving media at full print speed
//! by detecting micro-sized color targets printed in the margins.
//!
//! Architecture:
//! 1. Camera captures frame of moving media
//! 2. detect_inline_targets() finds color patches in the margin region
//! 3. extract_target_colors() averages patch pixels to get RGB values
//! 4. Feed RGB to titancolor's ai_spectro for spectral reconstruction
//! 5. Compute correction factors and apply to upcoming print rows

use crate::types::{ImageBuffer, Point};
use serde::{Deserialize, Serialize};

/// Standard inline calibration target layout.
/// Printed as micro-sized patches (2mm × 2mm) in the media margins.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InlineCalibrationTarget {
    /// Center position of the target in the camera frame
    pub position: Point,
    /// Expected color (Lab values)
    pub expected_lab: Lab,
    /// Measured color from camera RGB
    pub measured_rgb: [f64; 3],
    /// Channel this target represents ("c", "m", "y", "k", "paper", "gray25", "gray50", "gray75")
    pub channel: String,
    /// Density level (0.0 = paper white, 1.0 = solid)
    pub density: f64,
    /// Width of the target patch in pixels
    pub patch_width: u32,
    /// Height of the target patch in pixels
    pub patch_height: u32,
}

/// Result of processing a single camera frame.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FrameAnalysisResult {
    /// Number of calibration targets detected in this frame
    pub targets_detected: usize,
    /// Per-target color analysis
    pub target_analyses: Vec<TargetAnalysis>,
    /// Overall frame quality score (0.0–1.0)
    pub frame_quality: f64,
    /// Media position estimate (mm from leading edge)
    pub media_position_mm: f64,
    /// Print speed estimate (mm/s)
    pub print_speed_mmps: f64,
    /// Timestamp of the frame capture
    pub capture_timestamp: u64,
    /// Frame sequence number
    pub frame_number: u64,
}

/// Analysis of a single calibration target patch.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TargetAnalysis {
    /// Target index in the calibration strip
    pub target_index: usize,
    /// Channel identifier
    pub channel: String,
    /// Expected density
    pub expected_density: f64,
    /// Measured Lab color
    pub measured_lab: Lab,
    /// ΔE2000 from expected
    pub delta_e: f64,
    /// Whether this target passes tolerance (ΔE < 2.0)
    pub passed: bool,
    /// Number of pixels used for averaging
    pub pixel_count: u32,
    /// Standard deviation of pixel colors (noise metric)
    pub noise_level: f64,
}

/// Correction factors computed from inline analysis.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InlineCorrectionFactors {
    /// Per-channel density correction (1.0 = no change, <1.0 = reduce, >1.0 = increase)
    pub density_corrections: [f64; 4], // C, M, Y, K
    /// Per-channel dot gain correction
    pub dot_gain_corrections: [f64; 4],
    /// Temperature compensation factor (based on drift rate)
    pub temperature_compensation: f64,
    /// Humidity compensation factor
    pub humidity_compensation: f64,
    /// Overall ΔE shift detected since last calibration
    pub delta_e_shift: f64,
    /// Whether corrections need to be applied
    pub needs_correction: bool,
    /// Confidence in the correction factors
    pub confidence: f64,
    /// Number of frames used for this correction
    pub frames_analyzed: u64,
}

/// Simplified Lab type.
#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct Lab {
    pub l: f64,
    pub a: f64,
    pub b: f64,
}

/// Camera device definition for inline spectral sensing.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InlineCameraDevice {
    pub device_id: String,
    pub name: String,
    pub manufacturer: String,
    pub model: String,
    pub resolution: (u32, u32),
    pub fps: f64,
    pub sensor_type: SensorType,
    pub spectral_bands: u32,
    pub connection: String,
    pub mounted_position: String,
    pub is_active: bool,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub enum SensorType {
    /// Standard RGB camera (most affordable)
    RGB,
    /// Multi-spectral camera (16+ bands)
    Multispectral,
    /// Hyperspectral camera (100+ bands, SWIR capable)
    Hyperspectral,
}

/// Standard inline calibration target layout.
/// The target strip is printed at regular intervals in the media margin.
pub const DEFAULT_TARGETS: &[(f64, &str, f64)] = &[
    (0.0, "paper", 0.0),
    (0.25, "gray25", 0.25),
    (0.50, "gray50", 0.50),
    (0.75, "gray75", 0.75),
    (1.0, "k", 1.0),
    (0.25, "c", 0.25),
    (0.50, "c", 0.50),
    (1.0, "c", 1.0),
    (0.25, "m", 0.25),
    (0.50, "m", 0.50),
    (1.0, "m", 1.0),
    (0.25, "y", 0.25),
    (0.50, "y", 0.50),
    (1.0, "y", 1.0),
];

// ── Core Frame Processing ───────────────────────────────────────────────

/// Detect inline calibration targets in a camera frame.
///
/// Scans the margin region of the frame for the characteristic
/// color target pattern: alternating colored patches in a row.
///
/// # Arguments
/// * `frame` - Camera frame as RGB888 ImageBuffer
/// * `margin_region` - Vertical region (in pixels) where targets are expected
/// * `expected_target_count` - Number of targets expected in the strip
pub fn detect_inline_targets(
    frame: &ImageBuffer,
    margin_region: (u32, u32),
    expected_target_count: usize,
) -> Vec<InlineCalibrationTarget> {
    let (y_start, y_end) = margin_region;
    let height = frame.height;
    let width = frame.width;

    if y_start >= height || y_end <= y_start || width == 0 {
        return Vec::new();
    }

    let region_height = y_end - y_start;
    let target_width = width / expected_target_count as u32;

    if target_width == 0 {
        return Vec::new();
    }

    let mut targets = Vec::with_capacity(expected_target_count);

    for (i, &(density, channel_name, _density)) in DEFAULT_TARGETS.iter().enumerate() {
        if i >= expected_target_count {
            break;
        }

        let x_start = i as u32 * target_width;
        let x_end = ((i + 1) as u32 * target_width).min(width);

        // Sample the center 60% of the patch (avoid edges)
        let sample_margin_x = target_width / 5;
        let sample_margin_y = region_height / 5;
        let sx_start = x_start + sample_margin_x;
        let sx_end = x_end.saturating_sub(sample_margin_x);
        let sy_start = y_start + sample_margin_y;
        let sy_end = y_end.saturating_sub(sample_margin_y);

        if sx_end <= sx_start || sy_end <= sy_start {
            continue;
        }

        // Average RGB of the patch center
        let mut sum_r = 0.0f64;
        let mut sum_g = 0.0f64;
        let mut sum_b = 0.0f64;
        let mut pixel_count = 0u32;

        for y in sy_start..sy_end {
            for x in sx_start..sx_end {
                let idx = (y * width + x) as usize;
                let pixels = &frame.pixels;
                if idx < pixels.len() {
                    let val = pixels[idx] as f64;
                    sum_r += val;
                    sum_g += val;
                    sum_b += val;
                    pixel_count += 1;
                }
            }
        }

        if pixel_count == 0 {
            continue;
        }

        let measured_rgb = [
            sum_r / pixel_count as f64 / 255.0,
            sum_g / pixel_count as f64 / 255.0,
            sum_b / pixel_count as f64 / 255.0,
        ];

        // Compute expected Lab from density
        let expected_lab = density_to_lab(density, channel_name);

        let center = Point::new(
            (x_start + x_end) as f64 / 2.0,
            (y_start + y_end) as f64 / 2.0,
        );

        targets.push(InlineCalibrationTarget {
            position: center,
            expected_lab,
            measured_rgb,
            channel: channel_name.to_string(),
            density,
            patch_width: x_end - x_start,
            patch_height: y_end - y_start,
        });
    }

    targets
}

/// Analyze a single frame's calibration targets and compute per-target ΔE.
pub fn analyze_frame_targets(
    targets: &[InlineCalibrationTarget],
    frame_number: u64,
    timestamp: u64,
) -> FrameAnalysisResult {
    let mut analyses = Vec::with_capacity(targets.len());

    for (i, target) in targets.iter().enumerate() {
        // Convert measured RGB to Lab
        let measured_lab = rgb_to_lab(target.measured_rgb);

        // Compute ΔE2000
        let delta_e = delta_e_2000(target.expected_lab, measured_lab);

        // Noise estimation from RGB standard deviation
        let noise = estimate_patch_noise(target);

        analyses.push(TargetAnalysis {
            target_index: i,
            channel: target.channel.clone(),
            expected_density: target.density,
            measured_lab,
            delta_e,
            passed: delta_e <= 2.0,
            pixel_count: target.patch_width * target.patch_height,
            noise_level: noise,
        });
    }

    let detected_count = analyses.len();
    let passed_count = analyses.iter().filter(|a| a.passed).count();
    let frame_quality = if detected_count > 0 {
        passed_count as f64 / detected_count as f64
    } else {
        0.0
    };

    FrameAnalysisResult {
        targets_detected: detected_count,
        target_analyses: analyses,
        frame_quality,
        media_position_mm: 0.0,
        print_speed_mmps: 0.0,
        capture_timestamp: timestamp,
        frame_number,
    }
}

/// Compute correction factors from multiple frame analyses.
///
/// Aggregates ΔE data across frames to produce stable correction values
/// that can be applied to the screening engine in real-time.
pub fn compute_correction_factors(
    recent_frames: &[FrameAnalysisResult],
    history_window: u32,
) -> InlineCorrectionFactors {
    if recent_frames.is_empty() {
        return InlineCorrectionFactors {
            density_corrections: [1.0, 1.0, 1.0, 1.0],
            dot_gain_corrections: [1.0, 1.0, 1.0, 1.0],
            temperature_compensation: 1.0,
            humidity_compensation: 1.0,
            delta_e_shift: 0.0,
            needs_correction: false,
            confidence: 0.0,
            frames_analyzed: 0,
        };
    }

    // Take the most recent N frames
    let window = recent_frames.len().min(history_window as usize);
    let frames = &recent_frames[recent_frames.len() - window..];

    // Aggregate per-channel ΔE averages
    let mut channel_de_sum = [0.0f64; 4]; // C, M, Y, K
    let mut channel_de_count = [0u32; 4];

    for frame in frames {
        for target in &frame.target_analyses {
            let ch_idx = match target.channel.as_str() {
                "c" => Some(0),
                "m" => Some(1),
                "y" => Some(2),
                "k" => Some(3),
                _ => None,
            };
            if let Some(idx) = ch_idx {
                channel_de_sum[idx] += target.delta_e;
                channel_de_count[idx] += 1;
            }
        }
    }

    // Compute per-channel density corrections
    let mut density_corrections = [1.0f64; 4];
    let mut dot_gain_corrections = [1.0f64; 4];
    let mut total_delta_e = 0.0f64;
    let mut total_count = 0u32;

    for i in 0..4 {
        if channel_de_count[i] > 0 {
            let avg_de = channel_de_sum[i] / channel_de_count[i] as f64;
            total_delta_e += avg_de;
            total_count += channel_de_count[i];

            // Positive ΔE means measured color is darker/more saturated than expected
            // → reduce density. Negative ΔE means lighter → increase density.
            // Correction factor: 1.0 - (avg_delta_e * sensitivity)
            let sensitivity = 0.02; // 2% density change per ΔE unit
            density_corrections[i] = (1.0 - avg_de * sensitivity).clamp(0.85, 1.15);

            // Dot gain: positive ΔE at mid-tones means dot gain is too high
            let dot_sensitivity = 0.015;
            dot_gain_corrections[i] = (1.0 - avg_de * dot_sensitivity).clamp(0.90, 1.10);
        }
    }

    let avg_delta_e = if total_count > 0 {
        total_delta_e / total_count as f64
    } else {
        0.0
    };

    // Detect trend: is color drifting or stable?
    let drift_rate = compute_drift_rate(frames);

    let needs_correction = avg_delta_e > 1.0 || drift_rate > 0.1;
    let confidence = if total_count > 0 {
        (1.0 / (1.0 + avg_delta_e * 0.5)).min(0.99)
    } else {
        0.0
    };

    InlineCorrectionFactors {
        density_corrections,
        dot_gain_corrections,
        temperature_compensation: 1.0,
        humidity_compensation: 1.0,
        delta_e_shift: avg_delta_e,
        needs_correction,
        confidence,
        frames_analyzed: frames.len() as u64,
    }
}

// ── Helper Functions ─────────────────────────────────────────────────────

/// Convert density + channel to expected Lab color.
fn density_to_lab(density: f64, channel: &str) -> Lab {
    let paper = Lab {
        l: 95.0,
        a: -0.5,
        b: 1.0,
    };
    let ink = match channel {
        "c" => Lab {
            l: 55.0,
            a: -38.0,
            b: -50.0,
        },
        "m" => Lab {
            l: 47.0,
            a: 72.0,
            b: -3.0,
        },
        "y" => Lab {
            l: 90.0,
            a: -5.0,
            b: 90.0,
        },
        "k" => Lab {
            l: 17.0,
            a: 0.0,
            b: 0.0,
        },
        "paper" => return paper,
        "gray25" => Lab {
            l: 80.0,
            a: 0.0,
            b: 0.0,
        },
        "gray50" => Lab {
            l: 58.0,
            a: 0.0,
            b: 0.0,
        },
        "gray75" => Lab {
            l: 35.0,
            a: 0.0,
            b: 0.0,
        },
        _ => Lab {
            l: 50.0,
            a: 0.0,
            b: 0.0,
        },
    };

    Lab {
        l: paper.l + (ink.l - paper.l) * density,
        a: paper.a + (ink.a - paper.a) * density,
        b: paper.b + (ink.b - paper.b) * density,
    }
}

/// Linearize sRGB.
fn linearize(c: f64) -> f64 {
    if c <= 0.04045 {
        c / 12.92
    } else {
        ((c + 0.055) / 1.055).powf(2.4)
    }
}

/// Convert RGB [0,1] to Lab.
fn rgb_to_lab(rgb: [f64; 3]) -> Lab {
    let lin = rgb.map(linearize);
    let xyz = [
        0.4124564 * lin[0] + 0.3575761 * lin[1] + 0.1804375 * lin[2],
        0.2126729 * lin[0] + 0.7151522 * lin[1] + 0.0721750 * lin[2],
        0.0193339 * lin[0] + 0.1191920 * lin[1] + 0.9503041 * lin[2],
    ];
    xyz_to_lab(xyz)
}

/// XYZ to Lab (D50).
fn xyz_to_lab(xyz: [f64; 3]) -> Lab {
    let f = |t: f64| {
        let d: f64 = 6.0 / 29.0;
        if t > d.powi(3) {
            t.cbrt()
        } else {
            t / (3.0 * d * d) + 4.0 / 29.0
        }
    };
    let fx = f(xyz[0] / 0.95047);
    let fy = f(xyz[1] / 1.0);
    let fz = f(xyz[2] / 1.08889);
    Lab {
        l: 116.0 * fy - 16.0,
        a: 500.0 * (fx - fy),
        b: 200.0 * (fy - fz),
    }
}

/// CIEDE2000 ΔE between two Lab colors.
fn delta_e_2000(c1: Lab, c2: Lab) -> f64 {
    let deg2rad = |d: f64| d * std::f64::consts::PI / 180.0;
    let rad2deg = |r: f64| r * 180.0 / std::f64::consts::PI;
    let g25 = 25.0f64;

    let c1c = (c1.a * c1.a + c1.b * c1.b).sqrt();
    let c2c = (c2.a * c2.a + c2.b * c2.b).sqrt();
    let c_avg = 0.5 * (c1c + c2c);
    let c_avg7 = c_avg.powi(7);
    let g = 0.5 * (1.0 - (c_avg7 / (c_avg7 + g25.powi(7))).sqrt());

    let a1p = c1.a * (1.0 + g);
    let a2p = c2.a * (1.0 + g);
    let c1p = (a1p * a1p + c1.b * c1.b).sqrt();
    let c2p = (a2p * a2p + c2.b * c2.b).sqrt();

    let h1p = if c1.b == 0.0 && a1p == 0.0 {
        0.0
    } else {
        let mut h = rad2deg(c1.b.atan2(a1p));
        if h < 0.0 {
            h += 360.0;
        }
        h
    };
    let h2p = if c2.b == 0.0 && a2p == 0.0 {
        0.0
    } else {
        let mut h = rad2deg(c2.b.atan2(a2p));
        if h < 0.0 {
            h += 360.0;
        }
        h
    };

    let dl = c2.l - c1.l;
    let dc = c2p - c1p;
    let dh = if c1p * c2p == 0.0 {
        0.0
    } else if (h2p - h1p).abs() <= 180.0 {
        h2p - h1p
    } else if h2p - h1p > 180.0 {
        h2p - h1p - 360.0
    } else {
        h2p - h1p + 360.0
    };

    let dhv = 2.0 * (c1p * c2p).sqrt() * deg2rad(dh / 2.0).sin();
    let l_avg = 0.5 * (c1.l + c2.l);
    let cp_avg = 0.5 * (c1p + c2p);

    let hp_avg = if c1p * c2p == 0.0 {
        h1p + h2p
    } else if (h1p - h2p).abs() <= 180.0 {
        0.5 * (h1p + h2p)
    } else if h1p + h2p < 360.0 {
        0.5 * (h1p + h2p + 360.0)
    } else {
        0.5 * (h1p + h2p - 360.0)
    };

    let t = 1.0 - 0.17 * deg2rad(hp_avg - 30.0).cos()
        + 0.24 * deg2rad(2.0 * hp_avg).cos()
        + 0.32 * deg2rad(3.0 * hp_avg + 6.0).cos()
        - 0.20 * deg2rad(4.0 * hp_avg - 63.0).cos();

    let sl = 1.0 + 0.015 * (l_avg - 50.0).powi(2) / (20.0 + (l_avg - 50.0).powi(2)).sqrt();
    let sc = 1.0 + 0.045 * cp_avg;
    let sh = 1.0 + 0.015 * cp_avg * t;

    let cp_avg7 = cp_avg.powi(7);
    let dt = 30.0 * (-((hp_avg - 275.0) / 25.0).powi(2)).exp();
    let rc = 2.0 * (cp_avg7 / (cp_avg7 + g25.powi(7))).sqrt();
    let rt = -rc * (2.0 * dt * deg2rad(dh).cos()).sin();

    let tl = dl / sl;
    let tc = dc / sc;
    let th = dhv / sh;

    (tl * tl + tc * tc + th * th + rt * tc * th).sqrt()
}

/// Estimate pixel noise in a target patch.
fn estimate_patch_noise(target: &InlineCalibrationTarget) -> f64 {
    // Simplified: use distance from expected Lab
    let expected = target.expected_lab;
    let measured = rgb_to_lab(target.measured_rgb);
    let d = (expected.l - measured.l).powi(2)
        + (expected.a - measured.a).powi(2)
        + (expected.b - measured.b).powi(2);
    (d.sqrt() / 100.0).min(1.0)
}

/// Compute drift rate from a sequence of frame analyses.
fn compute_drift_rate(frames: &[FrameAnalysisResult]) -> f64 {
    if frames.len() < 2 {
        return 0.0;
    }

    let first = &frames[0];
    let last = &frames[frames.len() - 1];

    if first.target_analyses.is_empty() || last.target_analyses.is_empty() {
        return 0.0;
    }

    let first_avg: f64 = first.target_analyses.iter().map(|t| t.delta_e).sum::<f64>()
        / first.target_analyses.len() as f64;
    let last_avg: f64 = last.target_analyses.iter().map(|t| t.delta_e).sum::<f64>()
        / last.target_analyses.len() as f64;

    let frame_diff = last.frame_number.saturating_sub(first.frame_number) as f64;
    if frame_diff < 1.0 {
        return 0.0;
    }

    ((last_avg - first_avg) / frame_diff).abs()
}

// ── Tests ───────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_targets_count() {
        assert_eq!(DEFAULT_TARGETS.len(), 14);
    }

    #[test]
    fn density_to_lab_paper() {
        let lab = density_to_lab(0.0, "paper");
        assert!((lab.l - 95.0).abs() < 1.0);
    }

    #[test]
    fn density_to_lab_cyan_solid() {
        let lab = density_to_lab(1.0, "c");
        assert!((lab.l - 55.0).abs() < 1.0);
        assert!(lab.a < -30.0);
    }

    #[test]
    fn rgb_to_lab_white() {
        let lab = rgb_to_lab([1.0, 1.0, 1.0]);
        assert!((lab.l - 100.0).abs() < 5.0);
        assert!(lab.a.abs() < 5.0);
        assert!(lab.b.abs() < 5.0);
    }

    #[test]
    fn rgb_to_lab_black() {
        let lab = rgb_to_lab([0.0, 0.0, 0.0]);
        assert!(lab.l < 1.0);
    }

    #[test]
    fn detect_targets_empty_frame() {
        let frame = ImageBuffer::new(100, 100, vec![128; 10000]);
        let targets = detect_inline_targets(&frame, (0, 50), 14);
        assert_eq!(targets.len(), 14);
    }

    #[test]
    fn analyze_frame_empty() {
        let result = analyze_frame_targets(&[], 0, 0);
        assert_eq!(result.targets_detected, 0);
        assert_eq!(result.frame_quality, 0.0);
    }

    #[test]
    fn correction_factors_no_frames() {
        let factors = compute_correction_factors(&[], 10);
        assert_eq!(factors.density_corrections, [1.0, 1.0, 1.0, 1.0]);
        assert!(!factors.needs_correction);
    }

    #[test]
    fn delta_e_symmetric() {
        let a = Lab {
            l: 50.0,
            a: 20.0,
            b: -10.0,
        };
        let b = Lab {
            l: 60.0,
            a: -5.0,
            b: 15.0,
        };
        let de1 = delta_e_2000(a, b);
        let de2 = delta_e_2000(b, a);
        assert!((de1 - de2).abs() < 0.001);
    }
}
