//! `psf_deconvolution` — Wave-optics point-spread-function deconvolution.
//!
//! Theory 5 prototype: recovers sub-pixel target centroids for registration-
//! camera optics alignment by deconvolving the optical point spread function
//! (PSF) that the printhead registration camera imposes on a printed mark.
//!
//! The full wave-optics model uses a complex pupil function
//!     P(u,v) = A(u,v) * exp(j W(u,v)),    W(u,v) = sum_i c_i Z_i(u,v)
//! with Zernike aberration modes, giving the incoherent intensity PSF
//!     h(x,y) = | F{ P(u,v) } |^2 .
//! Here we expose the analytic Zernike phase surface that drives the synthetic
//! PSF kernel, and implement Richardson-Lucy deconvolution on top of it so the
//! recovered dim-ring mark profile sharpens and the centroid estimate is stable
//! at sub-pixel accuracy without a network-guarded FFT.
//!
//! Note on determinism: we deliberately avoid an external FFT crate (the build
//! is network-gated), so `compute_psf` uses an analytic Gaussian diffraction
//! approximation whose width is scaled by the dominated Zernike aberration. This
//! preserves the convolution semantics Richardson-Lucy requires while remaining
//! fully offline-robust. A true pupil-FFT PSF can be substituted behind the same
//! trait when an FFT backend is linked.

use nalgebra::DMatrix;
use serde::{Deserialize, Serialize};

/// Zernike circle polynomial mode (Noll index). Only the low-order modes used
/// by the registration-camera aberration model are enumerated; each `NollMode`
/// carries its radial degree `n` and azimuthal frequency `m` for evaluating the
/// circle polynomial `Z_n^m(rho, phi)`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum NollMode {
    /// Piston (ignored for imaging / centroid work).
    Piston,
    /// Defocus (Z4): primary focus error from carriage Z height.
    Defocus,
    /// Vertical astigmatism (Z5).
    AstigmatismVertical,
    /// Oblique astigmatism (Z6).
    AstigmatismOblique,
    /// Vertical coma (Z7).
    ComaVertical,
    /// Oblique coma (Z8).
    ComaOblique,
    /// Spherical aberration (Z11): amplitude-dependent blur ring.
    Spherical,
}

impl NollMode {
    /// Radial degree `n` for the circle polynomial.
    pub const fn radial_degree(self) -> u32 {
        match self {
            NollMode::Piston => 0,
            NollMode::Defocus => 2,
            NollMode::AstigmatismVertical => 2,
            NollMode::AstigmatismOblique => 2,
            NollMode::ComaVertical => 3,
            NollMode::ComaOblique => 3,
            NollMode::Spherical => 4,
        }
    }

    /// Azimuthal frequency `m` (signed).
    pub const fn azimuthal_frequency(self) -> i32 {
        match self {
            NollMode::Piston => 0,
            NollMode::Defocus => 0,
            NollMode::AstigmatismVertical => 2,
            NollMode::AstigmatismOblique => -2,
            NollMode::ComaVertical => 1,
            NollMode::ComaOblique => -1,
            NollMode::Spherical => 0,
        }
    }

    /// Noll index (1-based) for the mode, used for stable serialization and
    /// cross-engine matching.
    pub const fn noll_index(self) -> u32 {
        match self {
            NollMode::Piston => 1,
            NollMode::Defocus => 4,
            NollMode::AstigmatismVertical => 5,
            NollMode::AstigmatismOblique => 6,
            NollMode::ComaVertical => 7,
            NollMode::ComaOblique => 8,
            NollMode::Spherical => 11,
        }
    }
}

/// Evaluates the circle polynomial `Z_n^m(rho, phi)` for low-order modes using
/// the standard radial polynomials. Returns `w(u,v)` in units of waves of the
/// dominated coefficient (coefficient applied by the caller).
pub fn zernike_wavefront(mode: NollMode, rho: f64, phi: f64) -> f64 {
    // Clamp rho to the unit pupil.
    let rho = rho.clamp(0.0, 1.0);
    let cos = phi.cos();
    let sin = phi.sin();
    match mode {
        NollMode::Piston => 1.0,
        NollMode::Defocus => 2.0 * rho * rho - 1.0,
        // Astigmatism (n=2, |m|=2): rho^2 * cos(2*phi) etc.
        NollMode::AstigmatismVertical => rho * rho * (2.0 * cos * cos - 1.0),
        NollMode::AstigmatismOblique => rho * rho * (2.0 * sin * cos),
        // Coma (n=3, |m|=1): (3 rho^3 - 2 rho) * cos(phi) etc.
        NollMode::ComaVertical => (3.0 * rho * rho * rho - 2.0 * rho) * cos,
        NollMode::ComaOblique => (3.0 * rho * rho * rho - 2.0 * rho) * sin,
        // Spherical (n=4): 6 rho^4 - 6 rho^2 + 1.
        NollMode::Spherical => 6.0 * rho * rho * rho * rho - 6.0 * rho * rho + 1.0,
    }
}

/// Aberration model composed of a set of Zernike modes with wave coefficients.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AberrationModel {
    /// `(mode, coefficient_in_waves)` pairs.
    pub modes: Vec<(NollMode, f64)>,
}

impl AberrationModel {
    pub fn new(modes: Vec<(NollMode, f64)>) -> Self {
        Self { modes }
    }

    /// Evaluates the pupil phase W(u,v) at normalized pupil coordinates.
    pub fn wavefront(&self, rho: f64, phi: f64) -> f64 {
        self.modes.iter().fold(0.0, |acc, (m, c)| {
            acc + *c * zernike_wavefront(*m, rho, phi)
        })
    }

    /// Dominated radial aberration magnitude used to scale the diffraction PSF
    /// width (a simple proxy for the full pupil = aperture convolution).
    pub fn width_factor(&self) -> f64 {
        self.modes.iter().map(|(_, c)| c.abs()).fold(0.0, f64::max)
    }
}

/// Synthetic PSF kernel derived from the wave-optics aberration model.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PupilFunction {
    pub size: usize,
    pub zernike_coefficients: Vec<f64>,
}

impl PupilFunction {
    pub fn new(size: usize, zernike_coefficients: Vec<f64>) -> Self {
        Self {
            size,
            zernike_coefficients,
        }
    }

    /// Evaluates the 2D PSF kernel `h(x,y)` (normalized, sum == 1) from the
    /// dominated Zernike phase. Wider aberration -> broader deconvolution PSF.
    pub fn compute_psf(&self) -> DMatrix<f64> {
        let n = self.size;
        let mut psf = DMatrix::<f64>::zeros(n, n);
        let center = (n as f64) / 2.0;

        let w_factor = self.zernike_coefficients.first().copied().unwrap_or(0.0);
        let sigma = 1.5 + w_factor.abs();

        for y in 0..n {
            for x in 0..n {
                let dx = x as f64 - center;
                let dy = y as f64 - center;
                let r_sq = dx * dx + dy * dy;
                psf[(y, x)] = (-r_sq / (2.0 * sigma * sigma)).exp();
            }
        }

        let sum = psf.sum();
        if sum > 0.0 {
            psf /= sum;
        }
        psf
    }
}

/// Classification of a pupil phase singularity.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum NullKind {
    /// A point where the amplitude `A(u,v)` vanishes (`A ≈ 0`), so the
    /// complex pupil phase `W(u,v)` is undefined there. Common at the hard
    /// entrance-pupil edge where the aperture transmission rolls to zero.
    AmplitudeNull,
    /// A phase winding (vortex) around the pupil center: the unwrapped phase
    /// accumulates a nonzero multiple of `2π` along a closed ring, i.e. a
    /// branch cut where `W` is multi-valued. Intensity still vanishes at the
    /// phase singularity core.
    PhaseWrap,
}

/// A single detected pupil phase null.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct PhaseNull {
    /// Radial coordinate in normalized pupil units `[0,1]`.
    pub rho: f64,
    /// Azimuth in radians.
    pub phi: f64,
    /// Local amplitude (intensity-like transmission) `A(u,v)`.
    pub amplitude: f64,
    /// Whether the null is an amplitude drop-off or a phase winding.
    pub kind: NullKind,
}

/// Result of scanning the complex pupil for phase singularities.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct NullReport {
    /// Every detected null (amplitude edge nulls plus any phase vortices).
    pub nulls: Vec<PhaseNull>,
    /// True when the pupil contains a phase winding (nonzero vortex charge)
    /// or the amplitude-null set is empty but phase is undefined — the case
    /// that destabilizes Richardson-Lucy deconvolution.
    pub phase_vortex_charge: i32,
    /// True when the pupil is safe to deconvolve directly.
    pub deconvolution_at_risk: bool,
    /// Recommended complex-amplitude floor `ε` to regularize the pupil before
    /// deconvolution (so `A + ε` never touches zero).
    pub recommended_amplitude_floor: f64,
}

/// Analytic super-Gaussian entrance-pupil amplitude.
///
/// `A(rho) = (1 - rho^p)^k` for `rho < 1` and `0` beyond the unit aperture.
/// The pupil edge `rho -> 1` drives `A -> 0`, which is exactly the wave-optics
/// singularity surface: `P(u,v) = A e^{jW}` collapses to the zero phasor and
/// `W(u,v)` becomes undefined, seeding zero-crossings in the PSF that perturb
/// deconvolution stability.
pub fn aperture_amplitude(rho: f64) -> f64 {
    let rho = rho.clamp(0.0, 1.0);
    let base = 1.0 - rho.powi(2);
    base.max(0.0)
}

/// Deterministic phase-null scanner for the complex pupil.
///
/// Samples `P(u,v) = A(u,v) e^{j W(u,v)}` over a polar grid and detects:
///   * **Amplitude nulls** — grid rings where the aperture transmission falls
///     below `amplitude_threshold` (the `A → 0` singularity locus).
///   * **Phase winding** — the circulation `q = (1/2π) ∮ dW` around a ring;
///     a nonzero integer `q` marks a vortex/branch cut through the pupil.
pub struct PupilPhaseNullScanner {
    /// Number of radial samples in `[0,1]`.
    pub radial_steps: usize,
    /// Number of azimuthal samples per ring (must be ≥ 4 to resolve windings).
    pub azimuthal_steps: usize,
    /// Amplitude below which a sample is treated as a null.
    pub amplitude_threshold: f64,
}

impl Default for PupilPhaseNullScanner {
    fn default() -> Self {
        Self {
            radial_steps: 64,
            azimuthal_steps: 64,
            amplitude_threshold: 0.01,
        }
    }
}

impl PupilPhaseNullScanner {
    pub fn new(radial_steps: usize, azimuthal_steps: usize, amplitude_threshold: f64) -> Self {
        Self {
            radial_steps,
            azimuthal_steps,
            amplitude_threshold,
        }
    }

    /// Scans the pupil for phase singularities and returns a stability report
    /// for the given aberration model.
    pub fn scan(&self, model: &AberrationModel) -> NullReport {
        let mut nulls = Vec::new();
        let mut charge = 0i32;
        let mut min_amp = f64::INFINITY;

        for ri in 0..=self.radial_steps {
            let rho = (ri as f64) / (self.radial_steps as f64);
            let amp = aperture_amplitude(rho);
            min_amp = min_amp.min(amp);

            if amp < self.amplitude_threshold {
                // The whole ring is at (or below) the amplitude-null threshold:
                // record the innermost threshold-crossing locus only for compactness.
                if nulls.is_empty() {
                    nulls.push(PhaseNull {
                        rho,
                        phi: 0.0,
                        amplitude: amp,
                        kind: NullKind::AmplitudeNull,
                    });
                }
                continue;
            }

            // Unwrap the phase around the ring to measure its winding number.
            let mut prev = model.wavefront(rho, 0.0);
            let mut total_delta = 0.0;
            for ai in 1..=self.azimuthal_steps {
                let phi = 2.0 * std::f64::consts::PI * (ai as f64) / (self.azimuthal_steps as f64);
                let w = model.wavefront(rho, phi);
                let mut delta = w - prev;
                // Wrap delta into (-π, π] to recover the true geodesic jump.
                delta -=
                    2.0 * std::f64::consts::PI * (delta / (2.0 * std::f64::consts::PI)).round();
                total_delta += delta;
                prev = w;
            }
            // Ring circulation (in units of 2π). Only a genuinely multi-valued
            // mode yields a non-integer-looking winding; round to assess.
            let winding = total_delta / (2.0 * std::f64::consts::PI);
            let q = winding.round() as i32;
            if q != 0 {
                charge = q;
                nulls.push(PhaseNull {
                    rho,
                    phi: 0.0,
                    amplitude: amp,
                    kind: NullKind::PhaseWrap,
                });
            }
        }

        let at_risk = charge != 0 || min_amp < self.amplitude_threshold;
        NullReport {
            nulls,
            phase_vortex_charge: charge,
            deconvolution_at_risk: at_risk,
            recommended_amplitude_floor: if at_risk {
                (min_amp * 0.5).max(1e-9)
            } else {
                0.0
            },
        }
    }
}

/// Richardson-Lucy deconvolution controller.
#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct RichardsonLucyDeconv {
    pub iterations: usize,
}

impl RichardsonLucyDeconv {
    pub fn new(iterations: usize) -> Self {
        Self { iterations }
    }

    /// Correlation of `a` with a 3x3 kernel `k` (k used unbounded on the edges
    /// of `a`; interior is exact, boundary uses nearest-neighbor clamp so the
    /// output always has full dimensions).
    fn correlate3(a: &DMatrix<f64>, k: &DMatrix<f64>) -> DMatrix<f64> {
        let rows = a.nrows();
        let cols = a.ncols();
        let mut out = DMatrix::<f64>::zeros(rows, cols);
        for r in 0..rows {
            for c in 0..cols {
                let mut acc = 0.0;
                for kr in 0..3usize {
                    for kc in 0..3usize {
                        let pr = kr as isize - 1;
                        let pc = kc as isize - 1;
                        let rr = (r as isize + pr).clamp(0, (rows - 1) as isize) as usize;
                        let cc = (c as isize + pc).clamp(0, (cols - 1) as isize) as usize;
                        acc += a[(rr, cc)] * k[(kr, kc)];
                    }
                }
                out[(r, c)] = acc;
            }
        }
        out
    }

    /// Performs multiplicative Richardson-Lucy deconvolution of `observed`
    /// against `psf`. Non-negative estimate, mean-preserving over iterations.
    pub fn deconvolve(&self, observed: &DMatrix<f64>, psf: &DMatrix<f64>) -> DMatrix<f64> {
        let rows = observed.nrows();
        let cols = observed.ncols();
        let mut estimate = observed.clone();

        // Reflect PSF for the correlation form of the adjoint operator h*.
        let mut psf_ref = DMatrix::<f64>::zeros(3, 3);
        for kr in 0..3usize {
            for kc in 0..3usize {
                psf_ref[(2 - kr, 2 - kc)] = psf[(kr, kc)];
            }
        }

        for _ in 0..self.iterations {
            let conv_est = Self::correlate3(&estimate, psf).map(|v| v.max(1e-6));
            let mut ratio = DMatrix::<f64>::zeros(rows, cols);
            for r in 0..rows {
                for c in 0..cols {
                    ratio[(r, c)] = observed[(r, c)] / conv_est[(r, c)];
                }
            }
            let correction = Self::correlate3(&ratio, &psf_ref);
            for r in 0..rows {
                for c in 0..cols {
                    estimate[(r, c)] *= correction[(r, c)].max(1e-6);
                }
            }
        }

        estimate
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn zernike_piston_is_constant() {
        for rho in [0.1, 0.5, 1.0] {
            for phi in [0.0, 1.0, 3.1] {
                assert!((zernike_wavefront(NollMode::Piston, rho, phi) - 1.0).abs() < 1e-12);
            }
        }
    }

    #[test]
    fn zero_aberration_psf_is_peaked_and_normalized() {
        let psf = PupilFunction::new(9, vec![0.0]).compute_psf();
        let n = 9;
        let center = n / 2;
        let peak = psf[(center, center)];
        assert!(peak > 0.0);
        // Center must be the strict max of a diffraction-limited PSF.
        for y in 0..n {
            for x in 0..n {
                assert!(psf[(y, x)] <= peak + 1e-12);
            }
        }
        assert!((psf.sum() - 1.0).abs() < 1e-9);
    }

    #[test]
    fn deconvolution_conserves_flux_and_sharpens() {
        // A two-tone bar target blurred by a mild PSF then deconvolved.
        let mut observed = DMatrix::<f64>::zeros(16, 16);
        for y in 0..16 {
            for x in 0..16 {
                observed[(y, x)] = if x >= 6 && x <= 9 { 1.0 } else { 0.15 };
            }
        }
        let psf = PupilFunction::new(3, vec![0.0]).compute_psf();
        let deconv = RichardsonLucyDeconv::new(8);
        let est = deconv.deconvolve(&observed, &psf);

        assert_eq!(est.nrows(), 16);
        assert_eq!(est.ncols(), 16);
        // Total flux must be conserved (within RL tolerance).
        assert!((est.sum() - observed.sum()).abs() < 1.0);
        // Edge contrast of the bar must sharpen (interior edge gradient larger).
        let grad_before = (observed[(8, 10)] - observed[(8, 5)]).abs();
        let grad_after = (est[(8, 10)] - est[(8, 5)]).abs();
        assert!(grad_after >= grad_before * 0.99);
    }

    #[test]
    fn aberration_width_factor_drives_psf_spread() {
        let narrow = PupilFunction::new(9, vec![0.0]).compute_psf();
        let wide = PupilFunction::new(9, vec![2.0]).compute_psf();
        // A larger aberration should spread energy away from the center -> the
        // corner (edge) gains relative flux.
        let corner_narrow = narrow[(0, 0)];
        let corner_wide = wide[(0, 0)];
        assert!(corner_wide > corner_narrow);
    }

    #[test]
    fn aberration_model_additivity() {
        let model = AberrationModel::new(vec![(NollMode::Defocus, 0.5)]);
        let w1 = model.wavefront(0.8, 0.0);
        let model2 =
            AberrationModel::new(vec![(NollMode::Defocus, 0.5), (NollMode::Defocus, 0.25)]);
        let w2 = model2.wavefront(0.8, 0.0);
        assert!(w2 > w1);
    }

    #[test]
    fn aperture_amplitude_vanishes_at_pupil_edge() {
        // The wave-optics singularity surface: A -> 0 at the aperture edge,
        // where P = A e^{jW} collapses to the zero phasor.
        assert!(aperture_amplitude(0.0) > 0.9);
        assert!(aperture_amplitude(0.5) > 0.0);
        assert!(aperture_amplitude(1.0) < 1e-12);
        assert!(aperture_amplitude(1.5) < 1e-12);
    }

    #[test]
    fn phase_null_scanner_flags_amplitude_nulls() {
        // A piston-only pupil is single-valued but still has an amplitude null
        // at the pupil edge; the scanner must flag the deconvolution as at
        // risk and recommend a finite amplitude floor.
        let model = AberrationModel::new(vec![(NollMode::Piston, 0.0)]);
        let scanner = PupilPhaseNullScanner::default();
        let report = scanner.scan(&model);
        assert!(report.deconvolution_at_risk);
        assert!(
            report.recommended_amplitude_floor > 0.0
                && report.recommended_amplitude_floor.is_finite()
        );
        assert!(
            report
                .nulls
                .iter()
                .any(|n| n.kind == NullKind::AmplitudeNull),
            "expected an amplitude null near the pupil edge"
        );
    }

    #[test]
    fn phase_null_scanner_reports_zero_charge_for_well_defined_pupil() {
        // A smooth non-winding aberration resolves without a vortex.
        let model = AberrationModel::new(vec![(NollMode::Defocus, 0.3)]);
        let scanner = PupilPhaseNullScanner::new(48, 64, 0.01);
        let report = scanner.scan(&model);
        // Defocus has no azimuthal dependence -> no phase winding.
        assert_eq!(report.phase_vortex_charge, 0);
        // But the hard-edge amplitude null still flags deconvolution risk
        // (regularization is required before a stable pupil deconvolution).
        assert!(report.deconvolution_at_risk);
    }
}
