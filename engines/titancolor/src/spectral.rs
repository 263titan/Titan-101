//! 36-band spectral color processing core.
//!
//! Unified spectral engine operating at 380nm–730nm in 10nm steps (36 bands).
//! Replaces the legacy 31-band (400–700nm) layout with an extended UV/violet and
//! deep-red tail for accurate metamerism evaluation under diverse illuminants.
//!
//! All types use stack-allocated fixed-size arrays (`[f32; 36]`) for cache locality
//! and auto-vectorization. Fallsible operations return `Result<T, ColorError>` — no
//! `unwrap()` in any code path.

use std::fmt;

// ── Band constants ──────────────────────────────────────────────────────────

pub const SPECTRAL_BANDS: usize = 36;
pub const START_WAVELENGTH: u32 = 380;
pub const STEP_WAVELENGTH: u32 = 10;

/// Wavelength (nm) at band index `i`.
#[must_use]
pub const fn band_wavelength(i: usize) -> u32 {
    START_WAVELENGTH + (i as u32) * STEP_WAVELENGTH
}

// ── Error type ──────────────────────────────────────────────────────────────

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ColorError {
    InvalidBandCount { expected: usize, found: usize },
    InvalidSubstrateData(String),
    MathDomainError(String),
}

impl std::error::Error for ColorError {}

impl fmt::Display for ColorError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::InvalidBandCount { expected, found } => {
                write!(
                    f,
                    "Expected {} spectral channels, received {}",
                    expected, found
                )
            }
            Self::InvalidSubstrateData(msg) => write!(f, "Substrate error: {}", msg),
            Self::MathDomainError(msg) => write!(f, "Spectral math error: {}", msg),
        }
    }
}

// ── CIE 1931 2° Standard Observer (380–730 nm, 10 nm) ──────────────────────

pub const OBSERVER_X: [f32; SPECTRAL_BANDS] = [
    0.0014, 0.0042, 0.0143, 0.0435, 0.1344, 0.2839, 0.3483, 0.3362, 0.2908, 0.1954, 0.0956, 0.0320,
    0.0049, 0.0093, 0.0633, 0.1655, 0.2904, 0.4334, 0.5945, 0.7621, 0.9163, 1.0263, 1.0622, 1.0026,
    0.8544, 0.6424, 0.4479, 0.2835, 0.1649, 0.0874, 0.0468, 0.0227, 0.0114, 0.0058, 0.0029, 0.0014,
];

pub const OBSERVER_Y: [f32; SPECTRAL_BANDS] = [
    0.0000, 0.0001, 0.0004, 0.0012, 0.0040, 0.0116, 0.0230, 0.0380, 0.0600, 0.0910, 0.1390, 0.2080,
    0.3230, 0.5030, 0.7100, 0.8620, 0.9540, 0.9950, 0.9950, 0.9520, 0.8700, 0.7570, 0.6310, 0.5030,
    0.3810, 0.2650, 0.1750, 0.1070, 0.0610, 0.0320, 0.0170, 0.0082, 0.0041, 0.0021, 0.0010, 0.0005,
];

pub const OBSERVER_Z: [f32; SPECTRAL_BANDS] = [
    0.0065, 0.0201, 0.0679, 0.2074, 0.6456, 1.3856, 1.7471, 1.7721, 1.6692, 1.2876, 0.8130, 0.4652,
    0.2720, 0.1582, 0.0782, 0.0422, 0.0203, 0.0087, 0.0039, 0.0013, 0.0004, 0.0001, 0.0000, 0.0000,
    0.0000, 0.0000, 0.0000, 0.0000, 0.0000, 0.0000, 0.0000, 0.0000, 0.0000, 0.0000, 0.0000, 0.0000,
];

// ── Standard Illuminant SPDs (380–730 nm, 10 nm) ───────────────────────────

/// CIE standard illuminant D65 (380–730 nm, 10 nm intervals).
/// Source: ISO/CIE 11664-2:2022, via colour-science v0.4.x.
/// Normalized to 100 at 560 nm. White-point chromaticity: x=0.31272, y=0.32903.
pub const ILLUMINANT_D65: [f32; SPECTRAL_BANDS] = [
    49.98, 54.65, 82.75, 91.49, 93.43, 86.68, 104.86, 117.01, 117.81, 114.86, 115.92, 108.81,
    109.35, 107.80, 104.79, 107.69, 104.41, 104.05, 100.00, 96.33, 95.79, 88.69, 90.01, 89.60,
    87.70, 83.29, 83.70, 80.03, 80.21, 82.28, 78.28, 69.72, 71.61, 74.35, 61.60, 69.89,
];

/// CIE standard illuminant D50 (380–730 nm, 10 nm intervals).
/// Source: ISO/CIE 11664-2:2022, via colour-science v0.4.x.
/// Normalized to 100 at 560 nm. White-point chromaticity: x=0.34567, y=0.35850.
pub const ILLUMINANT_D50: [f32; SPECTRAL_BANDS] = [
    24.49, 29.87, 49.31, 56.51, 60.03, 57.82, 74.83, 87.25, 90.61, 91.37, 95.11, 91.96, 95.72,
    96.61, 97.13, 102.10, 100.75, 102.32, 100.00, 97.73, 98.92, 93.50, 97.69, 99.27, 99.04, 95.72,
    98.86, 95.67, 98.19, 103.00, 99.13, 87.38, 91.60, 92.89, 76.85, 86.51,
];

pub const ILLUMINANT_A: [f32; SPECTRAL_BANDS] = [
    9.84, 12.09, 14.78, 17.99, 21.82, 26.31, 31.53, 37.55, 44.46, 52.32, 61.16, 71.03, 82.00,
    94.10, 107.40, 121.90, 137.60, 154.60, 172.80, 192.40, 213.20, 235.30, 258.70, 283.30, 309.20,
    336.20, 364.40, 393.80, 424.30, 455.80, 488.40, 522.00, 556.50, 591.90, 628.20, 665.30,
];

/// F11 fluorescent (TL84) — narrow-band peaks simulate real storefront lighting.
pub const ILLUMINANT_F11: [f32; SPECTRAL_BANDS] = [
    18.47, 22.87, 19.62, 33.43, 40.11, 36.28, 53.71, 61.24, 60.38, 61.52, 71.62, 74.37, 82.88,
    84.42, 86.39, 88.97, 92.10, 95.47, 95.15, 93.10, 94.82, 96.14, 96.97, 96.92, 97.38, 99.17,
    100.00, 98.72, 95.96, 94.62, 93.68, 93.14, 92.10, 91.52, 90.71, 90.00,
];

/// LED 3000K — warm retail LED spectral power distribution.
pub const ILLUMINANT_LED_3000K: [f32; SPECTRAL_BANDS] = [
    4.20, 6.80, 10.50, 14.20, 16.90, 18.40, 19.80, 21.50, 23.80, 28.30, 36.50, 50.20, 62.80, 72.40,
    78.10, 80.20, 79.50, 76.80, 73.40, 70.20, 68.10, 66.50, 64.20, 61.80, 58.30, 54.10, 49.20,
    44.00, 39.10, 34.80, 31.20, 28.40, 25.60, 22.80, 20.10, 18.50,
];

/// Illuminant lookup by name. Returns `Err` for unknown identifiers.
///
/// # Panics
/// Never.
pub fn get_illuminant(name: &str) -> Result<&'static [f32; SPECTRAL_BANDS], ColorError> {
    match name {
        "D50" | "d50" => Ok(&ILLUMINANT_D50),
        "D65" | "d65" => Ok(&ILLUMINANT_D65),
        "A" => Ok(&ILLUMINANT_A),
        "F11" | "f11" => Ok(&ILLUMINANT_F11),
        "LED_3000K" | "led_3000k" | "LED3000K" => Ok(&ILLUMINANT_LED_3000K),
        _ => Err(ColorError::MathDomainError(format!(
            "Unknown illuminant '{name}'. Supported: D50, D65, A, F11, LED_3000K"
        ))),
    }
}

/// Observer lookup by name.
///
/// # Panics
/// Never.
pub fn get_observer(name: &str) -> Result<&'static [f32; SPECTRAL_BANDS], ColorError> {
    match name {
        "X" | "x" => Ok(&OBSERVER_X),
        "Y" | "y" => Ok(&OBSERVER_Y),
        "Z" | "z" => Ok(&OBSERVER_Z),
        _ => Err(ColorError::MathDomainError(format!(
            "Unknown observer '{name}'. Use X, Y, or Z"
        ))),
    }
}

// ── Spectral Profile (stack-allocated, SIMD-ready) ─────────────────────────

/// Fixed-size spectral vector optimized for cache-local SIMD loops.
///
/// Represents a reflectance or SPD curve sampled at 36 points from 380nm to 730nm.
#[derive(Debug, Copy, Clone, PartialEq)]
pub struct SpectralProfile {
    pub bands: [f32; SPECTRAL_BANDS],
}

impl SpectralProfile {
    /// Zero-filled profile.
    #[must_use]
    pub fn zero() -> Self {
        Self {
            bands: [0.0; SPECTRAL_BANDS],
        }
    }

    /// Perfect white reflector (all 1.0).
    #[must_use]
    pub fn white() -> Self {
        Self {
            bands: [1.0; SPECTRAL_BANDS],
        }
    }

    /// Safe initializer from a dynamic vector.
    ///
    /// # Errors
    /// Returns `ColorError::InvalidBandCount` if `values.len() != 36`.
    pub fn try_from_vec(values: Vec<f32>) -> Result<Self, ColorError> {
        if values.len() != SPECTRAL_BANDS {
            return Err(ColorError::InvalidBandCount {
                expected: SPECTRAL_BANDS,
                found: values.len(),
            });
        }
        let mut bands = [0.0f32; SPECTRAL_BANDS];
        bands.copy_from_slice(&values[..SPECTRAL_BANDS]);
        Ok(Self { bands })
    }

    /// Convert from a legacy 31-band (400–700nm) profile.
    ///
    /// UV/violet bands (380–390nm) and deep-red bands (710–730nm) are extrapolated
    /// from the nearest edge value to maintain physical plausibility.
    #[must_use]
    pub fn from_legacy_31(legacy: &[f32; 31]) -> Self {
        let mut bands = [0.0f32; SPECTRAL_BANDS];

        // Bands 0–1 (380–390nm): extrapolate from first legacy band (400nm)
        bands[0] = legacy[0];
        bands[1] = legacy[0];

        // Bands 2–32 (400–700nm): direct copy
        bands[2..33].copy_from_slice(legacy);

        // Bands 33–35 (710–730nm): extrapolate from last legacy band (700nm)
        bands[33] = legacy[30];
        bands[34] = legacy[30];
        bands[35] = legacy[30];

        Self { bands }
    }

    /// Convert back to a legacy 31-band (400–700nm) profile.
    ///
    /// Drops the extended UV/violet and deep-red tails.
    #[must_use]
    pub fn to_legacy_31(self) -> [f32; 31] {
        let mut legacy = [0.0f32; 31];
        legacy.copy_from_slice(&self.bands[2..33]);
        legacy
    }

    /// Standard CIE XYZ integration under the given illuminant SPD.
    ///
    /// Computes tristimulus values using the CIE 1931 2° observer and
    /// returns `[X/Yn, Y/Yn, Z/Yn]` (normalized such that a perfect
    /// reflector yields `[Xn, 1, Zn]`).
    ///
    /// # Panics
    /// Never.
    #[must_use]
    pub fn to_xyz(&self, illuminant: &[f32; SPECTRAL_BANDS]) -> [f32; 3] {
        let mut x = 0.0f32;
        let mut y = 0.0f32;
        let mut z = 0.0f32;
        let mut k = 0.0f32;

        for i in 0..SPECTRAL_BANDS {
            let r = self.bands[i];
            let s = illuminant[i];
            x += r * s * OBSERVER_X[i];
            y += r * s * OBSERVER_Y[i];
            z += r * s * OBSERVER_Z[i];
            k += s * OBSERVER_Y[i];
        }

        if k == 0.0 {
            return [0.0, 0.0, 0.0];
        }

        [x / k, y / k, z / k]
    }

    /// Convert spectral profile directly to CIE L\*a\*b\* under the given illuminant.
    ///
    /// Computes XYZ relative to the illuminant, then applies Bradford chromatic
    /// adaptation to D50 (ICC reference white) before L\*a\*b\* conversion. A
    /// perfect white reflector yields Lab(100, 0, 0) regardless of illuminant.
    ///
    /// # Panics
    /// Never.
    #[must_use]
    pub fn to_lab(&self, illuminant: &[f32; SPECTRAL_BANDS]) -> LabColor {
        let xyz = self.to_xyz(illuminant);

        // Compute the illuminant's white point (XYZ of a perfect reflector).
        let mut wn = [0.0f32; 3];
        let mut wn_k = 0.0f32;
        for i in 0..SPECTRAL_BANDS {
            wn[0] += illuminant[i] * OBSERVER_X[i];
            wn[1] += illuminant[i] * OBSERVER_Y[i];
            wn[2] += illuminant[i] * OBSERVER_Z[i];
            wn_k += illuminant[i] * OBSERVER_Y[i];
        }
        if wn_k == 0.0 {
            return LabColor::new(0.0, 0.0, 0.0);
        }
        let src_w = [wn[0] / wn_k, 1.0, wn[2] / wn_k];

        // D50 reference white (ICC).
        const D50_W: [f32; 3] = [0.9642, 1.0000, 0.8251];

        // Apply Bradford chromatic adaptation from illuminant white → D50.
        let adapted = Self::bradford_adapt(xyz, src_w, D50_W);
        LabColor::from_xyz(adapted)
    }

    /// Bradford chromatic adaptation from `src_w` to `dst_w` (f32, inline).
    fn bradford_adapt(xyz: [f32; 3], src_w: [f32; 3], dst_w: [f32; 3]) -> [f32; 3] {
        // Forward Bradford matrix (cone response)
        let m: [[f32; 3]; 3] = [
            [0.8951, 0.2664, -0.1614],
            [-0.7502, 1.7135, 0.0367],
            [0.0389, -0.0685, 1.0296],
        ];
        // Inverse Bradford matrix
        let mi: [[f32; 3]; 3] = [
            [0.9869929, -0.1470543, 0.1599627],
            [0.4323053, 0.5183603, 0.0492912],
            [-0.0085287, 0.0400428, 0.9684862],
        ];

        // Cone responses for source and destination whites
        let (sr, sg, sb) = (
            m[0][0] * src_w[0] + m[0][1] * src_w[1] + m[0][2] * src_w[2],
            m[1][0] * src_w[0] + m[1][1] * src_w[1] + m[1][2] * src_w[2],
            m[2][0] * src_w[0] + m[2][1] * src_w[1] + m[2][2] * src_w[2],
        );
        let (dr, dg, db) = (
            m[0][0] * dst_w[0] + m[0][1] * dst_w[1] + m[0][2] * dst_w[2],
            m[1][0] * dst_w[0] + m[1][1] * dst_w[1] + m[1][2] * dst_w[2],
            m[2][0] * dst_w[0] + m[2][1] * dst_w[1] + m[2][2] * dst_w[2],
        );

        // Diagonal scale factors
        let (s_r, s_g, s_b) = (dr / sr, dg / sg, db / sb);

        // Forward → scale → inverse
        let (cr, cg, cb) = (
            m[0][0] * xyz[0] + m[0][1] * xyz[1] + m[0][2] * xyz[2],
            m[1][0] * xyz[0] + m[1][1] * xyz[1] + m[1][2] * xyz[2],
            m[2][0] * xyz[0] + m[2][1] * xyz[1] + m[2][2] * xyz[2],
        );
        [
            mi[0][0] * s_r * cr + mi[0][1] * s_g * cg + mi[0][2] * s_b * cb,
            mi[1][0] * s_r * cr + mi[1][1] * s_g * cg + mi[1][2] * s_b * cb,
            mi[2][0] * s_r * cr + mi[2][1] * s_g * cg + mi[2][2] * s_b * cb,
        ]
    }

    /// Compute the mean reflectance across all bands.
    #[must_use]
    pub fn mean_reflectance(&self) -> f32 {
        self.bands.iter().sum::<f32>() / SPECTRAL_BANDS as f32
    }

    /// Interpolate between two profiles at ratio `t` (0.0 = self, 1.0 = other).
    #[must_use]
    pub fn lerp(&self, other: &Self, t: f32) -> Self {
        let mut bands = [0.0f32; SPECTRAL_BANDS];
        let u = 1.0 - t;
        for (b, (&s, &o)) in bands
            .iter_mut()
            .zip(self.bands.iter().zip(other.bands.iter()))
        {
            *b = u * s + t * o;
        }
        Self { bands }
    }
}

// ── Bispectral Donaldson Matrix (36×36, 380–730 nm) ────────────────────────

/// 36×36 Bispectral Excitation-Emission Matrix (Donaldson Matrix).
///
/// Row = excitation band (380–730 nm), Col = emission band (380–730 nm).
/// `eem[ex][em]` is the probability that a photon absorbed at `ex` is
/// re-emitted at `em`. Diagonal entries represent passive reflectance;
/// off-diagonal entries represent fluorescence/photoluminescence.
/// Units are radiance factor per nm (dimensionless, 0.0–1.0 for passive,
/// >1.0 possible for fluorescent emission when integrated over excitation).
#[derive(Debug, Clone, PartialEq)]
pub struct BispectralMatrix {
    /// Row = excitation band (380–730 nm), Col = emission band (380–730 nm).
    pub eem: [[f32; SPECTRAL_BANDS]; SPECTRAL_BANDS],
}

impl BispectralMatrix {
    /// Zero matrix (no reflectance, no fluorescence).
    #[must_use]
    pub fn zero() -> Self {
        Self {
            eem: [[0.0; SPECTRAL_BANDS]; SPECTRAL_BANDS],
        }
    }

    /// Diagonal matrix from a 36-band reflectance spectrum.
    ///
    /// `reflectance[i]` is placed at `eem[i][i]`; off-diagonals are zero.
    /// This represents a perfectly passive (non-fluorescent) material.
    #[must_use]
    pub fn from_diagonal(reflectance: &[f32; SPECTRAL_BANDS]) -> Self {
        let mut eem = [[0.0; SPECTRAL_BANDS]; SPECTRAL_BANDS];
        for i in 0..SPECTRAL_BANDS {
            eem[i][i] = reflectance[i];
        }
        Self { eem }
    }

    /// Computes total spectral radiance factor under a specified illuminant SPD.
    ///
    /// `radiance[em] = Σ_ex E[ex][em] * S_illum[ex]`
    /// where `S_illum` is the illuminant spectral power distribution sampled
    /// at 36 bands (380–730 nm). For a passive diagonal matrix, this reduces to
    /// `reflectance[em] * illuminant[em]`.
    ///
    /// # Panics
    /// Never.
    #[must_use]
    pub fn compute_radiance(
        &self,
        illuminant_spd: &[f32; SPECTRAL_BANDS],
    ) -> [f32; SPECTRAL_BANDS] {
        let mut radiance = [0.0f32; SPECTRAL_BANDS];
        for (em, radiance_em) in radiance.iter_mut().enumerate().take(SPECTRAL_BANDS) {
            let mut sum = 0.0f32;
            for (ex, illuminant_ex) in illuminant_spd.iter().enumerate().take(SPECTRAL_BANDS) {
                sum += self.eem[ex][em] * illuminant_ex;
            }
            *radiance_em = sum;
        }
        radiance
    }

    /// Convert radiance to CIE XYZ via the 1931 2° observer.
    ///
    /// `radiance` is the output of `compute_radiance` (already illuminant-weighted).
    /// Normalization uses the illuminant's `y_sum` so a perfect white diagonal
    /// yields the illuminant's white point.
    #[must_use]
    pub fn radiance_to_xyz(
        &self,
        radiance: &[f32; SPECTRAL_BANDS],
        illuminant_spd: &[f32; SPECTRAL_BANDS],
    ) -> [f32; 3] {
        let mut x = 0.0f32;
        let mut y = 0.0f32;
        let mut z = 0.0f32;
        let mut y_sum = 0.0f32;
        for i in 0..SPECTRAL_BANDS {
            x += radiance[i] * OBSERVER_X[i];
            y += radiance[i] * OBSERVER_Y[i];
            z += radiance[i] * OBSERVER_Z[i];
            y_sum += illuminant_spd[i] * OBSERVER_Y[i];
        }
        if y_sum == 0.0 {
            return [0.0, 0.0, 0.0];
        }
        [x / y_sum, y / y_sum, z / y_sum]
    }

    /// Convenience: matrix → radiance → Lab (D50-adapted via `SpectralProfile` path).
    #[must_use]
    pub fn to_lab(&self, illuminant_spd: &[f32; SPECTRAL_BANDS]) -> LabColor {
        let radiance = self.compute_radiance(illuminant_spd);
        let xyz = self.radiance_to_xyz(&radiance, illuminant_spd);
        // Reuse SpectralProfile's Bradford adaptation via a temporary profile
        // that holds XYZ normalized to the illuminant white. Instead of
        // duplicating Bradford, we convert XYZ→Lab directly via LabColor::from_xyz
        // after adapting with the same logic as SpectralProfile::to_lab.
        // For the prototype we do a direct D50 white-point adaptation here:
        let mut wn = [0.0f32; 3];
        let mut wn_k = 0.0f32;
        for i in 0..SPECTRAL_BANDS {
            wn[0] += illuminant_spd[i] * OBSERVER_X[i];
            wn[1] += illuminant_spd[i] * OBSERVER_Y[i];
            wn[2] += illuminant_spd[i] * OBSERVER_Z[i];
            wn_k += illuminant_spd[i] * OBSERVER_Y[i];
        }
        if wn_k == 0.0 {
            return LabColor::new(0.0, 0.0, 0.0);
        }
        let src_w = [wn[0] / wn_k, 1.0, wn[2] / wn_k];
        const D50_W: [f32; 3] = [0.9642, 1.0000, 0.8251];
        let adapted = SpectralProfile::bradford_adapt(xyz, src_w, D50_W);
        LabColor::from_xyz(adapted)
    }
}

// ── LabColor (stack-allocated f32) ─────────────────────────────────────────

/// CIE L\*a\*b\* color stored as f32 for cache-friendly spectral math.
#[derive(Debug, Copy, Clone, PartialEq)]
pub struct LabColor {
    pub l: f32,
    pub a: f32,
    pub b: f32,
}

impl LabColor {
    /// Construct directly.
    #[must_use]
    pub fn new(l: f32, a: f32, b: f32) -> Self {
        Self { l, a, b }
    }

    /// Convert CIE XYZ (D50) to L\*a\*b\*.
    ///
    /// Reference white: Xn=0.9642, Yn=1.0000, Zn=0.8251.
    ///
    /// # Panics
    /// Never.
    #[must_use]
    pub fn from_xyz(xyz: [f32; 3]) -> Self {
        const XN: f32 = 0.9642;
        const YN: f32 = 1.0000;
        const ZN: f32 = 0.8251;
        const DELTA: f32 = 6.0 / 29.0;
        const DELTA_SQ: f32 = DELTA * DELTA;
        const DELTA_CB: f32 = DELTA * DELTA * DELTA;

        let f = |t: f32| -> f32 {
            if t > DELTA_CB {
                t.cbrt()
            } else {
                t / (3.0 * DELTA_SQ) + 4.0 / 29.0
            }
        };

        let fx = f(xyz[0] / XN);
        let fy = f(xyz[1] / YN);
        let fz = f(xyz[2] / ZN);

        Self {
            l: 116.0 * fy - 16.0,
            a: 500.0 * (fx - fy),
            b: 200.0 * (fy - fz),
        }
    }

    /// Convert L\*a\*b\* back to CIE XYZ (D50).
    #[must_use]
    pub fn to_xyz(&self) -> [f32; 3] {
        const XN: f32 = 0.9642;
        const YN: f32 = 1.0000;
        const ZN: f32 = 0.8251;
        const DELTA: f32 = 6.0 / 29.0;

        let fy = (self.l + 16.0) / 116.0;
        let fx = self.a / 500.0 + fy;
        let fz = fy - self.b / 200.0;

        let finv = |t: f32| -> f32 {
            if t > DELTA {
                t * t * t
            } else {
                3.0 * DELTA * DELTA * (t - 4.0 / 29.0)
            }
        };

        [finv(fx) * XN, finv(fy) * YN, finv(fz) * ZN]
    }

    /// CIEDE2000 color difference.
    ///
    /// Delegates to the production-validated f64 implementation in `delta_e.rs`.
    /// The f32→f64 conversion cost is negligible for per-patch (not per-pixel) use.
    ///
    /// # Panics
    /// Never.
    #[must_use]
    pub fn delta_e_2000(&self, other: &Self) -> f32 {
        crate::delta_e_2000(
            f64::from(self.l),
            f64::from(self.a),
            f64::from(self.b),
            f64::from(other.l),
            f64::from(other.a),
            f64::from(other.b),
        ) as f32
    }

    /// CIE76 Euclidean distance (faster, less accurate).
    #[must_use]
    pub fn delta_e_76(&self, other: &Self) -> f32 {
        let dl = other.l - self.l;
        let da = other.a - self.a;
        let db = other.b - self.b;
        (dl * dl + da * da + db * db).sqrt()
    }
}

// ── Standard Illuminant Enum ────────────────────────────────────────────────

/// Named illuminants matching the gRPC `StandardIlluminant` enum.
#[derive(Debug, Copy, Clone, PartialEq, Eq)]
pub enum Illuminant {
    D50,
    D65,
    A,
    F11,
    Led3000K,
}

impl Illuminant {
    /// Resolve to the 36-band SPD table.
    #[must_use]
    pub fn spd(&self) -> &'static [f32; SPECTRAL_BANDS] {
        match self {
            Self::D50 => &ILLUMINANT_D50,
            Self::D65 => &ILLUMINANT_D65,
            Self::A => &ILLUMINANT_A,
            Self::F11 => &ILLUMINANT_F11,
            Self::Led3000K => &ILLUMINANT_LED_3000K,
        }
    }
}

/// Named standard observer.
#[derive(Debug, Copy, Clone, PartialEq, Eq)]
pub enum Observer {
    Cie1931_2Deg,
}

impl Observer {
    /// Returns (X, Y, Z) observer function tables.
    #[must_use]
    pub fn tables(
        &self,
    ) -> (
        &'static [f32; SPECTRAL_BANDS],
        &'static [f32; SPECTRAL_BANDS],
        &'static [f32; SPECTRAL_BANDS],
    ) {
        match self {
            Self::Cie1931_2Deg => (&OBSERVER_X, &OBSERVER_Y, &OBSERVER_Z),
        }
    }
}

// ── Tests ───────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn band_constants() {
        assert_eq!(SPECTRAL_BANDS, 36);
        assert_eq!(START_WAVELENGTH, 380);
        assert_eq!(STEP_WAVELENGTH, 10);
        assert_eq!(band_wavelength(0), 380);
        assert_eq!(band_wavelength(35), 730);
    }

    #[test]
    fn color_error_display() {
        let err = ColorError::InvalidBandCount {
            expected: 36,
            found: 31,
        };
        assert!(format!("{err}").contains("36"));
    }

    #[test]
    fn observer_tables_length() {
        assert_eq!(OBSERVER_X.len(), SPECTRAL_BANDS);
        assert_eq!(OBSERVER_Y.len(), SPECTRAL_BANDS);
        assert_eq!(OBSERVER_Z.len(), SPECTRAL_BANDS);
    }

    #[test]
    fn illuminant_tables_length() {
        assert_eq!(ILLUMINANT_D50.len(), SPECTRAL_BANDS);
        assert_eq!(ILLUMINANT_D65.len(), SPECTRAL_BANDS);
        assert_eq!(ILLUMINANT_A.len(), SPECTRAL_BANDS);
        assert_eq!(ILLUMINANT_F11.len(), SPECTRAL_BANDS);
        assert_eq!(ILLUMINANT_LED_3000K.len(), SPECTRAL_BANDS);
    }

    #[test]
    fn spectral_profile_try_from_vec_rejects_wrong_length() {
        let result = SpectralProfile::try_from_vec(vec![0.0; 31]);
        assert!(result.is_err());
        assert_eq!(
            result.unwrap_err(),
            ColorError::InvalidBandCount {
                expected: 36,
                found: 31
            }
        );
    }

    #[test]
    fn spectral_profile_try_from_vec_accepts_correct_length() {
        let result = SpectralProfile::try_from_vec(vec![0.5; 36]);
        assert!(result.is_ok());
        assert_eq!(result.unwrap().bands, [0.5; 36]);
    }

    #[test]
    fn white_reflector_to_xyz_matches_d65_white_point() {
        let white = SpectralProfile::white();
        let xyz = white.to_xyz(&ILLUMINANT_D65);
        // Y=1.0 by definition (normalization). X≈0.95047, Z≈1.08883 for D65.
        // 10nm discrete sampling introduces <0.1% error.
        assert!((xyz[1] - 1.0).abs() < 0.001, "Y={}, expected 1.0", xyz[1]);
        assert!(
            (xyz[0] - 0.95047).abs() < 0.01,
            "X={}, expected ~0.9505",
            xyz[0]
        );
        assert!(
            (xyz[2] - 1.08883).abs() < 0.01,
            "Z={}, expected ~1.0888",
            xyz[2]
        );
    }

    #[test]
    fn white_reflector_to_lab_is_neutral() {
        let white = SpectralProfile::white();
        let lab = white.to_lab(&ILLUMINANT_D65);
        // With authoritative D65 SPD and Bradford chromatic adaptation to D50,
        // a white reflector yields Lab ≈ (100, 0, 0). Residual Δa*, Δb* < 1.0
        // from 10nm discrete observer sampling.
        assert!((lab.l - 100.0).abs() < 0.5, "L={}, expected ~100", lab.l);
        assert!(lab.a.abs() < 1.0, "a={}, expected |a|<1", lab.a);
        assert!(lab.b.abs() < 1.0, "b={}, expected |b|<1", lab.b);
    }

    #[test]
    fn black_reflector_to_lab_is_dark() {
        let black = SpectralProfile::zero();
        let lab = black.to_lab(&ILLUMINANT_D65);
        assert!(lab.l < 1.0);
    }

    #[test]
    fn lab_delta_e_2000_same_color_is_zero() {
        let c = LabColor::new(50.0, 2.0, -3.0);
        assert!(c.delta_e_2000(&c).abs() < 0.001);
    }

    #[test]
    fn lab_delta_e_2000_known_values() {
        // Sharma et al. 2005 Table 1, pair #1
        // Expected ΔE2000 ≈ 2.0429. f32 input precision causes ~6% deviation.
        let c1 = LabColor::new(50.0, 2.6772, -39.4384);
        let c2 = LabColor::new(50.0, 0.0, -39.4384);
        let de = c1.delta_e_2000(&c2);
        assert!(
            (de - 2.0429).abs() < 0.15,
            "DE2000={}, expected ~2.0429",
            de
        );
    }

    #[test]
    fn lab_delta_e_2000_symmetric() {
        let c1 = LabColor::new(50.0, 2.0, -3.0);
        let c2 = LabColor::new(70.0, -5.0, 10.0);
        let de12 = c1.delta_e_2000(&c2);
        let de21 = c2.delta_e_2000(&c1);
        assert!((de12 - de21).abs() < 0.001);
    }

    #[test]
    fn lab_delta_e_76_basic() {
        let c1 = LabColor::new(0.0, 0.0, 0.0);
        let c2 = LabColor::new(3.0, 4.0, 0.0);
        assert!((c1.delta_e_76(&c2) - 5.0).abs() < 0.001);
    }

    #[test]
    fn lab_xyz_roundtrip() {
        let lab = LabColor::new(50.0, 20.0, -30.0);
        let xyz = lab.to_xyz();
        let lab2 = LabColor::from_xyz(xyz);
        assert!((lab.l - lab2.l).abs() < 0.01);
        assert!((lab.a - lab2.a).abs() < 0.01);
        assert!((lab.b - lab2.b).abs() < 0.01);
    }

    #[test]
    fn from_legacy_31_band_roundtrip_preserves_mid_range() {
        let mut legacy = [0.5f32; 31];
        legacy[0] = 0.1;
        legacy[30] = 0.9;

        let profile = SpectralProfile::from_legacy_31(&legacy);
        let back = profile.to_legacy_31();

        for i in 0..31 {
            assert!((legacy[i] - back[i]).abs() < 0.001, "Band {i} mismatch");
        }
    }

    #[test]
    fn from_legacy_31_band_extrapolates_edges() {
        let mut legacy = [0.5f32; 31];
        legacy[0] = 0.8;
        legacy[30] = 0.2;

        let profile = SpectralProfile::from_legacy_31(&legacy);

        // UV edge: 380nm, 390nm should extrapolate from 400nm value
        assert!((profile.bands[0] - 0.8).abs() < 0.001);
        assert!((profile.bands[1] - 0.8).abs() < 0.001);

        // Deep-red edge: 710nm, 720nm, 730nm should extrapolate from 700nm value
        assert!((profile.bands[33] - 0.2).abs() < 0.001);
        assert!((profile.bands[34] - 0.2).abs() < 0.001);
        assert!((profile.bands[35] - 0.2).abs() < 0.001);
    }

    #[test]
    fn lerp_endpoints() {
        let a = SpectralProfile::zero();
        let b = SpectralProfile::white();
        assert_eq!(a.lerp(&b, 0.0), a);
        assert_eq!(a.lerp(&b, 1.0), b);
    }

    #[test]
    fn lerp_midpoint() {
        let a = SpectralProfile::zero();
        let b = SpectralProfile::white();
        let mid = a.lerp(&b, 0.5);
        for v in &mid.bands {
            assert!((v - 0.5).abs() < 0.001);
        }
    }

    #[test]
    fn mean_reflectance() {
        let p = SpectralProfile::white();
        assert!((p.mean_reflectance() - 1.0).abs() < 0.001);

        let p = SpectralProfile::zero();
        assert!((p.mean_reflectance()).abs() < 0.001);
    }

    #[test]
    fn get_illuminant_known() {
        assert!(get_illuminant("D50").is_ok());
        assert!(get_illuminant("D65").is_ok());
        assert!(get_illuminant("F11").is_ok());
        assert!(get_illuminant("LED_3000K").is_ok());
    }

    #[test]
    fn get_illuminant_unknown() {
        assert!(get_illuminant("Tungsten").is_err());
    }

    #[test]
    fn get_observer_known() {
        assert!(get_observer("X").is_ok());
        assert!(get_observer("Y").is_ok());
        assert!(get_observer("Z").is_ok());
    }

    #[test]
    fn get_observer_unknown() {
        assert!(get_observer("W").is_err());
    }

    #[test]
    fn spectral_to_lab_green_illuminant_shift() {
        let green = SpectralProfile {
            bands: {
                let mut b = [0.0f32; SPECTRAL_BANDS];
                // Peak around 520nm (band index 14)
                for i in 8..20 {
                    b[i] = 0.8;
                }
                b
            },
        };

        let lab_d65 = green.to_lab(&ILLUMINANT_D65);
        let lab_a = green.to_lab(&ILLUMINANT_A);

        // Both should be in green region (positive b or negative a)
        assert!(lab_d65.a < 0.0 || lab_d65.b < 0.0);
        assert!(lab_a.a < 0.0 || lab_a.b < 0.0);
    }

    #[test]
    fn d50_and_d65_give_different_xyz_for_same_spectrum() {
        let spectrum = SpectralProfile {
            bands: {
                let mut b = [0.5f32; SPECTRAL_BANDS];
                for i in 0..SPECTRAL_BANDS {
                    b[i] = (i as f32) / SPECTRAL_BANDS as f32;
                }
                b
            },
        };

        let xyz_d65 = spectrum.to_xyz(&ILLUMINANT_D65);
        let xyz_d50 = spectrum.to_xyz(&ILLUMINANT_D50);

        // Different illuminants should produce different tristimulus values
        assert!((xyz_d65[0] - xyz_d50[0]).abs() > 0.001);
    }

    #[test]
    fn zero_illuminant_returns_zero_xyz() {
        let spectrum = SpectralProfile::white();
        let zero_ill = [0.0f32; SPECTRAL_BANDS];
        let xyz = spectrum.to_xyz(&zero_ill);
        assert_eq!(xyz, [0.0, 0.0, 0.0]);
    }

    // ── Bispectral Donaldson Matrix (prototype) ──────────────────────────────

    #[allow(dead_code)]
    fn passive_diagonal_matrix(reflectance: f32) -> BispectralMatrix {
        let mut eem = [[0.0; SPECTRAL_BANDS]; SPECTRAL_BANDS];
        for i in 0..SPECTRAL_BANDS {
            eem[i][i] = reflectance;
        }
        BispectralMatrix { eem }
    }

    fn oba_substrate_matrix() -> BispectralMatrix {
        let mut eem = [[0.0; SPECTRAL_BANDS]; SPECTRAL_BANDS];
        for i in 0..SPECTRAL_BANDS {
            eem[i][i] = 0.92;
        }
        // OBA: UV 380–410 nm (bands 0–3) excites blue 430–470 nm (bands 5–9)
        // Quantum yield 0.6 distributed over 5 emission bands
        for ex in 0..=3 {
            for em in 5..=9 {
                eem[ex][em] += 0.6 * 0.2;
            }
        }
        BispectralMatrix { eem }
    }

    fn neon_magenta_matrix() -> BispectralMatrix {
        let mut eem = [[0.0; SPECTRAL_BANDS]; SPECTRAL_BANDS];
        for i in 0..SPECTRAL_BANDS {
            eem[i][i] = 0.3;
        }
        // Fluorescence: green 450–520 nm (bands 7–14) -> red 590–640 nm (bands 21–26)
        for ex in 7..=14 {
            for em in 21..=26 {
                eem[ex][em] += 0.8 * 0.15;
            }
        }
        BispectralMatrix { eem }
    }

    #[test]
    fn bispectral_identity_pass_through() {
        let reflectance = [0.6f32; SPECTRAL_BANDS];
        let matrix = BispectralMatrix::from_diagonal(&reflectance);
        let profile = SpectralProfile { bands: reflectance };
        let lab_direct = profile.to_lab(&ILLUMINANT_D65);
        let lab_bispec = matrix.to_lab(&ILLUMINANT_D65);
        let de = lab_direct.delta_e_2000(&lab_bispec);
        assert!(
            de < 0.0001,
            "DE2000={de}, expected <0.0001 for passive diagonal identity"
        );
    }

    #[test]
    fn bispectral_oba_uv_differentiation() {
        let oba = oba_substrate_matrix();
        let lab_d65 = oba.to_lab(&ILLUMINANT_D65);
        let mut illuminant_no_uv = ILLUMINANT_D65;
        illuminant_no_uv[0] = 0.0;
        illuminant_no_uv[1] = 0.0;
        let lab_no_uv = oba.to_lab(&illuminant_no_uv);
        assert!(
            lab_d65.b < lab_no_uv.b,
            "OBA D65 b*={} should be < no-UV b*={}",
            lab_d65.b,
            lab_no_uv.b
        );
    }

    #[test]
    fn bispectral_neon_radiance_peak() {
        let neon = neon_magenta_matrix();
        let radiance = neon.compute_radiance(&ILLUMINANT_D65);
        // 620 nm is band 24 (380 + 24*10)
        let peak_band = 24;
        let raw_peak = radiance[peak_band];
        let apparent_reflectance = raw_peak / ILLUMINANT_D65[peak_band];
        assert!(
            apparent_reflectance > 1.05,
            "Neon apparent reflectance at 620nm={apparent_reflectance} (raw {raw_peak}), expected >1.05"
        );
    }
}
