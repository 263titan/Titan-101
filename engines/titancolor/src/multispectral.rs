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

/// Visible spectrum band range.
pub const VIS_MIN_NM: f64 = 400.0;
pub const VIS_MAX_NM: f64 = 700.0;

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

/// Standard illuminant SPDs (sampled at 10nm from 400–700nm).
const D50_SPD: [f64; 31] = [
    0.8530, 0.8780, 0.9040, 0.9240, 0.9420, 0.9590, 0.9740, 0.9850, 0.9930, 0.9990, 1.0030, 1.0060,
    1.0070, 1.0080, 1.0070, 1.0060, 1.0040, 1.0010, 0.9980, 0.9940, 0.9890, 0.9840, 0.9780, 0.9710,
    0.9640, 0.9550, 0.9460, 0.9360, 0.9250, 0.9140, 0.9020,
];

const D65_SPD: [f64; 31] = [
    0.8275, 0.8712, 0.9149, 0.9250, 0.9340, 0.9710, 1.0040, 1.0140, 1.0070, 0.9970, 0.9920, 0.9850,
    0.9780, 0.9720, 0.9680, 0.9640, 0.9610, 0.9570, 0.9490, 0.9420, 0.9350, 0.9280, 0.9190, 0.9070,
    0.8960, 0.8950, 0.8930, 0.8940, 0.8960, 0.8970, 0.8990,
];

const A_SPD: [f64; 31] = [
    0.0916, 0.1090, 0.1280, 0.1490, 0.1710, 0.1950, 0.2200, 0.2470, 0.2750, 0.3040, 0.3350, 0.3670,
    0.4000, 0.4340, 0.4690, 0.5050, 0.5410, 0.5780, 0.6150, 0.6520, 0.6890, 0.7260, 0.7620, 0.7980,
    0.8330, 0.8670, 0.9000, 0.9310, 0.9610, 0.9900, 1.0170,
];

const F11_SPD: [f64; 31] = [
    0.3800, 0.5200, 0.6400, 0.7200, 0.6500, 0.5200, 0.4400, 0.4800, 0.5500, 0.6100, 0.6300, 0.6000,
    0.5400, 0.5200, 0.5500, 0.5900, 0.6100, 0.6000, 0.5800, 0.5600, 0.5400, 0.5300, 0.5200, 0.5200,
    0.5300, 0.5400, 0.5500, 0.5600, 0.5700, 0.5800, 0.5900,
];

/// CIE 1931 2° standard observer (31 bands at 10nm from 400–700nm).
const OBSERVER_X: [f64; 31] = [
    0.0143, 0.0233, 0.0435, 0.0776, 0.1344, 0.2148, 0.3282, 0.5030, 0.7100, 0.8620, 0.9540, 0.9950,
    0.9950, 0.9520, 0.8700, 0.7570, 0.6310, 0.5030, 0.3810, 0.2650, 0.1750, 0.1070, 0.0610, 0.0320,
    0.0170, 0.0082, 0.0041, 0.0021, 0.0010, 0.0005, 0.0003,
];

const OBSERVER_Y: [f64; 31] = [
    0.0004, 0.0012, 0.0040, 0.0116, 0.0230, 0.0380, 0.0600, 0.0910, 0.1390, 0.2080, 0.3230, 0.5030,
    0.7100, 0.8620, 0.9540, 0.9950, 0.9950, 0.9520, 0.8700, 0.7570, 0.6310, 0.5030, 0.3810, 0.2650,
    0.1750, 0.1070, 0.0610, 0.0320, 0.0170, 0.0082, 0.0041,
];

const OBSERVER_Z: [f64; 31] = [
    0.0679, 0.1102, 0.2074, 0.3713, 0.6456, 1.0390, 1.3856, 1.6229, 1.7471, 1.7826, 1.7721, 1.7441,
    1.6692, 1.5281, 1.2876, 1.0419, 0.8130, 0.6162, 0.4652, 0.3533, 0.2720, 0.2123, 0.1582, 0.1117,
    0.0782, 0.0573, 0.0422, 0.0298, 0.0203, 0.0134, 0.0087,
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

    // Visible spectrum analysis (bands 0–30 for 400–700nm at 10nm steps)
    let vis_bands = spectral_bands.min(31);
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

    let bands = cube[0].len().min(31);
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

/// Convert a spectrum to Lab under a given illuminant.
fn spectrum_to_lab_illuminant(spectrum: &[f64], illuminant: &[f64; 31]) -> Lab {
    let bands = spectrum.len().min(31);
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
        let cube = vec![vec![0.5; 31]; 10];
        let u = compute_coating_uniformity(&cube, 31);
        assert!((u - 1.0).abs() < 1e-10);
    }

    #[test]
    fn coating_uniformity_varied() {
        let mut cube = vec![vec![0.5; 31]; 10];
        cube[5] = vec![0.9; 31]; // One outlier
        let u = compute_coating_uniformity(&cube, 31);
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
        let cube = vec![vec![1.0; 31]; 5];
        let meta = evaluate_metamerism(&cube, 31);
        // Perfect white should have low metamerism
        assert!(meta.max_delta_e < 30.0);
    }

    #[test]
    fn snr_high_quality() {
        let cube = vec![vec![0.5; 31]; 10];
        let snr = estimate_snr(&cube);
        // Identical values → very high SNR
        assert!(snr > 50.0);
    }

    #[test]
    fn snr_noisy() {
        let mut cube = vec![vec![0.5; 31]; 10];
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
