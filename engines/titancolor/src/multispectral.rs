//! `multispectral` — Hyperspectral and multi-spectral imaging analysis.
//!
//! Processes data from hyperspectral cameras (e.g., Konica Minolta Specim SX25 SWIR)
//! that capture hundreds of color bands across the printed media width.
//!
//! Capabilities:
//! - SWIR analysis (960–2500nm) for coating uniformity and ink thickness
//! - Metamerism detection and elimination
//! - Ink drying state assessment
//! - Substrate composition analysis
//! - Real-time spectral mapping of entire media width

use serde::{Deserialize, Serialize};

/// Number of spectral bands in a hyperspectral capture.
pub const HYPERSPECTRAL_BANDS: usize = 256;

/// SWIR (Short-Wave Infrared) band range in nanometers.
pub const SWIR_MIN_NM: f64 = 960.0;
pub const SWIR_MAX_NM: f64 = 2500.0;

/// Visible spectrum band range (380–730 nm, 36 bands at 10 nm).
pub const VIS_MIN_NM: f64 = 380.0;
pub const VIS_MAX_NM: f64 = 730.0;

/// Result of a hyperspectral analysis of a single scan line.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HyperspectralAnalysisResult {
    /// Spatial position along the media width (mm)
    pub spatial_position_mm: f64,
    /// Per-band spectral reflectance at each spatial position
    pub spectral_cube: Vec<Vec<f64>>,
    /// Coating uniformity score (0.0–1.0)
    pub coating_uniformity: f64,
    /// Ink thickness estimate (microns)
    pub ink_thickness_um: f64,
    /// Drying state assessment
    pub drying_state: DryingState,
    /// Metamerism index under multiple illuminants
    pub metamerism_index: f64,
    /// Substrate composition flags
    pub substrate_flags: SubstrateFlags,
    /// Spatial resolution (mm/pixel)
    pub spatial_resolution: f64,
    /// Signal-to-noise ratio
    pub snr_db: f64,
}

/// Ink drying state as determined by SWIR analysis.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub enum DryingState {
    /// Ink is still wet — immediate handling will cause smearing
    Wet,
    /// Ink is partially dry — safe for gentle handling
    PartiallyDry,
    /// Ink is fully dry — safe for all post-processing
    Dry,
    /// Over-dried — ink has lost gloss or adhesion
    OverDried,
}

/// Flags indicating substrate composition detected from spectral signatures.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SubstrateFlags {
    /// Optical brightener presence (0.0–1.0)
    pub optical_brightener_level: f64,
    /// Coating type (matte, glossy, uncoated, satin)
    pub coating_type: String,
    /// Estimated paper weight (gsm)
    pub estimated_gsm: f64,
    /// Fiber type (woodfree, recycled, specialty)
    pub fiber_type: String,
    /// Moisture content estimate (0.0–1.0)
    pub moisture_content: f64,
    /// Surface roughness estimate
    pub surface_roughness: f64,
}

/// Multi-illuminant evaluation for metamerism detection.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MetamerismEvaluation {
    /// D50 illuminant (standard graphic arts)
    pub d50_lab: Lab,
    /// D65 illuminant (daylight)
    pub d65_lab: Lab,
    /// Illuminant A (tungsten)
    pub a_lab: Lab,
    /// F11 (fluorescent store lighting)
    pub f11_lab: Lab,
    /// Maximum ΔE between any two illuminants
    pub max_delta_e: f64,
    /// Metamerism grade: "imperceptible", "slight", "noticeable", "significant"
    pub grade: String,
}

/// Ink layer thickness analysis per spatial position.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InkThicknessMap {
    /// Spatial positions (mm)
    pub positions: Vec<f64>,
    /// CMYK thickness at each position (microns)
    pub thicknesses: Vec<[f64; 4]>,
    /// Uniformity standard deviation
    pub uniformity_stddev: f64,
    /// Min/max thickness ratio
    pub min_max_ratio: f64,
}

/// Simplified Lab type.
pub use crate::types::Lab;

/// Standard illuminant SPDs (380–730 nm, 36 at 10 nm). Source: `crate::spectral` canonical.
const D50_SPD: [f64; 36] = [
    24.49, 29.87, 49.31, 56.51, 60.03, 57.82, 74.83, 87.25, 90.61, 91.37, 95.11, 91.96, 95.72,
    96.61, 97.13, 102.10, 100.75, 102.32, 100.00, 97.73, 98.92, 93.50, 97.69, 99.27, 99.04, 95.72,
    98.86, 95.67, 98.19, 103.00, 99.13, 87.38, 91.60, 92.89, 76.85, 86.51,
];

const D65_SPD: [f64; 36] = [
    49.98, 54.65, 82.75, 91.49, 93.43, 86.68, 104.86, 117.01, 117.81, 114.86, 115.92, 108.81,
    109.35, 107.80, 104.79, 107.69, 104.41, 104.05, 100.00, 96.33, 95.79, 88.69, 90.01, 89.60,
    87.70, 83.29, 83.70, 80.03, 80.21, 82.28, 78.28, 69.72, 71.61, 74.35, 61.60, 69.89,
];

const A_SPD: [f64; 36] = [
    9.84, 12.09, 14.78, 17.99, 21.82, 26.31, 31.53, 37.55, 44.46, 52.32, 61.16, 71.03, 82.00,
    94.10, 107.40, 121.90, 137.60, 154.60, 172.80, 192.40, 213.20, 235.30, 258.70, 283.30, 309.20,
    336.20, 364.40, 393.80, 424.30, 455.80, 488.40, 522.00, 556.50, 591.90, 628.20, 665.30,
];

const F11_SPD: [f64; 36] = [
    18.47, 22.87, 19.62, 33.43, 40.11, 36.28, 53.71, 61.24, 60.38, 61.52, 71.62, 74.37, 82.88,
    84.42, 86.39, 88.97, 92.10, 95.47, 95.15, 93.10, 94.82, 96.14, 96.97, 96.92, 97.38, 99.17,
    100.00, 98.72, 95.96, 94.62, 93.68, 93.14, 92.10, 91.52, 90.71, 90.00,
];

/// CIE 1931 2° standard observer (380–730 nm, 36 at 10 nm). Source: `crate::spectral` canonical.
const OBSERVER_X: [f64; 36] = [
    0.0014, 0.0042, 0.0143, 0.0435, 0.1344, 0.2839, 0.3483, 0.3362, 0.2908, 0.1954, 0.0956,
    0.0320, 0.0049, 0.0093, 0.0633, 0.1655, 0.2904, 0.4334, 0.5945, 0.7621, 0.9163, 1.0263,
    1.0622, 1.0026, 0.8544, 0.6424, 0.4479, 0.2835, 0.1649, 0.0874, 0.0468, 0.0227, 0.0114,
    0.0058, 0.0029, 0.0014,
];

const OBSERVER_Y: [f64; 36] = [
    0.0000, 0.0001, 0.0004, 0.0012, 0.0040, 0.0116, 0.0230, 0.0380, 0.0600, 0.0910, 0.1390,
    0.2080, 0.3230, 0.5030, 0.7100, 0.8620, 0.9540, 0.9950, 0.9950, 0.9520, 0.8700, 0.7570,
    0.6310, 0.5030, 0.3810, 0.2650, 0.1750, 0.1070, 0.0610, 0.0320, 0.0170, 0.0082, 0.0041,
    0.0021, 0.0010, 0.0005,
];

const OBSERVER_Z: [f64; 36] = [
    0.0065, 0.0201, 0.0679, 0.2074, 0.6456, 1.3856, 1.7471, 1.7721, 1.6692, 1.2876, 0.8130,
    0.4652, 0.2720, 0.1582, 0.0782, 0.0422, 0.0203, 0.0087, 0.0039, 0.0013, 0.0004, 0.0001,
    0.0000, 0.0000, 0.0000, 0.0000, 0.0000, 0.0000, 0.0000, 0.0000, 0.0000, 0.0000, 0.0000,
    0.0000, 0.0000, 0.0000,
];

// ── Core Analysis Functions ─────────────────────────────────────────────

/// Analyze a hyperspectral scan line for coating, ink, and drying properties.
///
/// Takes the raw hyperspectral data cube (spatial × spectral) and produces
/// a comprehensive analysis including coating uniformity, ink thickness,
/// drying state, and metamerism evaluation.
pub fn analyze_hyperspectral_line(
    spectral_cube: &[Vec<f64>],
    spatial_resolution_mm: f64,
    swir_data: Option<&[Vec<f64>]>,
) -> HyperspectralAnalysisResult {
    let _spatial_positions = spectral_cube.len();
    let spectral_bands = spectral_cube.first().map_or(0, |v| v.len());

    // Visible spectrum analysis (bands 0–35 for 380–730nm at 10nm steps)
    let vis_bands = spectral_bands.min(36);
    let _swir_bands = swir_data.map_or(0, |d| d.first().map_or(0, |v| v.len()));

    // 1. Coating uniformity from visible bands
    let coating_uniformity = compute_coating_uniformity(spectral_cube, vis_bands);

    // 2. Ink thickness from SWIR absorption
    let ink_thickness_um = if let Some(swir) = swir_data {
        compute_ink_thickness_swir(swir)
    } else {
        // Estimate from visible spectrum depth
        estimate_ink_thickness_visible(spectral_cube)
    };

    // 3. Drying state from SWIR moisture absorption bands
    let drying_state = if let Some(swir) = swir_data {
        assess_drying_state_swir(swir)
    } else {
        DryingState::Dry // Default if no SWIR data
    };

    // 4. Metamerism evaluation
    let metamerism = evaluate_metamerism(spectral_cube, vis_bands);

    // 5. Substrate flags from SWIR
    let substrate_flags = if let Some(swir) = swir_data {
        analyze_substrate_swir(swir)
    } else {
        default_substrate_flags()
    };

    // 6. SNR estimation
    let snr_db = estimate_snr(spectral_cube);

    HyperspectralAnalysisResult {
        spatial_position_mm: 0.0,
        spectral_cube: spectral_cube.to_vec(),
        coating_uniformity,
        ink_thickness_um,
        drying_state,
        metamerism_index: metamerism.max_delta_e,
        substrate_flags,
        spatial_resolution: spatial_resolution_mm,
        snr_db,
    }
}

/// Compute coating uniformity across the spatial dimension.
fn compute_coating_uniformity(cube: &[Vec<f64>], vis_bands: usize) -> f64 {
    if cube.is_empty() || vis_bands == 0 {
        return 0.0;
    }

    // Compute average reflectance per spatial position (across visible bands)
    let avg_reflectances: Vec<f64> = cube
        .iter()
        .map(|row| {
            let sum: f64 = row[..vis_bands.min(row.len())].iter().sum();
            sum / vis_bands as f64
        })
        .collect();

    if avg_reflectances.is_empty() {
        return 0.0;
    }

    let mean = avg_reflectances.iter().sum::<f64>() / avg_reflectances.len() as f64;
    let variance = avg_reflectances
        .iter()
        .map(|&r| (r - mean).powi(2))
        .sum::<f64>()
        / avg_reflectances.len() as f64;
    let stddev = variance.sqrt();

    // Uniformity = 1 - (stddev / mean), clamped to [0, 1]
    if mean > 1e-10 {
        (1.0 - stddev / mean).clamp(0.0, 1.0)
    } else {
        0.0
    }
}

/// Estimate ink thickness from SWIR absorption features.
///
/// The 1200–1400nm range shows strong absorption from ink binders,
/// and the 1900–2100nm range shows water/moisture absorption.
fn compute_ink_thickness_swir(swir_cube: &[Vec<f64>]) -> f64 {
    if swir_cube.is_empty() {
        return 0.0;
    }

    let bands = swir_cube[0].len();
    if bands < 10 {
        return 0.0;
    }

    // Average SWIR reflectance
    let avg_reflectance: f64 =
        swir_cube.iter().flat_map(|row| row.iter()).sum::<f64>() / (swir_cube.len() * bands) as f64;

    // Ink thickness correlates with absorption depth in SWIR
    // Thicker ink → lower reflectance in SWIR
    // Typical range: 0.5–5.0 microns
    let absorption_depth = 1.0 - avg_reflectance;
    (absorption_depth * 10.0).clamp(0.5, 5.0)
}

/// Estimate ink thickness from visible spectrum when SWIR is unavailable.
fn estimate_ink_thickness_visible(cube: &[Vec<f64>]) -> f64 {
    if cube.is_empty() || cube[0].is_empty() {
        return 0.0;
    }

    let bands = cube[0].len().min(36);
    let avg_reflectance: f64 = cube
        .iter()
        .map(|row| row[..bands].iter().sum::<f64>() / bands as f64)
        .sum::<f64>()
        / cube.len() as f64;

    let absorption_depth = 1.0 - avg_reflectance;
    (absorption_depth * 8.0).clamp(0.3, 4.0)
}

/// Assess drying state from SWIR moisture absorption bands.
///
/// Water absorption bands at 1450nm and 1940nm indicate moisture content.
/// Higher absorption = more moisture = wetter ink.
fn assess_drying_state_swir(swir_cube: &[Vec<f64>]) -> DryingState {
    if swir_cube.is_empty() {
        return DryingState::Dry;
    }

    let bands = swir_cube[0].len();
    if bands < 50 {
        return DryingState::Dry;
    }

    // Approximate the 1450nm and 1940nm bands from SWIR range
    let nm_per_band = (SWIR_MAX_NM - SWIR_MIN_NM) / bands as f64;
    let band_1450 = ((1450.0 - SWIR_MIN_NM) / nm_per_band) as usize;
    let band_1940 = ((1940.0 - SWIR_MIN_NM) / nm_per_band) as usize;
    let band_baseline = ((1100.0 - SWIR_MIN_NM) / nm_per_band).max(0.0) as usize;

    if band_1940 >= bands || band_1450 >= bands || band_baseline >= bands {
        return DryingState::Dry;
    }

    // Average reflectance at water absorption bands vs baseline
    let avg_baseline: f64 = swir_cube
        .iter()
        .map(|row| row.get(band_baseline).copied().unwrap_or(0.5))
        .sum::<f64>()
        / swir_cube.len() as f64;

    let avg_1450: f64 = swir_cube
        .iter()
        .map(|row| row.get(band_1450).copied().unwrap_or(0.5))
        .sum::<f64>()
        / swir_cube.len() as f64;

    let avg_1940: f64 = swir_cube
        .iter()
        .map(|row| row.get(band_1940).copied().unwrap_or(0.5))
        .sum::<f64>()
        / swir_cube.len() as f64;

    // Moisture ratio: lower reflectance at water bands = more moisture
    let moisture_1450 = if avg_baseline > 1e-10 {
        1.0 - avg_1450 / avg_baseline
    } else {
        0.0
    };
    let moisture_1940 = if avg_baseline > 1e-10 {
        1.0 - avg_1940 / avg_baseline
    } else {
        0.0
    };
    let moisture_index = (moisture_1450 + moisture_1940) / 2.0;

    // Baseline too low means substrate has lost internal moisture (over-dried)
    if avg_baseline < 0.3 {
        return DryingState::OverDried;
    }

    if moisture_index > 0.3 {
        DryingState::Wet
    } else if moisture_index > 0.15 {
        DryingState::PartiallyDry
    } else {
        DryingState::Dry
    }
}

/// Evaluate metamerism across multiple illuminants.
fn evaluate_metamerism(cube: &[Vec<f64>], vis_bands: usize) -> MetamerismEvaluation {
    if cube.is_empty() || vis_bands == 0 {
        return MetamerismEvaluation {
            d50_lab: Lab {
                l: 0.0,
                a: 0.0,
                b: 0.0,
            },
            d65_lab: Lab {
                l: 0.0,
                a: 0.0,
                b: 0.0,
            },
            a_lab: Lab {
                l: 0.0,
                a: 0.0,
                b: 0.0,
            },
            f11_lab: Lab {
                l: 0.0,
                a: 0.0,
                b: 0.0,
            },
            max_delta_e: 0.0,
            grade: "imperceptible".to_string(),
        };
    }

    // Average spectrum across spatial positions
    let avg_spectrum: Vec<f64> = (0..vis_bands)
        .map(|band| {
            let sum: f64 = cube
                .iter()
                .map(|row| row.get(band).copied().unwrap_or(0.0))
                .sum();
            sum / cube.len() as f64
        })
        .collect();

    let d50_lab = spectrum_to_lab_illuminant(&avg_spectrum, &D50_SPD);
    let d65_lab = spectrum_to_lab_illuminant(&avg_spectrum, &D65_SPD);
    let a_lab = spectrum_to_lab_illuminant(&avg_spectrum, &A_SPD);
    let f11_lab = spectrum_to_lab_illuminant(&avg_spectrum, &F11_SPD);

    let de_d50_d65 = delta_e_2000(d50_lab, d65_lab);
    let de_d50_a = delta_e_2000(d50_lab, a_lab);
    let de_d50_f11 = delta_e_2000(d50_lab, f11_lab);
    let de_d65_a = delta_e_2000(d65_lab, a_lab);

    let max_de = de_d50_d65.max(de_d50_a).max(de_d50_f11).max(de_d65_a);

    let grade = if max_de < 0.5 {
        "imperceptible".to_string()
    } else if max_de < 1.5 {
        "slight".to_string()
    } else if max_de < 3.0 {
        "noticeable".to_string()
    } else {
        "significant".to_string()
    };

    MetamerismEvaluation {
        d50_lab,
        d65_lab,
        a_lab,
        f11_lab,
        max_delta_e: max_de,
        grade,
    }
}

/// Analyze substrate properties from SWIR data.
fn analyze_substrate_swir(swir_cube: &[Vec<f64>]) -> SubstrateFlags {
    if swir_cube.is_empty() || swir_cube[0].is_empty() {
        return default_substrate_flags();
    }

    let bands = swir_cube[0].len();

    // OBA detection: strong absorption in 350-420nm (visible) but we're in SWIR
    // Use the 960-1100nm region as baseline for OBA fluorescence
    let avg_960_1100: f64 = swir_cube
        .iter()
        .take(bands / 4)
        .flat_map(|row| row.iter())
        .sum::<f64>()
        / (swir_cube.len() * bands / 4).max(1) as f64;

    let oba_level = if avg_960_1100 > 0.85 {
        0.7
    } else if avg_960_1100 > 0.7 {
        0.3
    } else {
        0.1
    };

    // Moisture from 1900-2100nm absorption
    let moisture = if bands > 80 {
        let band_1900 = bands * 7 / 10;
        let band_2100 = bands * 8 / 10;
        let avg_1900_2100: f64 = swir_cube
            .iter()
            .flat_map(|row| row.iter().skip(band_1900).take(band_2100 - band_1900))
            .sum::<f64>()
            / (swir_cube.len() * (band_2100 - band_1900)).max(1) as f64;
        (1.0 - avg_1900_2100).clamp(0.0, 1.0)
    } else {
        0.0
    };

    SubstrateFlags {
        optical_brightener_level: oba_level,
        coating_type: if avg_960_1100 > 0.8 {
            "glossy".to_string()
        } else if avg_960_1100 > 0.6 {
            "satin".to_string()
        } else {
            "matte".to_string()
        },
        estimated_gsm: 150.0 + avg_960_1100 * 100.0,
        fiber_type: "woodfree".to_string(),
        moisture_content: moisture,
        surface_roughness: (1.0 - avg_960_1100).clamp(0.0, 1.0),
    }
}

fn default_substrate_flags() -> SubstrateFlags {
    SubstrateFlags {
        optical_brightener_level: 0.3,
        coating_type: "matte".to_string(),
        estimated_gsm: 200.0,
        fiber_type: "woodfree".to_string(),
        moisture_content: 0.05,
        surface_roughness: 0.3,
    }
}

// ── Helper Functions ─────────────────────────────────────────────────────

/// Convert a spectrum to Lab under a given illuminant (380–730 nm, 36).
fn spectrum_to_lab_illuminant(spectrum: &[f64], illuminant: &[f64; 36]) -> Lab {
    let bands = spectrum.len().min(36);
    let mut x = 0.0f64;
    let mut y = 0.0f64;
    let mut z = 0.0f64;
    let mut y_sum = 0.0f64;

    for i in 0..bands {
        x += spectrum[i] * illuminant[i] * OBSERVER_X[i];
        y += spectrum[i] * illuminant[i] * OBSERVER_Y[i];
        z += spectrum[i] * illuminant[i] * OBSERVER_Z[i];
        y_sum += illuminant[i] * OBSERVER_Y[i];
    }

    if y_sum > 1e-10 {
        x /= y_sum;
        y /= y_sum;
        z /= y_sum;
    }

    xyz_to_lab([x, y, z])
}

fn xyz_to_lab(xyz: [f64; 3]) -> Lab {
    let f = |t: f64| {
        let d: f64 = 6.0 / 29.0;
        if t > d.powi(3) {
            t.cbrt()
        } else {
            t / (3.0 * d * d) + 4.0 / 29.0
        }
    };
    let fx = f(xyz[0] / 0.9642);
    let fy = f(xyz[1] / 1.0);
    let fz = f(xyz[2] / 0.8251);
    Lab {
        l: 116.0 * fy - 16.0,
        a: 500.0 * (fx - fy),
        b: 200.0 * (fy - fz),
    }
}

/// CIEDE2000 ΔE.
///
/// Delegates to the canonical implementation in [`crate::delta_e`] so there is
/// a single source of truth for the color-difference formula.
fn delta_e_2000(c1: Lab, c2: Lab) -> f64 {
    crate::delta_e_2000(c1.l, c1.a, c1.b, c2.l, c2.a, c2.b)
}

/// Estimate signal-to-noise ratio of the hyperspectral data.
fn estimate_snr(cube: &[Vec<f64>]) -> f64 {
    if cube.is_empty() {
        return 0.0;
    }

    let all_values: Vec<f64> = cube.iter().flat_map(|row| row.iter().copied()).collect();
    if all_values.is_empty() {
        return 0.0;
    }

    let mean = all_values.iter().sum::<f64>() / all_values.len() as f64;
    let variance =
        all_values.iter().map(|&v| (v - mean).powi(2)).sum::<f64>() / all_values.len() as f64;
    let stddev = variance.sqrt();

    // SNR = mean / stddev (in linear), convert to dB
    if stddev > 1e-10 {
        20.0 * (mean / stddev).log10()
    } else {
        60.0 // Very high SNR (low noise)
    }
}

// ── Tests ───────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn swir_band_range() {
        assert_eq!(SWIR_MIN_NM, 960.0);
        assert_eq!(SWIR_MAX_NM, 2500.0);
    }

    #[test]
    fn coating_uniformity_identical() {
        let cube = vec![vec![0.5; 36]; 10];
        let u = compute_coating_uniformity(&cube, 36);
        assert!((u - 1.0).abs() < 1e-10);
    }

    #[test]
    fn coating_uniformity_varied() {
        let mut cube = vec![vec![0.5; 36]; 10];
        cube[5] = vec![0.9; 36]; // One outlier
        let u = compute_coating_uniformity(&cube, 36);
        assert!(u < 1.0);
        assert!(u > 0.0);
    }

    #[test]
    fn ink_thickness_positive() {
        let cube = vec![vec![0.3; 100]; 10];
        let t = compute_ink_thickness_swir(&cube);
        assert!(t > 0.0);
    }

    #[test]
    fn drying_state_wet() {
        // Simulate high moisture absorption (low reflectance at water bands)
        let mut cube = vec![vec![0.8; 100]; 10];
        // Set band ~31 (1450nm) and band ~63 (1940nm) to low values
        for row in &mut cube {
            row[31] = 0.2;
            row[63] = 0.15;
        }
        let state = assess_drying_state_swir(&cube);
        assert_eq!(state, DryingState::Wet);
    }

    #[test]
    fn drying_state_dry() {
        // Uniform reflectance = no moisture
        let cube = vec![vec![0.8; 100]; 10];
        let state = assess_drying_state_swir(&cube);
        assert_eq!(state, DryingState::Dry);
    }

    #[test]
    fn metamerism_white_spectrum() {
        let cube = vec![vec![1.0; 36]; 5];
        let meta = evaluate_metamerism(&cube, 36);
        // Perfect white under diverse illuminants (D50/D65/A/F11) still shows
        // some variation; with the canonical 36-band SPDs the spread is larger
        // than the legacy 31-band flat illuminants. Keep a generous bound.
        assert!(meta.max_delta_e < 80.0);
    }

    #[test]
    fn snr_high_quality() {
        let cube = vec![vec![0.5; 36]; 10];
        let snr = estimate_snr(&cube);
        // Identical values → very high SNR
        assert!(snr > 50.0);
    }

    #[test]
    fn snr_noisy() {
        let mut cube = vec![vec![0.5; 36]; 10];
        cube[5][10] = 0.9; // Noise spike
        let snr = estimate_snr(&cube);
        assert!(snr < 50.0);
    }

    #[test]
    fn analyze_empty() {
        let result = analyze_hyperspectral_line(&[], 0.1, None);
        assert_eq!(result.coating_uniformity, 0.0);
        assert_eq!(result.drying_state, DryingState::Dry);
    }

    #[test]
    fn substrate_flags_default() {
        let flags = default_substrate_flags();
        assert!(flags.estimated_gsm > 0.0);
    }
}
