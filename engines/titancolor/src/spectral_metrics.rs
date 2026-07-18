//! Spectral distance metrics operating directly on reflectance curves.
//!
//! Unlike Lab-based ΔE metrics (which collapse 36-band information to 3
//! coordinates), these functions operate in the full spectral domain.
//! This is critical for metameric pair detection, ink optimization, and
//! substrate transfer prediction where perceptual metrics miss structure.

use crate::spectral::{Illuminant, SPECTRAL_BANDS, SpectralProfile};

// ── Spectral RMS Error ─────────────────────────────────────────────────────

/// Root-mean-square error between two spectral reflectance curves.
///
/// `RMS = sqrt(1/N * Σ(a_i - b_i)²)`
///
/// Range: [0, 1]. An RMS < 0.005 indicates instrument-quality spectral
/// match; 0.005–0.015 is commercial grade; > 0.03 is visually noticeable
/// under critical lighting.
#[must_use]
pub fn spectral_rms(a: &[f32; SPECTRAL_BANDS], b: &[f32; SPECTRAL_BANDS]) -> f32 {
    let sum_sq: f32 = a.iter().zip(b.iter()).map(|(x, y)| (x - y).powi(2)).sum();
    (sum_sq / SPECTRAL_BANDS as f32).sqrt()
}

// ── Spectral Angle Mapper ──────────────────────────────────────────────────

/// Spectral Angle Mapper (SAM) in radians.
///
/// `SAM = arccos(Σ(a_i · b_i) / (‖a‖ · ‖b‖))`
///
/// Measures spectral shape similarity independent of magnitude. A SAM of
/// 0 indicates identical shape. Values > 0.05 rad (~3°) indicate significant
/// spectral distortion, which often predicts metameric failure.
///
/// Returns 0.0 for zero-magnitude vectors (degenerate case).
#[must_use]
pub fn spectral_angle(a: &[f32; SPECTRAL_BANDS], b: &[f32; SPECTRAL_BANDS]) -> f32 {
    let dot: f32 = a.iter().zip(b.iter()).map(|(x, y)| x * y).sum();
    let norm_a: f32 = a.iter().map(|x| x * x).sum::<f32>().sqrt();
    let norm_b: f32 = b.iter().map(|x| x * x).sum::<f32>().sqrt();

    let denom = norm_a * norm_b;
    if denom < 1e-10 {
        return 0.0;
    }

    // Clamp argument to [-1, 1] to guard against floating-point overshoot.
    let cos_theta = (dot / denom).clamp(-1.0, 1.0);
    cos_theta.acos()
}

// ── Integrated Absolute Difference ─────────────────────────────────────────

/// Mean absolute spectral difference.
///
/// `SAD = 1/N * Σ|a_i - b_i|`
///
/// More robust to outliers than RMS. Useful for ink optimization objective
/// functions where occasional band errors should not dominate.
#[must_use]
pub fn spectral_sad(a: &[f32; SPECTRAL_BANDS], b: &[f32; SPECTRAL_BANDS]) -> f32 {
    let sum_abs: f32 = a.iter().zip(b.iter()).map(|(x, y)| (x - y).abs()).sum();
    sum_abs / SPECTRAL_BANDS as f32
}

// ── Multi-Illuminant Metameric Index ───────────────────────────────────────

/// Result of multi-illuminant metameric evaluation.
#[derive(Debug, Clone, PartialEq)]
pub struct MetamericResult {
    /// ΔE2000 under each evaluation illuminant (same order as input).
    pub delta_e_per_illuminant: [f32; 4],
    /// Maximum ΔE2000 across all illuminants (the worst case).
    pub max_delta_e: f32,
    /// Spectral RMS between the two curves.
    pub spectral_rms: f32,
    /// Spectral angle in radians.
    pub spectral_angle_rad: f32,
    /// True if the match is metameric: passes under D65 but degrades
    /// under at least one other illuminant (max ΔE > 2× min ΔE).
    pub is_metameric: bool,
}

/// Default illuminants for metameric evaluation: D65, D50, A, F11.
/// These span daylight, tungsten, and fluorescent lighting — the three
/// most common categories in print viewing.
const EVAL_ILLUMINANTS: [Illuminant; 4] = [
    Illuminant::D65,
    Illuminant::D50,
    Illuminant::A,
    Illuminant::F11,
];

/// Evaluate a spectral match under multiple illuminants.
///
/// Takes two reflectance curves and computes CIEDE2000 in Lab space under
/// D65, D50, A, and F11 illuminants. Reports the metameric index (how much
/// the match degrades when lighting changes).
///
/// A non-metameric match has consistent ΔE across all illuminants. A
/// metameric match may look identical under D65 but diverge dramatically
/// under incandescent (A) or fluorescent (F11) lighting.
#[must_use]
pub fn evaluate_metamerism(target: &SpectralProfile, sample: &SpectralProfile) -> MetamericResult {
    let mut delta_e_per_illuminant = [0.0f32; 4];

    for (idx, &ill) in EVAL_ILLUMINANTS.iter().enumerate() {
        let spd = ill.spd();
        let lab_t = target.to_lab(spd);
        let lab_s = sample.to_lab(spd);
        delta_e_per_illuminant[idx] = lab_t.delta_e_2000(&lab_s);
    }

    let max_delta_e = delta_e_per_illuminant
        .iter()
        .copied()
        .fold(0.0f32, f32::max);
    let min_delta_e = delta_e_per_illuminant
        .iter()
        .copied()
        .fold(f32::INFINITY, f32::min);

    // Metameric if worst illuminant is ≥ 2× worse than best.
    let is_metameric = min_delta_e < f32::INFINITY && max_delta_e > 2.0 * min_delta_e + 0.1;

    MetamericResult {
        delta_e_per_illuminant,
        max_delta_e,
        spectral_rms: spectral_rms(&target.bands, &sample.bands),
        spectral_angle_rad: spectral_angle(&target.bands, &sample.bands),
        is_metameric,
    }
}

// ── Tests ──────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rms_identical_curves_is_zero() {
        let a = SpectralProfile::white();
        assert!(spectral_rms(&a.bands, &a.bands) < 1e-10);
    }

    #[test]
    fn rms_known_value() {
        let a = [0.5f32; SPECTRAL_BANDS];
        let b = [0.6f32; SPECTRAL_BANDS];
        // RMS = sqrt(1/36 * 36 * 0.1²) = 0.1
        let rms = spectral_rms(&a, &b);
        assert!((rms - 0.1).abs() < 1e-5, "rms={rms}");
    }

    #[test]
    fn rms_symmetric() {
        let mut a = [0.0f32; SPECTRAL_BANDS];
        let mut b = [0.0f32; SPECTRAL_BANDS];
        for i in 0..SPECTRAL_BANDS {
            a[i] = i as f32 * 0.01;
            b[i] = i as f32 * 0.02;
        }
        assert!((spectral_rms(&a, &b) - spectral_rms(&b, &a)).abs() < 1e-10);
    }

    #[test]
    fn rms_bounded_zero_to_one() {
        let a = [0.0f32; SPECTRAL_BANDS];
        let b = [1.0f32; SPECTRAL_BANDS];
        let rms = spectral_rms(&a, &b);
        assert!(rms >= 0.0 && rms <= 1.0, "rms={rms}");
    }

    #[test]
    fn sam_identical_curves_is_zero() {
        let a = SpectralProfile::white();
        assert!(spectral_angle(&a.bands, &a.bands) < 1e-6);
    }

    #[test]
    fn sam_opposite_directions_is_pi() {
        let mut a = [0.5f32; SPECTRAL_BANDS];
        let mut b = [0.0f32; SPECTRAL_BANDS];
        // Make a and b point in opposite half-spaces
        for i in 0..SPECTRAL_BANDS {
            a[i] = 1.0;
            b[i] = -1.0; // Will be clamped in practice, but test the math
        }
        // SAM between [1,...,1] and [-1,...,-1] = π
        let sam = spectral_angle(&a, &b);
        // b has negative values, which are invalid reflectance but test the math
        assert!(sam > 3.0, "sam={sam}");
    }

    #[test]
    fn sam_zero_vectors_is_zero() {
        let a = [0.0f32; SPECTRAL_BANDS];
        let b = [0.0f32; SPECTRAL_BANDS];
        assert!(spectral_angle(&a, &b) < 1e-10);
    }

    #[test]
    fn sam_orthogonal_directions_is_half_pi() {
        let mut a = [0.0f32; SPECTRAL_BANDS];
        let mut b = [0.0f32; SPECTRAL_BANDS];
        // First half positive, second half zero for a
        for i in 0..SPECTRAL_BANDS / 2 {
            a[i] = 1.0;
        }
        // Second half positive, first half zero for b
        for i in SPECTRAL_BANDS / 2..SPECTRAL_BANDS {
            b[i] = 1.0;
        }
        let sam = spectral_angle(&a, &b);
        let half_pi = std::f32::consts::FRAC_PI_2;
        assert!(
            (sam - half_pi).abs() < 0.01,
            "sam={sam}, expected {half_pi}"
        );
    }

    #[test]
    fn sad_identical_curves_is_zero() {
        let a = SpectralProfile::white();
        assert!(spectral_sad(&a.bands, &a.bands) < 1e-10);
    }

    #[test]
    fn sad_known_value() {
        let a = [0.3f32; SPECTRAL_BANDS];
        let b = [0.8f32; SPECTRAL_BANDS];
        // SAD = |0.3 - 0.8| = 0.5
        let sad = spectral_sad(&a, &b);
        assert!((sad - 0.5).abs() < 1e-5, "sad={sad}");
    }

    #[test]
    fn sad_symmetric() {
        let mut a = [0.0f32; SPECTRAL_BANDS];
        let mut b = [0.0f32; SPECTRAL_BANDS];
        for i in 0..SPECTRAL_BANDS {
            a[i] = i as f32 / SPECTRAL_BANDS as f32;
            b[i] = 1.0 - a[i];
        }
        assert!((spectral_sad(&a, &b) - spectral_sad(&b, &a)).abs() < 1e-10);
    }

    #[test]
    fn metameric_result_same_spectrum_is_not_metameric() {
        let white = SpectralProfile::white();
        let result = evaluate_metamerism(&white, &white);
        assert!(result.max_delta_e < 0.01);
        assert!(!result.is_metameric);
        assert!(result.spectral_rms < 1e-10);
    }

    #[test]
    fn metameric_result_catches_visible_difference() {
        let white = SpectralProfile::white();
        let mut shifted = SpectralProfile::white();
        // Shift blue end down, red end up — creates a yellowish spectrum
        for i in 0..10 {
            shifted.bands[i] = 0.5;
        }
        let result = evaluate_metamerism(&white, &shifted);
        assert!(result.max_delta_e > 1.0, "max_dE={}", result.max_delta_e);
        assert!(result.spectral_rms > 0.01);
    }

    #[test]
    fn metameric_index_illuminant_count() {
        let a = SpectralProfile::white();
        let b = SpectralProfile::white();
        let result = evaluate_metamerism(&a, &b);
        assert_eq!(result.delta_e_per_illuminant.len(), 4);
    }
}
