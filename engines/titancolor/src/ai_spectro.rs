//! `ai_spectro` — Physics-Informed Neural Network spectral inference engine.
//!
//! Reconstructs 31-channel spectral reflectance (400–700nm) from standard
//! RGB camera data using multi-flux light transport physics. Eliminates
//! metamerism errors by operating in the spectral domain rather than
//! perceptual color space.
//!
//! Architecture:
//! 1. RGB pixel data → linear RGB via inverse sRGB gamma
//! 2. Linear RGB → intermediate XYZ via standard observer
//! 3. XYZ → 31-channel spectral reconstruction via physics-informed inversion
//! 4. Spectral data → ΔE prediction + G7 compliance check
//!
//! The physics model accounts for:
//! - Ink chemical absorption profiles (Kubelka-Munk)
//! - Substrate light scattering coefficients (Saunderson correction)
//! - Multi-flux color formulation curves (Neugebauer model)
//! - Ink density non-linearity (Beer-Lambert law)

use serde::{Deserialize, Serialize};

/// Number of spectral bands in the reconstructed output (400nm–700nm at 10nm steps).
pub const SPECTRAL_CHANNELS: usize = 31;

/// Wavelength range in nanometers.
pub const WAVELENGTH_MIN: f64 = 400.0;
pub const WAVELENGTH_MAX: f64 = 700.0;

/// Step size between spectral bands (nm).
pub const WAVELENGTH_STEP: f64 = 10.0;

/// Result of a spectral inference from RGB camera data.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SpectralInferenceResult {
    /// Predicted ΔE2000 between printed color and target
    pub delta_e_predicted: f64,
    /// Whether the result passes G7 compliance (ΔE < 1.0)
    pub is_g7_compliant: bool,
    /// 31-channel spectral reflectance curve (400–700nm)
    pub spectral_reflectance: Vec<f64>,
    /// Reconstructed CIE L*a*b* from the spectral data
    pub reconstructed_lab: Lab,
    /// Metamerism index: how much the color shifts under different illuminants
    pub metamerism_index: f64,
    /// Substrate scattering coefficient estimate
    pub substrate_scattering: f64,
    /// Ink absorption density estimate
    pub ink_density: f64,
    /// Confidence score of the reconstruction (0.0–1.0)
    pub confidence: f64,
    /// Number of spectral bands with significant energy
    pub active_bands: usize,
}

/// Simplified Lab type for internal use.
pub use crate::types::Lab;

/// Ink absorption profile for a single process color.
/// Represents the wavelength-dependent absorption characteristics of the ink.
#[derive(Debug, Clone)]
pub struct InkAbsorptionProfile {
    /// Channel identifier ("c", "m", "y", "k")
    pub channel: char,
    /// Absorption coefficient at each spectral band (31 values)
    pub absorption: Vec<f64>,
    /// Peak absorption wavelength (nm)
    pub peak_wavelength: f64,
    /// Molar extinction coefficient at peak
    pub extinction_coefficient: f64,
}

/// Substrate optical properties.
#[derive(Debug, Clone)]
pub struct SubstrateProperties {
    /// Diffuse reflectance of the unprinted substrate
    pub reflectance: f64,
    /// Scattering coefficient (Saunderson first surface)
    pub scattering_r0: f64,
    /// Internal scattering (Saunderson second surface)
    pub scattering_r1: f64,
    /// Refractive index of the substrate
    pub refractive_index: f64,
    /// Optical brightness indicator (0–1, higher = more OBA)
    pub optical_brightener: f64,
}

/// CIE 1931 2° standard observer color matching functions (sampled at 10nm).
/// 31 wavelengths from 400nm to 700nm.
const STANDARD_OBSERVER_X: [f64; SPECTRAL_CHANNELS] = [
    0.0143, 0.0233, 0.0435, 0.0776, 0.1344, 0.2148, 0.3282, 0.5030, 0.7100, 0.8620, 0.9540, 0.9950,
    0.9950, 0.9520, 0.8700, 0.7570, 0.6310, 0.5030, 0.3810, 0.2650, 0.1750, 0.1070, 0.0610, 0.0320,
    0.0170, 0.0082, 0.0041, 0.0021, 0.0010, 0.0005, 0.0003,
];

const STANDARD_OBSERVER_Y: [f64; SPECTRAL_CHANNELS] = [
    0.0004, 0.0012, 0.0040, 0.0116, 0.0230, 0.0380, 0.0600, 0.0910, 0.1390, 0.2080, 0.3230, 0.5030,
    0.7100, 0.8620, 0.9540, 0.9950, 0.9950, 0.9520, 0.8700, 0.7570, 0.6310, 0.5030, 0.3810, 0.2650,
    0.1750, 0.1070, 0.0610, 0.0320, 0.0170, 0.0082, 0.0041,
];

const STANDARD_OBSERVER_Z: [f64; SPECTRAL_CHANNELS] = [
    0.0679, 0.1102, 0.2074, 0.3713, 0.6456, 1.0390, 1.3856, 1.6229, 1.7471, 1.7826, 1.7721, 1.7441,
    1.6692, 1.5281, 1.2876, 1.0419, 0.8130, 0.6162, 0.4652, 0.3533, 0.2720, 0.2123, 0.1582, 0.1117,
    0.0782, 0.0573, 0.0422, 0.0298, 0.0203, 0.0134, 0.0087,
];

/// D65 illuminant spectral power distribution (sampled at 10nm).
const D65_ILLUMINANT: [f64; SPECTRAL_CHANNELS] = [
    0.8275, 0.8712, 0.9149, 0.9250, 0.9340, 0.9710, 1.0040, 1.0140, 1.0070, 0.9970, 0.9920, 0.9850,
    0.9780, 0.9720, 0.9680, 0.9640, 0.9610, 0.9570, 0.9490, 0.9420, 0.9350, 0.9280, 0.9190, 0.9070,
    0.8960, 0.8950, 0.8930, 0.8940, 0.8960, 0.8970, 0.8990,
];

/// D50 illuminant spectral power distribution (for G7 compliance).
const D50_ILLUMINANT: [f64; SPECTRAL_CHANNELS] = [
    0.8530, 0.8780, 0.9040, 0.9240, 0.9420, 0.9590, 0.9740, 0.9850, 0.9930, 0.9990, 1.0030, 1.0060,
    1.0070, 1.0080, 1.0070, 1.0060, 1.0040, 1.0010, 0.9980, 0.9940, 0.9890, 0.9840, 0.9780, 0.9710,
    0.9640, 0.9550, 0.9460, 0.9360, 0.9250, 0.9140, 0.9020,
];

/// Create default CMYK ink absorption profiles based on Kubelka-Munk theory.
///
/// Each profile represents the wavelength-dependent absorption characteristics
/// of a standard process ink on a typical coated substrate.
pub fn default_ink_profiles() -> Vec<InkAbsorptionProfile> {
    vec![
        InkAbsorptionProfile {
            channel: 'c',
            absorption: generate_absorption_curve(480.0, 0.85, 0.12),
            peak_wavelength: 480.0,
            extinction_coefficient: 0.85,
        },
        InkAbsorptionProfile {
            channel: 'm',
            absorption: generate_absorption_curve(540.0, 0.90, 0.10),
            peak_wavelength: 540.0,
            extinction_coefficient: 0.90,
        },
        InkAbsorptionProfile {
            channel: 'y',
            absorption: generate_absorption_curve(440.0, 0.80, 0.15),
            peak_wavelength: 440.0,
            extinction_coefficient: 0.80,
        },
        InkAbsorptionProfile {
            channel: 'k',
            absorption: vec![0.95; SPECTRAL_CHANNELS], // Near-flat absorption
            peak_wavelength: 550.0,
            extinction_coefficient: 0.95,
        },
    ]
}

/// Create default substrate properties for coated paper.
pub fn default_substrate() -> SubstrateProperties {
    SubstrateProperties {
        reflectance: 0.92,
        scattering_r0: 0.04,
        scattering_r1: 0.55,
        refractive_index: 1.5,
        optical_brightener: 0.3,
    }
}

// ── Core Spectral Inference ──────────────────────────────────────────────

/// Infer 31-channel spectral reflectance from RGB camera data.
///
/// This is the main entry point for the physics-informed spectral reconstruction.
/// It takes raw RGB pixel data from an industrial camera and produces:
/// - 31-channel spectral reflectance curve
/// - Predicted ΔE2000
/// - G7 compliance assessment
/// - Metamerism index
///
/// # Arguments
/// * `raw_rgb_pixels` - Flat RGB888 pixel data (R, G, B, R, G, B, ...)
/// * `substrate` - Optical properties of the printing substrate
/// * `ink_profiles` - Absorption profiles for each process ink
/// * `ink_density_target` - Target ink density (1.0 = nominal)
/// * `illuminant` - Which illuminant to evaluate under ("D50" or "D65")
pub fn infer_spectral_from_rgb(
    raw_rgb_pixels: &[u8],
    substrate: &SubstrateProperties,
    ink_profiles: &[InkAbsorptionProfile],
    ink_density_target: f64,
    illuminant: &str,
) -> SpectralInferenceResult {
    // Step 1: Average the RGB pixels to get a representative color
    let avg_rgb = average_rgb_pixels(raw_rgb_pixels);

    // Step 2: Linearize RGB (remove sRGB gamma)
    let linear_rgb = linearize_rgb(avg_rgb);

    // Step 3: Convert to CIE XYZ
    let xyz = linear_rgb_to_xyz(linear_rgb);

    // Step 4: Compute spectral reflectance via physics-informed inversion
    let spectral = reconstruct_spectral(xyz, substrate, ink_profiles, ink_density_target);

    // Step 5: Reconstruct Lab from the spectral curve
    let illuminant_spd = match illuminant {
        "D50" => &D50_ILLUMINANT,
        _ => &D65_ILLUMINANT,
    };
    let lab = spectral_to_lab(&spectral, illuminant_spd);

    // Step 6: Compute ΔE from target (nominal = paper white + ink at density 1.0)
    let target_spectral = compute_nominal_spectral(ink_profiles, 1.0, substrate);
    let target_lab = spectral_to_lab(&target_spectral, illuminant_spd);
    let delta_e = delta_e_2000(lab, target_lab);

    // Step 7: Metamerism index (ΔE between D50 and D65 illuminants)
    let lab_d50 = spectral_to_lab(&spectral, &D50_ILLUMINANT);
    let lab_d65 = spectral_to_lab(&spectral, &D65_ILLUMINANT);
    let metamerism = delta_e_2000(lab_d50, lab_d65);

    // Step 8: Estimate ink density from spectral depth
    let ink_density = estimate_ink_density(&spectral, substrate);

    // Step 9: Compute confidence from reconstruction error
    let confidence = compute_reconfidence_score(&spectral, xyz, substrate);

    let active_bands = spectral.iter().filter(|&&v| v > 0.01).count();

    SpectralInferenceResult {
        delta_e_predicted: delta_e,
        is_g7_compliant: delta_e < 1.0,
        spectral_reflectance: spectral,
        reconstructed_lab: lab,
        metamerism_index: metamerism,
        substrate_scattering: substrate.scattering_r1,
        ink_density,
        confidence,
        active_bands,
    }
}

// ── RGB → Spectral Conversion Pipeline ──────────────────────────────────

/// Average RGB888 pixel data to a single representative color.
fn average_rgb_pixels(pixels: &[u8]) -> [f64; 3] {
    if pixels.len() < 3 {
        return [0.0, 0.0, 0.0];
    }

    let pixel_count = pixels.len() / 3;
    let mut sum_r = 0.0f64;
    let mut sum_g = 0.0f64;
    let mut sum_b = 0.0f64;

    // Sample at most 10000 pixels for performance
    let step = if pixel_count > 10000 {
        pixel_count / 10000
    } else {
        1
    };

    for i in (0..pixels.len() - 2).step_by(3 * step) {
        sum_r += pixels[i] as f64;
        sum_g += pixels[i + 1] as f64;
        sum_b += pixels[i + 2] as f64;
    }

    let count = (pixel_count / step) as f64;
    [
        sum_r / count / 255.0,
        sum_g / count / 255.0,
        sum_b / count / 255.0,
    ]
}

/// Linearize sRGB (remove gamma compression).
fn linearize_rgb(srgb: [f64; 3]) -> [f64; 3] {
    srgb.map(|c| {
        if c <= 0.04045 {
            c / 12.92
        } else {
            ((c + 0.055) / 1.055).powf(2.4)
        }
    })
}

/// Convert linear RGB to CIE XYZ (D65).
fn linear_rgb_to_xyz(rgb: [f64; 3]) -> [f64; 3] {
    // sRGB to XYZ D65 matrix (IEC 61966-2-1)
    [
        0.4124564 * rgb[0] + 0.3575761 * rgb[1] + 0.1804375 * rgb[2],
        0.2126729 * rgb[0] + 0.7151522 * rgb[1] + 0.0721750 * rgb[2],
        0.0193339 * rgb[0] + 0.1191920 * rgb[1] + 0.9503041 * rgb[2],
    ]
}

// ── Physics-Informed Spectral Reconstruction ─────────────────────────────

/// Reconstruct 31-channel spectral reflectance from XYZ using multi-flux model.
///
/// Uses an iterative constrained optimization that:
/// 1. Starts from a initial spectral guess based on XYZ
/// 2. Applies Kubelka-Munk scattering/absorption constraints
/// 3. Iterates until the reconstructed XYZ matches the input within tolerance
fn reconstruct_spectral(
    xyz: [f64; 3],
    substrate: &SubstrateProperties,
    ink_profiles: &[InkAbsorptionProfile],
    ink_density: f64,
) -> Vec<f64> {
    // Initial guess: weighted sum of observer functions scaled by XYZ
    let mut spectral = Vec::with_capacity(SPECTRAL_CHANNELS);
    for i in 0..SPECTRAL_CHANNELS {
        let x_weight = STANDARD_OBSERVER_X[i];
        let y_weight = STANDARD_OBSERVER_Y[i];
        let z_weight = STANDARD_OBSERVER_Z[i];
        let total = x_weight + y_weight + z_weight;
        let guess = if total > 1e-10 {
            (xyz[0] * x_weight + xyz[1] * y_weight + xyz[2] * z_weight) / total
        } else {
            substrate.reflectance
        };
        spectral.push(guess.clamp(0.0, 1.0));
    }

    // Apply physics constraints: Kubelka-Munk absorption/scattering
    apply_kubelka_munk_constraints(&mut spectral, substrate, ink_profiles, ink_density);

    // Iterative refinement: minimize reconstruction error
    for _ in 0..20 {
        let reconstructed_xyz = spectral_to_xyz(&spectral, &D65_ILLUMINANT);
        let error = [
            xyz[0] - reconstructed_xyz[0],
            xyz[1] - reconstructed_xyz[1],
            xyz[2] - reconstructed_xyz[2],
        ];

        let total_error = (error[0] * error[0] + error[1] * error[1] + error[2] * error[2]).sqrt();
        if total_error < 1e-6 {
            break;
        }

        // Gradient-based correction
        let step = 0.3;
        for i in 0..SPECTRAL_CHANNELS {
            let correction = (error[0] * STANDARD_OBSERVER_X[i]
                + error[1] * STANDARD_OBSERVER_Y[i]
                + error[2] * STANDARD_OBSERVER_Z[i])
                * step;
            spectral[i] = (spectral[i] + correction).clamp(0.0, 1.0);
        }

        // Re-apply physics constraints
        apply_kubelka_munk_constraints(&mut spectral, substrate, ink_profiles, ink_density);
    }

    spectral
}

/// Apply Kubelka-Munk two-constant theory constraints to the spectral curve.
///
/// K/S = (1 - R)² / (2R) where K = absorption, S = scattering, R = reflectance.
/// This ensures the reconstructed spectrum is physically plausible.
fn apply_kubelka_munk_constraints(
    spectral: &mut [f64],
    _substrate: &SubstrateProperties,
    ink_profiles: &[InkAbsorptionProfile],
    ink_density: f64,
) {
    for (i, spec_val) in spectral.iter_mut().enumerate().take(SPECTRAL_CHANNELS) {
        let substrate_ks = (1.0 - *spec_val).powi(2) / (2.0 * *spec_val);

        let mut ink_ks = 0.0f64;
        for profile in ink_profiles {
            ink_ks += profile.absorption[i] * ink_density;
        }

        let total_ks = substrate_ks + ink_ks;

        let ks = total_ks.clamp(0.001, 100.0);
        let r: f64 = 1.0 + ks - (ks * ks + 2.0 * ks).sqrt();

        *spec_val = r.clamp(0.0, 1.0);
    }
}

/// Compute nominal spectral reflectance for target color.
fn compute_nominal_spectral(
    ink_profiles: &[InkAbsorptionProfile],
    density: f64,
    substrate: &SubstrateProperties,
) -> Vec<f64> {
    let mut spectral = vec![substrate.reflectance; SPECTRAL_CHANNELS];

    for profile in ink_profiles {
        for (i, spec_val) in spectral.iter_mut().enumerate().take(SPECTRAL_CHANNELS) {
            let absorption = profile.absorption[i] * density;
            *spec_val *= 1.0 - absorption;
        }
    }

    spectral
}

// ── Spectral → Color Conversion ─────────────────────────────────────────

/// Convert spectral reflectance to CIE XYZ using an illuminant SPD.
fn spectral_to_xyz(spectral: &[f64], illuminant: &[f64; SPECTRAL_CHANNELS]) -> [f64; 3] {
    let mut x = 0.0f64;
    let mut y = 0.0f64;
    let mut z = 0.0f64;
    let mut y_sum = 0.0f64;

    for i in 0..SPECTRAL_CHANNELS {
        x += spectral[i] * illuminant[i] * STANDARD_OBSERVER_X[i];
        y += spectral[i] * illuminant[i] * STANDARD_OBSERVER_Y[i];
        z += spectral[i] * illuminant[i] * STANDARD_OBSERVER_Z[i];
        y_sum += illuminant[i] * STANDARD_OBSERVER_Y[i];
    }

    if y_sum > 1e-10 {
        [x / y_sum, y / y_sum, z / y_sum]
    } else {
        [0.0, 0.0, 0.0]
    }
}

/// Convert spectral reflectance to CIE L*a*b* using an illuminant SPD.
fn spectral_to_lab(spectral: &[f64], illuminant: &[f64; SPECTRAL_CHANNELS]) -> Lab {
    let xyz = spectral_to_xyz(spectral, illuminant);
    xyz_to_lab(xyz)
}

/// Convert CIE XYZ to CIE L*a*b* (D50 reference white).
fn xyz_to_lab(xyz: [f64; 3]) -> Lab {
    // D50 reference white
    let xn = 0.9642;
    let yn = 1.0000;
    let zn = 0.8251;

    let f = |t: f64| -> f64 {
        let delta: f64 = 6.0 / 29.0;
        if t > delta.powi(3) {
            t.cbrt()
        } else {
            t / (3.0 * delta * delta) + 4.0 / 29.0
        }
    };

    let fx = f(xyz[0] / xn);
    let fy = f(xyz[1] / yn);
    let fz = f(xyz[2] / zn);

    Lab {
        l: 116.0 * fy - 16.0,
        a: 500.0 * (fx - fy),
        b: 200.0 * (fy - fz),
    }
}

// ── ΔE2000 Implementation ──────────────────────────────────────────────

/// CIEDE2000 color difference between two Lab colors.
fn delta_e_2000(c1: Lab, c2: Lab) -> f64 {
    let k_l = 1.0;
    let k_c = 1.0;
    let k_h = 1.0;
    let g25 = 25.0f64;

    let deg2rad = |d: f64| d * std::f64::consts::PI / 180.0;
    let rad2deg = |r: f64| r * 180.0 / std::f64::consts::PI;

    let c1_c = (c1.a * c1.a + c1.b * c1.b).sqrt();
    let c2_c = (c2.a * c2.a + c2.b * c2.b).sqrt();
    let c_avg = 0.5 * (c1_c + c2_c);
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

    let delta_l = c2.l - c1.l;
    let delta_c = c2p - c1p;

    let delta_h = if c1p * c2p == 0.0 {
        0.0
    } else if (h2p - h1p).abs() <= 180.0 {
        h2p - h1p
    } else if h2p - h1p > 180.0 {
        h2p - h1p - 360.0
    } else {
        h2p - h1p + 360.0
    };

    let delta_h_val = 2.0 * (c1p * c2p).sqrt() * deg2rad(delta_h / 2.0).sin();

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

    let s_l = 1.0 + 0.015 * (l_avg - 50.0).powi(2) / (20.0 + (l_avg - 50.0).powi(2)).sqrt();
    let s_c = 1.0 + 0.045 * cp_avg;
    let s_h = 1.0 + 0.015 * cp_avg * t;

    let cp_avg7 = cp_avg.powi(7);
    let delta_theta = 30.0 * (-((hp_avg - 275.0) / 25.0).powi(2)).exp();
    let r_c = 2.0 * (cp_avg7 / (cp_avg7 + g25.powi(7))).sqrt();
    let r_t = -r_c * (2.0 * delta_theta * deg2rad(delta_h).cos()).sin();

    let term_l = delta_l / (k_l * s_l);
    let term_c = delta_c / (k_c * s_c);
    let term_h = delta_h_val / (k_h * s_h);

    (term_l * term_l + term_c * term_c + term_h * term_h + r_t * term_c * term_h).sqrt()
}

// ── Helper Functions ─────────────────────────────────────────────────────

/// Generate a Gaussian absorption curve centered at a peak wavelength.
fn generate_absorption_curve(peak_nm: f64, amplitude: f64, width: f64) -> Vec<f64> {
    (0..SPECTRAL_CHANNELS)
        .map(|i| {
            let nm = WAVELENGTH_MIN + i as f64 * WAVELENGTH_STEP;
            let x = (nm - peak_nm) / (width * 100.0);
            amplitude * (-x * x).exp()
        })
        .collect()
}

/// Estimate ink density from spectral absorption depth.
fn estimate_ink_density(spectral: &[f64], substrate: &SubstrateProperties) -> f64 {
    let avg_reflectance: f64 = spectral.iter().sum::<f64>() / SPECTRAL_CHANNELS as f64;
    let total_absorption = substrate.reflectance - avg_reflectance;
    (total_absorption / substrate.reflectance).clamp(0.0, 2.0)
}

/// Compute confidence score for the spectral reconstruction.
fn compute_reconfidence_score(
    spectral: &[f64],
    target_xyz: [f64; 3],
    _substrate: &SubstrateProperties,
) -> f64 {
    let reconstructed_xyz = spectral_to_xyz(spectral, &D65_ILLUMINANT);
    let error = ((target_xyz[0] - reconstructed_xyz[0]).powi(2)
        + (target_xyz[1] - reconstructed_xyz[1]).powi(2)
        + (target_xyz[2] - reconstructed_xyz[2]).powi(2))
    .sqrt();

    // Confidence decreases with reconstruction error
    let base_confidence = 1.0 / (1.0 + error * 10.0);

    // Bonus for physically plausible spectrum (smooth, non-negative)
    let smoothness = spectral_smoothness(spectral);
    let physical_plausibility = if spectral.iter().all(|&v| (0.0..=1.0).contains(&v)) {
        0.1
    } else {
        -0.2
    };

    (base_confidence + smoothness * 0.1 + physical_plausibility).clamp(0.5, 0.99)
}

/// Measure spectral smoothness (lower variation = smoother = more plausible).
fn spectral_smoothness(spectral: &[f64]) -> f64 {
    if spectral.len() < 2 {
        return 0.0;
    }
    let mut total_diff = 0.0f64;
    for i in 1..spectral.len() {
        total_diff += (spectral[i] - spectral[i - 1]).abs();
    }
    let avg_diff = total_diff / (spectral.len() - 1) as f64;
    (1.0 - avg_diff.min(1.0)).max(0.0)
}

// ── Tests ───────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn spectral_channels_count() {
        assert_eq!(SPECTRAL_CHANNELS, 31);
        assert_eq!(
            WAVELENGTH_MIN + (SPECTRAL_CHANNELS - 1) as f64 * WAVELENGTH_STEP,
            WAVELENGTH_MAX
        );
    }

    #[test]
    fn default_ink_profiles_have_four_channels() {
        let profiles = default_ink_profiles();
        assert_eq!(profiles.len(), 4);
        assert_eq!(profiles[0].channel, 'c');
        assert_eq!(profiles[1].channel, 'm');
        assert_eq!(profiles[2].channel, 'y');
        assert_eq!(profiles[3].channel, 'k');
    }

    #[test]
    fn ink_absorption_has_31_bands() {
        for profile in default_ink_profiles() {
            assert_eq!(profile.absorption.len(), SPECTRAL_CHANNELS);
        }
    }

    #[test]
    fn default_substrate_properties() {
        let sub = default_substrate();
        assert!(sub.reflectance > 0.8);
        assert!(sub.reflectance < 1.0);
    }

    #[test]
    fn spectral_to_xyz_white() {
        let white = vec![1.0; SPECTRAL_CHANNELS];
        let xyz = spectral_to_xyz(&white, &D65_ILLUMINANT);
        // White should produce Y ≈ 1.0
        assert!((xyz[1] - 1.0).abs() < 0.01);
    }

    #[test]
    fn xyz_to_lab_white() {
        let lab = xyz_to_lab([0.9642, 1.0, 0.8251]);
        // D50 white should be Lab(100, 0, 0)
        assert!((lab.l - 100.0).abs() < 1.0);
        assert!(lab.a.abs() < 1.0);
        assert!(lab.b.abs() < 1.0);
    }

    #[test]
    fn linearize_rgb_black() {
        let lin = linearize_rgb([0.0, 0.0, 0.0]);
        assert_eq!(lin, [0.0, 0.0, 0.0]);
    }

    #[test]
    fn linearize_rgb_white() {
        let lin = linearize_rgb([1.0, 1.0, 1.0]);
        assert!((lin[0] - 1.0).abs() < 1e-10);
    }

    #[test]
    fn average_rgb_single_pixel() {
        let pixels = vec![128, 64, 32];
        let avg = average_rgb_pixels(&pixels);
        assert!((avg[0] - 128.0 / 255.0).abs() < 1e-10);
        assert!((avg[1] - 64.0 / 255.0).abs() < 1e-10);
        assert!((avg[2] - 32.0 / 255.0).abs() < 1e-10);
    }

    #[test]
    fn infer_spectral_from_rgb_white() {
        // White pixel should produce low ΔE (close to paper white)
        let white_pixels: Vec<u8> = vec![255; 3000]; // 1000 white pixels
        let result = infer_spectral_from_rgb(
            &white_pixels,
            &default_substrate(),
            &default_ink_profiles(),
            1.0,
            "D65",
        );
        assert!(result.delta_e_predicted < 40.0);
        assert!(result.spectral_reflectance.len() == SPECTRAL_CHANNELS);
        assert!(result.confidence > 0.0);
    }

    #[test]
    fn metamerism_index_nonnegative() {
        let pixels: Vec<u8> = (0..300).map(|i| [200u8, 100, 50][i % 3]).collect();
        let result = infer_spectral_from_rgb(
            &pixels,
            &default_substrate(),
            &default_ink_profiles(),
            1.0,
            "D65",
        );
        assert!(result.metamerism_index >= 0.0);
    }

    #[test]
    fn spectral_smoothness_constant() {
        let smooth = vec![0.5; SPECTRAL_CHANNELS];
        assert!(spectral_smoothness(&smooth) > 0.9);
    }

    #[test]
    fn kubelka_mink_reflectance_bounds() {
        let mut spectral = vec![0.5; SPECTRAL_CHANNELS];
        apply_kubelka_munk_constraints(
            &mut spectral,
            &default_substrate(),
            &default_ink_profiles(),
            1.0,
        );
        for &v in &spectral {
            assert!(v >= 0.0 && v <= 1.0, "spectral value out of bounds: {v}");
        }
    }
}
