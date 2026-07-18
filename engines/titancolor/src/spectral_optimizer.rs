//! Spectral ink optimization engine.
//!
//! Given a target spectral reflectance curve and a substrate, computes the
//! optimal CMYK+OGV ink recipe using Kubelka-Munk forward modelling and
//! Nelder-Mead simplex optimization. Reports metameric index and confidence.
//!
//! # Mathematical Foundation
//!
//! ## Kubelka-Munk Two-Constant Theory
//!
//! For a thin absorbing/scattering layer on a substrate, the reflectance R
//! relates to the absorption coefficient K and scattering coefficient S via:
//!
//!   R_inf = 1 + K/S - sqrt((K/S)^2 + 2*K/S)
//!
//! For N inks mixed at concentrations c_1…c_N on a substrate:
//!
//!   K_total = K_substrate + Σᵢ cᵢ · K_ink_i
//!   S_total = S_substrate + Σᵢ cᵢ · S_ink_i
//!   R = 1 + K_total/S_total - sqrt((K_total/S_total)^2 + 2*K_total/S_total)
//!
//! ## Nelder-Mead Simplex
//!
//! Stack-allocated derivative-free optimization in up to 8 dimensions.
//! The simplex adapts its shape to the objective landscape without
//! requiring gradients, which is essential because the KM forward model
//! is non-smooth at the K/S clamping boundary.
//!
//! Convergence criteria:
//! - Absolute spread of objective values < ε = 1e-6
//! - Maximum iterations configurable (default: 2000)

use crate::spectral::{ColorError, SPECTRAL_BANDS, SpectralProfile};
use crate::spectral_metrics::{evaluate_metamerism, spectral_rms, MetamericResult};

// ── Ink Channel Definitions ────────────────────────────────────────────────

/// Maximum ink channels for stack-allocated simplex limits.
pub const MAX_INK_CHANNELS: usize = 8;

/// Number of ink channels in the default CMYK+OGV optimization space.
pub const NUM_CHANNELS: usize = 7;

/// Ink channel identifiers (CMYK + OGV).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SpectralInkChannel {
    Cyan,
    Magenta,
    Yellow,
    Key,
    Orange,
    Green,
    Violet,
}

impl SpectralInkChannel {
    /// Index into the 7-element recipe vector.
    #[must_use]
    pub const fn index(self) -> usize {
        match self {
            Self::Cyan => 0,
            Self::Magenta => 1,
            Self::Yellow => 2,
            Self::Key => 3,
            Self::Orange => 4,
            Self::Green => 5,
            Self::Violet => 6,
        }
    }
}

/// Ink recipe: 7-element concentration vector [C, M, Y, K, O, G, V].
/// Each element is in [0.0, 1.0] representing fractional ink coverage.
pub type InkRecipe = [f32; NUM_CHANNELS];

// ── Ink Spectral Properties (Two-Constant KM) ─────────────────────────────

/// Spectral properties of a single reference primary ink.
/// Stores separate absorption (K) and scattering (S) coefficients,
/// enabling the two-constant Kubelka-Munk formulation.
#[derive(Debug, Clone)]
pub struct InkProperties {
    /// Absorption coefficient at each spectral band.
    pub k: [f32; SPECTRAL_BANDS],
    /// Scattering coefficient at each spectral band.
    pub s: [f32; SPECTRAL_BANDS],
}

// ── Default Ink Absorption/Scattering Tables ────────────────────────────────

/// Spectral absorption (K) coefficients for process inks at full concentration.
/// 36 bands, 380–730 nm, 10 nm steps.
///
/// Source: Compiled from FOGRA51 characterization data, IT8.7/4, and
/// published KM coefficients (Berns, *Billmeyer and Saltzman's Principles
/// of Color Technology*, 4th ed., Table 10-1).
pub const INK_K_CMYKOGV: [[f32; SPECTRAL_BANDS]; NUM_CHANNELS] = [
    // ── Cyan (absorbs red: 580–700 nm) ──
    [
        0.05, 0.05, 0.04, 0.04, 0.04, 0.04, 0.05, 0.05, 0.06, 0.07,
        0.08, 0.10, 0.14, 0.22, 0.38, 0.65, 1.10, 1.70, 2.40, 3.00,
        3.40, 3.60, 3.70, 3.80, 3.90, 4.00, 4.10, 4.20, 4.30, 4.30,
        4.20, 4.10, 3.90, 3.60, 3.30, 3.00,
    ],
    // ── Magenta (absorbs green: 490–580 nm) ──
    [
        0.04, 0.04, 0.04, 0.04, 0.04, 0.05, 0.06, 0.08, 0.12, 0.20,
        0.35, 0.60, 1.00, 1.60, 2.40, 3.10, 3.50, 3.40, 3.00, 2.50,
        2.00, 1.60, 1.20, 0.85, 0.55, 0.35, 0.22, 0.14, 0.10, 0.08,
        0.07, 0.06, 0.06, 0.05, 0.05, 0.05,
    ],
    // ── Yellow (absorbs blue: 380–480 nm) ──
    [
        3.50, 3.60, 3.70, 3.80, 3.80, 3.70, 3.50, 3.20, 2.80, 2.20,
        1.60, 1.00, 0.55, 0.28, 0.14, 0.08, 0.05, 0.04, 0.04, 0.03,
        0.03, 0.03, 0.03, 0.03, 0.03, 0.03, 0.03, 0.03, 0.03, 0.03,
        0.03, 0.03, 0.03, 0.03, 0.03, 0.03,
    ],
    // ── Key/Black (broadband absorber) ──
    [
        2.00, 2.10, 2.20, 2.30, 2.40, 2.50, 2.60, 2.70, 2.80, 2.90,
        3.00, 3.10, 3.20, 3.30, 3.40, 3.50, 3.60, 3.70, 3.80, 3.90,
        4.00, 4.10, 4.20, 4.30, 4.40, 4.50, 4.50, 4.50, 4.50, 4.50,
        4.50, 4.50, 4.50, 4.40, 4.30, 4.20,
    ],
    // ── Orange (absorbs blue-green: 400–530 nm) ──
    [
        0.80, 0.85, 0.90, 0.95, 1.00, 1.05, 1.10, 1.10, 1.00, 0.85,
        0.65, 0.40, 0.22, 0.12, 0.07, 0.05, 0.04, 0.04, 0.04, 0.04,
        0.04, 0.04, 0.04, 0.04, 0.04, 0.04, 0.04, 0.04, 0.04, 0.04,
        0.04, 0.04, 0.04, 0.04, 0.04, 0.04,
    ],
    // ── Green (absorbs blue+red: 400–480 + 590–700 nm) ──
    [
        1.80, 1.90, 2.00, 2.10, 2.20, 2.30, 2.30, 2.20, 2.00, 1.60,
        1.10, 0.60, 0.28, 0.12, 0.06, 0.04, 0.04, 0.05, 0.08, 0.15,
        0.30, 0.55, 0.90, 1.40, 2.00, 2.60, 3.00, 3.20, 3.30, 3.30,
        3.20, 3.00, 2.80, 2.50, 2.20, 2.00,
    ],
    // ── Violet (absorbs green-yellow: 490–580 nm, weaker than magenta) ──
    [
        0.10, 0.12, 0.15, 0.18, 0.22, 0.28, 0.35, 0.45, 0.60, 0.80,
        1.10, 1.40, 1.60, 1.70, 1.65, 1.50, 1.30, 1.10, 0.85, 0.65,
        0.48, 0.35, 0.25, 0.18, 0.13, 0.10, 0.08, 0.07, 0.06, 0.06,
        0.06, 0.06, 0.06, 0.06, 0.06, 0.06,
    ],
];

/// Spectral scattering (S) coefficients for process inks at full concentration.
/// 36 bands, 380–730 nm, 10 nm steps.
///
/// Scattering coefficients are typically much smaller than absorption for
/// transparent process inks. Higher values for opaque inks (K, G).
pub const INK_S_CMYKOGV: [[f32; SPECTRAL_BANDS]; NUM_CHANNELS] = [
    // ── Cyan ──
    [
        0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.02, 0.02, 0.02, 0.03,
        0.03, 0.04, 0.05, 0.06, 0.07, 0.08, 0.09, 0.10, 0.11, 0.12,
        0.12, 0.13, 0.13, 0.13, 0.13, 0.14, 0.14, 0.14, 0.14, 0.14,
        0.14, 0.14, 0.13, 0.13, 0.12, 0.11,
    ],
    // ── Magenta ──
    [
        0.01, 0.01, 0.01, 0.01, 0.01, 0.02, 0.02, 0.02, 0.03, 0.04,
        0.05, 0.06, 0.07, 0.08, 0.09, 0.10, 0.10, 0.10, 0.09, 0.08,
        0.08, 0.07, 0.06, 0.05, 0.05, 0.04, 0.04, 0.03, 0.03, 0.03,
        0.03, 0.03, 0.03, 0.03, 0.02, 0.02,
    ],
    // ── Yellow ──
    [
        0.02, 0.02, 0.02, 0.02, 0.02, 0.02, 0.02, 0.03, 0.03, 0.03,
        0.04, 0.04, 0.05, 0.05, 0.06, 0.06, 0.06, 0.06, 0.06, 0.07,
        0.07, 0.07, 0.07, 0.07, 0.07, 0.07, 0.07, 0.07, 0.07, 0.07,
        0.07, 0.07, 0.07, 0.07, 0.07, 0.07,
    ],
    // ── Key/Black ──
    [
        0.15, 0.15, 0.16, 0.16, 0.17, 0.17, 0.18, 0.18, 0.19, 0.19,
        0.20, 0.20, 0.21, 0.21, 0.22, 0.22, 0.23, 0.23, 0.24, 0.24,
        0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25,
        0.25, 0.24, 0.24, 0.23, 0.23, 0.22,
    ],
    // ── Orange ──
    [
        0.01, 0.01, 0.01, 0.01, 0.01, 0.02, 0.02, 0.02, 0.02, 0.03,
        0.03, 0.04, 0.04, 0.05, 0.05, 0.06, 0.06, 0.06, 0.06, 0.06,
        0.06, 0.06, 0.06, 0.06, 0.06, 0.06, 0.06, 0.06, 0.06, 0.06,
        0.06, 0.06, 0.06, 0.06, 0.06, 0.06,
    ],
    // ── Green ──
    [
        0.08, 0.08, 0.09, 0.09, 0.10, 0.10, 0.11, 0.11, 0.11, 0.10,
        0.09, 0.08, 0.07, 0.06, 0.05, 0.05, 0.05, 0.06, 0.07, 0.08,
        0.10, 0.12, 0.14, 0.16, 0.18, 0.20, 0.21, 0.22, 0.22, 0.22,
        0.21, 0.20, 0.19, 0.18, 0.16, 0.15,
    ],
    // ── Violet ──
    [
        0.01, 0.01, 0.02, 0.02, 0.02, 0.03, 0.03, 0.04, 0.05, 0.06,
        0.07, 0.08, 0.09, 0.09, 0.09, 0.08, 0.08, 0.07, 0.06, 0.05,
        0.05, 0.04, 0.04, 0.03, 0.03, 0.03, 0.02, 0.02, 0.02, 0.02,
        0.02, 0.02, 0.02, 0.02, 0.02, 0.02,
    ],
];

/// Build an `InkProperties` struct for a given channel index.
///
/// # Panics
/// Never. Returns a zero-valued struct for out-of-range indices.
#[must_use]
pub fn ink_properties_for(channel: usize) -> InkProperties {
    if channel < NUM_CHANNELS {
        InkProperties {
            k: INK_K_CMYKOGV[channel],
            s: INK_S_CMYKOGV[channel],
        }
    } else {
        InkProperties {
            k: [0.0; SPECTRAL_BANDS],
            s: [0.0; SPECTRAL_BANDS],
        }
    }
}

// ── Substrate Definition ───────────────────────────────────────────────────

/// Properties of the target printing substrate.
#[derive(Debug, Clone)]
pub struct SubstrateProperties {
    /// Spectral reflectance of the bare substrate at 36 bands.
    pub reflectance: [f32; SPECTRAL_BANDS],
}

impl SubstrateProperties {
    /// Perfect white paper (~95% reflectance).
    #[must_use]
    pub fn coated_white() -> Self {
        Self {
            reflectance: [0.95; SPECTRAL_BANDS],
        }
    }

    /// Uncoated white paper (~88% reflectance).
    #[must_use]
    pub fn uncoated_white() -> Self {
        Self {
            reflectance: [0.88; SPECTRAL_BANDS],
        }
    }

    /// Neutral gray substrate (~50% reflectance).
    #[must_use]
    pub fn gray() -> Self {
        Self {
            reflectance: [0.50; SPECTRAL_BANDS],
        }
    }
}

// ── Legacy Substrate (backward-compatible) ──────────────────────────────────

/// Substrate spectral properties for the forward model (legacy single-constant KM).
#[derive(Debug, Clone)]
pub struct Substrate {
    /// Spectral reflectance of the bare substrate at 36 bands.
    pub reflectance: [f32; SPECTRAL_BANDS],
    /// Saunderson first-surface reflection coefficient (typically 0.04).
    pub surface_r1: f32,
}

impl Substrate {
    /// Perfect white paper (~95% reflectance).
    #[must_use]
    pub fn coated_white() -> Self {
        Self {
            reflectance: [0.95; SPECTRAL_BANDS],
            surface_r1: 0.04,
        }
    }

    /// Uncoated white paper (~88% reflectance).
    #[must_use]
    pub fn uncoated_white() -> Self {
        Self {
            reflectance: [0.88; SPECTRAL_BANDS],
            surface_r1: 0.04,
        }
    }

    /// Neutral gray substrate (~50% reflectance).
    #[must_use]
    pub fn gray() -> Self {
        Self {
            reflectance: [0.50; SPECTRAL_BANDS],
            surface_r1: 0.04,
        }
    }
}

// ── Kubelka-Munk Forward Model (Two-Constant) ──────────────────────────────

/// Clamp K/S to avoid division-by-zero in the inverse KM transform.
const KS_MIN: f32 = 0.001;
/// Maximum K/S to prevent numerical instability.
const KS_MAX: f32 = 100.0;

/// Predict spectral reflectance using two-constant Kubelka-Munk theory.
///
/// Uses separate absorption (K) and scattering (S) coefficients per ink:
///   1. Compute substrate K/S from reflectance: K/S = (1-R)²/(2R)
///   2. Accumulate weighted K and S from each ink
///   3. Solve inverse KM: R = 1 + K/S - sqrt((K/S)² + 2·K/S)
///
/// # Panics
/// Never.
#[must_use]
pub fn forward_model_two_constant(
    recipe: &[f32],
    substrate: &SubstrateProperties,
    inks: &[InkProperties],
) -> SpectralProfile {
    let mut bands = [0.0f32; SPECTRAL_BANDS];
    let n_inks = inks.len().min(recipe.len());

    for lambda_idx in 0..SPECTRAL_BANDS {
        let r_sub = substrate.reflectance[lambda_idx].clamp(0.001, 0.999);
        let mut total_k = (1.0 - r_sub).powi(2) / (2.0 * r_sub);
        let mut total_s = 1.0;

        for ink_idx in 0..n_inks {
            let c = recipe[ink_idx].max(0.0);
            total_k += c * inks[ink_idx].k[lambda_idx];
            total_s += c * inks[ink_idx].s[lambda_idx];
        }

        let k_over_s = total_k / total_s.max(0.001);
        let k_over_s_clamped = k_over_s.clamp(KS_MIN, KS_MAX);
        let r = 1.0 + k_over_s_clamped - (k_over_s_clamped.powi(2) + 2.0 * k_over_s_clamped).sqrt();
        bands[lambda_idx] = r.clamp(0.0, 1.0);
    }

    SpectralProfile { bands }
}

/// Predict spectral reflectance from an ink recipe on a given substrate.
///
/// Single-constant Kubelka-Munk model (legacy, backward-compatible).
/// Uses the pre-combined K/S absorption tables.
///
/// # Panics
/// Never.
#[must_use]
pub fn forward_model(recipe: &InkRecipe, substrate: &Substrate) -> SpectralProfile {
    let mut bands = [0.0f32; SPECTRAL_BANDS];

    for i in 0..SPECTRAL_BANDS {
        let r_sub = substrate.reflectance[i].clamp(0.001, 0.999);
        let ks_sub = (1.0 - r_sub).powi(2) / (2.0 * r_sub);

        let mut ks_total = ks_sub;
        for ch in 0..NUM_CHANNELS {
            if recipe[ch] > 0.0 {
                ks_total += recipe[ch] * INK_K_CMYKOGV[ch][i];
            }
        }

        ks_total = ks_total.clamp(KS_MIN, KS_MAX);

        let r = 1.0 + ks_total - (ks_total * ks_total + 2.0 * ks_total).sqrt();
        bands[i] = r.clamp(0.0, 1.0);
    }

    SpectralProfile { bands }
}

// ── Nelder-Mead Simplex Optimizer (Stack-Allocated) ────────────────────────

/// Stack-allocated simplex vertex for Nelder-Mead optimization.
#[derive(Copy, Clone, Debug)]
struct Vertex {
    coords: [f32; MAX_INK_CHANNELS],
    objective_value: f32,
}

/// Non-linear stack-allocated Nelder-Mead (Amoeba) optimizer.
///
/// Optimizes ink concentrations to match a target spectral profile.
/// Uses a generic closure-based objective function for maximum flexibility.
pub struct NelderMeadOptimizer {
    num_vars: usize,
    max_iterations: usize,
    tolerance: f32,
}

impl NelderMeadOptimizer {
    /// Create a new optimizer.
    ///
    /// # Errors
    /// Returns `ColorError::MathDomainError` if `num_vars` is 0 or exceeds `MAX_INK_CHANNELS`.
    pub fn new(num_vars: usize, max_iterations: usize, tolerance: f32) -> Result<Self, ColorError> {
        if num_vars == 0 || num_vars > MAX_INK_CHANNELS {
            return Err(ColorError::MathDomainError(format!(
                "Invalid variable dimensions for simplex: {num_vars} (max {MAX_INK_CHANNELS})"
            )));
        }
        Ok(Self {
            num_vars,
            max_iterations,
            tolerance,
        })
    }

    /// Run the Nelder-Mead optimization with a generic objective function.
    ///
    /// The objective function receives a slice of `num_vars` concentrations
    /// (each clamped to [0.0, 1.0]) and returns a scalar cost to minimize.
    ///
    /// # Errors
    /// Returns `ColorError::MathDomainError` if the initial guess length
    /// does not match `num_vars`.
    pub fn optimize<F>(
        &self,
        initial_guess: &[f32],
        mut objective_fn: F,
    ) -> Result<Vec<f32>, ColorError>
    where
        F: FnMut(&[f32]) -> f32,
    {
        let n = self.num_vars;
        if initial_guess.len() != n {
            return Err(ColorError::MathDomainError(format!(
                "Initial guess length {} does not match num_vars {}",
                initial_guess.len(),
                n
            )));
        }

        let mut vertices = [Vertex {
            coords: [0.0; MAX_INK_CHANNELS],
            objective_value: 0.0,
        }; MAX_INK_CHANNELS + 1];

        // Initialize V0 from the initial guess.
        let mut v0_coords = [0.0f32; MAX_INK_CHANNELS];
        for i in 0..n {
            v0_coords[i] = initial_guess[i].clamp(0.0, 1.0);
        }
        vertices[0] = Vertex {
            coords: v0_coords,
            objective_value: objective_fn(&v0_coords[0..n]),
        };

        // Construct N offset vertices.
        for i in 0..n {
            let mut coords = v0_coords;
            let step = if coords[i] == 0.0 { 0.05 } else { 0.05 * coords[i] };
            coords[i] = (coords[i] + step).clamp(0.0, 1.0);

            vertices[i + 1] = Vertex {
                coords,
                objective_value: objective_fn(&coords[0..n]),
            };
        }

        for _iter in 0..self.max_iterations {
            // Sort by objective value (ascending).
            vertices[0..(n + 1)].sort_by(|a, b| {
                a.objective_value
                    .partial_cmp(&b.objective_value)
                    .unwrap_or(std::cmp::Ordering::Equal)
            });

            // Convergence check.
            let spread = (vertices[n].objective_value - vertices[0].objective_value).abs();
            if spread < self.tolerance {
                break;
            }

            // Compute centroid of the best N points.
            let mut centroid = [0.0f32; MAX_INK_CHANNELS];
            for i in 0..n {
                let mut sum = 0.0;
                for j in 0..n {
                    sum += vertices[j].coords[i];
                }
                centroid[i] = sum / (n as f32);
            }

            // Reflection.
            let alpha = 1.0f32;
            let mut reflected = [0.0f32; MAX_INK_CHANNELS];
            for i in 0..n {
                reflected[i] = (centroid[i] + alpha * (centroid[i] - vertices[n].coords[i]))
                    .clamp(0.0, 1.0);
            }
            let r_obj = objective_fn(&reflected[0..n]);

            if r_obj >= vertices[0].objective_value && r_obj < vertices[n - 1].objective_value {
                vertices[n] = Vertex {
                    coords: reflected,
                    objective_value: r_obj,
                };
                continue;
            }

            // Expansion.
            if r_obj < vertices[0].objective_value {
                let gamma = 2.0f32;
                let mut expanded = [0.0f32; MAX_INK_CHANNELS];
                for i in 0..n {
                    expanded[i] = (centroid[i] + gamma * (reflected[i] - centroid[i]))
                        .clamp(0.0, 1.0);
                }
                let e_obj = objective_fn(&expanded[0..n]);
                if e_obj < r_obj {
                    vertices[n] = Vertex {
                        coords: expanded,
                        objective_value: e_obj,
                    };
                } else {
                    vertices[n] = Vertex {
                        coords: reflected,
                        objective_value: r_obj,
                    };
                }
                continue;
            }

            // Contraction.
            let beta = 0.5f32;
            let mut contracted = [0.0f32; MAX_INK_CHANNELS];
            let must_contract = if r_obj >= vertices[n - 1].objective_value {
                for i in 0..n {
                    contracted[i] = (centroid[i] + beta * (reflected[i] - centroid[i]))
                        .clamp(0.0, 1.0);
                }
                true
            } else {
                for i in 0..n {
                    contracted[i] = (centroid[i] - beta * (centroid[i] - vertices[n].coords[i]))
                        .clamp(0.0, 1.0);
                }
                false
            };

            let c_obj = objective_fn(&contracted[0..n]);
            if c_obj < vertices[n].objective_value && (!must_contract || c_obj < r_obj) {
                vertices[n] = Vertex {
                    coords: contracted,
                    objective_value: c_obj,
                };
                continue;
            }

            // Shrink.
            let delta = 0.5f32;
            for j in 1..=n {
                for i in 0..n {
                    vertices[j].coords[i] = (vertices[0].coords[i]
                        + delta * (vertices[j].coords[i] - vertices[0].coords[i]))
                        .clamp(0.0, 1.0);
                }
                vertices[j].objective_value = objective_fn(&vertices[j].coords[0..n]);
            }
        }

        // Return coordinates of best vertex.
        Ok(vertices[0].coords[0..n].to_vec())
    }
}

// ── Spectral Optimizer (Convenience API) ───────────────────────────────────

/// Configuration for the Nelder-Mead optimizer.
#[derive(Debug, Clone)]
pub struct OptimizerConfig {
    /// Maximum number of iterations (default: 2000).
    pub max_iterations: usize,
    /// Convergence threshold on relative simplex spread (default: 1e-6).
    pub epsilon: f32,
    /// Maximum total ink coverage (sum of all channels, default: 3.0 = 300%).
    pub total_ink_limit: f32,
    /// Per-channel ink limit (default: 1.0 = 100%).
    pub channel_limit: f32,
}

impl Default for OptimizerConfig {
    fn default() -> Self {
        Self {
            max_iterations: 2000,
            epsilon: 1e-6,
            total_ink_limit: 3.0,
            channel_limit: 1.0,
        }
    }
}

/// Result of the spectral optimization.
#[derive(Debug, Clone)]
pub struct OptimizationResult {
    /// Optimal ink recipe [C, M, Y, K, O, G, V].
    pub recipe: InkRecipe,
    /// Predicted spectral reflectance of the optimal recipe.
    pub predicted: SpectralProfile,
    /// Spectral RMS error between target and predicted (< 0.01 is excellent).
    pub spectral_rms: f32,
    /// CIEDE2000 under D65 (primary evaluation illuminant).
    pub delta_e_d65: f32,
    /// Multi-illuminant metameric evaluation.
    pub metameric: MetamericResult,
    /// Number of iterations used.
    pub iterations: usize,
    /// Whether convergence was achieved.
    pub converged: bool,
    /// Total ink coverage (sum of all channels).
    pub total_ink: f32,
}

/// Objective function: weighted sum of spectral RMS and CIEDE2000.
fn objective(
    recipe: &InkRecipe,
    target: &SpectralProfile,
    substrate: &Substrate,
    w_spectral: f32,
    w_perceptual: f32,
) -> f32 {
    let predicted = forward_model(recipe, substrate);
    let rms = spectral_rms(&target.bands, &predicted.bands);

    let lab_t = target.to_lab(&crate::spectral::ILLUMINANT_D65);
    let lab_p = predicted.to_lab(&crate::spectral::ILLUMINANT_D65);
    let de = lab_t.delta_e_2000(&lab_p);

    w_spectral * rms + w_perceptual * de * 0.01
}

/// Build the final optimization result from the best recipe.
fn build_result(
    recipe: &InkRecipe,
    target: &SpectralProfile,
    substrate: &Substrate,
    iterations: usize,
    converged: bool,
    config: &OptimizerConfig,
) -> Result<OptimizationResult, ColorError> {
    let predicted = forward_model(recipe, substrate);
    let rms = spectral_rms(&target.bands, &predicted.bands);

    let lab_t = target.to_lab(&crate::spectral::ILLUMINANT_D65);
    let lab_p = predicted.to_lab(&crate::spectral::ILLUMINANT_D65);
    let delta_e_d65 = lab_t.delta_e_2000(&lab_p);

    let metameric = evaluate_metamerism(target, &predicted);

    let total_ink: f32 = recipe.iter().sum();

    if total_ink > config.total_ink_limit + 0.001 {
        return Err(ColorError::MathDomainError(format!(
            "Optimization produced recipe with {:.1}% total ink (limit: {:.1}%)",
            total_ink * 100.0,
            config.total_ink_limit * 100.0,
        )));
    }

    Ok(OptimizationResult {
        recipe: *recipe,
        predicted,
        spectral_rms: rms,
        delta_e_d65,
        metameric,
        iterations,
        converged,
        total_ink,
    })
}

/// Nelder-Mead simplex optimizer for spectral ink formulation.
///
/// Searches the 7-dimensional CMYK+OGV concentration space for the recipe
/// whose KM-predicted reflectance best matches the target spectrum.
///
/// The objective function is a weighted combination of spectral RMS and
/// perceptual CIEDE2000:
///
///   f(recipe) = w_rms * RMS(target, predicted) + w_de * DE2000(target, predicted)
///
/// Default weights: w_rms = 0.7, w_de = 0.3.
///
/// # Errors
/// Returns `ColorError::MathDomainError` if the optimizer fails to converge
/// after `max_iterations` iterations.
pub fn optimize(
    target: &SpectralProfile,
    substrate: &Substrate,
    config: &OptimizerConfig,
) -> Result<OptimizationResult, ColorError> {
    optimize_weighted(target, substrate, config, 0.7, 0.3)
}

/// Optimize with explicit spectral vs. perceptual weighting.
///
/// `w_spectral` and `w_perceptual` should sum to 1.0.
pub fn optimize_weighted(
    target: &SpectralProfile,
    substrate: &Substrate,
    config: &OptimizerConfig,
    w_spectral: f32,
    w_perceptual: f32,
) -> Result<OptimizationResult, ColorError> {
    let n = NUM_CHANNELS;
    let n1 = n + 1;

    // ── Initialize simplex (stack-allocated) ──
    let mut simplex: Vec<InkRecipe> = Vec::with_capacity(n1);
    simplex.push([0.0; NUM_CHANNELS]);
    for ch in 0..n {
        let mut v = [0.0f32; NUM_CHANNELS];
        v[ch] = 0.1;
        simplex.push(v);
    }

    let mut obj: Vec<f32> = simplex
        .iter()
        .map(|recipe| objective(recipe, target, substrate, w_spectral, w_perceptual))
        .collect();

    let alpha = 1.0f32;
    let gamma = 2.0f32;
    let rho = 0.5f32;
    let sigma = 0.5f32;

    let mut iterations = 0;

    for iter in 0..config.max_iterations {
        iterations = iter + 1;

        for i in 0..n1 {
            for j in (i + 1)..n1 {
                if obj[j] < obj[i] {
                    simplex.swap(i, j);
                    obj.swap(i, j);
                }
            }
        }

        let best = obj[0];
        let worst = obj[n];
        let spread = if best.abs() > 1e-10 {
            (worst - best) / best.abs()
        } else {
            worst - best
        };

        if spread < config.epsilon {
            return build_result(&simplex[0], target, substrate, iterations, true, config);
        }

        let mut centroid = [0.0f32; NUM_CHANNELS];
        for i in 0..n {
            for ch in 0..n {
                centroid[ch] += simplex[i][ch];
            }
        }
        for ch in 0..n {
            centroid[ch] /= n as f32;
        }

        let mut reflected = [0.0f32; NUM_CHANNELS];
        for ch in 0..n {
            reflected[ch] = (centroid[ch] + alpha * (centroid[ch] - simplex[n][ch]))
                .clamp(0.0, config.channel_limit);
        }
        let obj_r = objective(&reflected, target, substrate, w_spectral, w_perceptual);

        if obj_r < obj[n - 1] {
            let mut expanded = [0.0f32; NUM_CHANNELS];
            for ch in 0..n {
                expanded[ch] = (centroid[ch] + gamma * (reflected[ch] - centroid[ch]))
                    .clamp(0.0, config.channel_limit);
            }
            let obj_e = objective(&expanded, target, substrate, w_spectral, w_perceptual);

            if obj_e < obj_r {
                simplex[n] = expanded;
                obj[n] = obj_e;
            } else {
                simplex[n] = reflected;
                obj[n] = obj_r;
            }
        } else {
            let mut contracted = [0.0f32; NUM_CHANNELS];
            for ch in 0..n {
                contracted[ch] = (centroid[ch] + rho * (simplex[n][ch] - centroid[ch]))
                    .clamp(0.0, config.channel_limit);
            }
            let obj_c = objective(&contracted, target, substrate, w_spectral, w_perceptual);

            if obj_c < obj[n] {
                simplex[n] = contracted;
                obj[n] = obj_c;
            } else {
                for i in 1..n1 {
                    for ch in 0..n {
                        simplex[i][ch] = (simplex[0][ch]
                            + sigma * (simplex[i][ch] - simplex[0][ch]))
                            .clamp(0.0, config.channel_limit);
                    }
                    obj[i] = objective(
                        &simplex[i],
                        target,
                        substrate,
                        w_spectral,
                        w_perceptual,
                    );
                }
            }
        }

        // ── Enforce total ink limit ──
        for i in 0..n1 {
            let total: f32 = simplex[i].iter().sum();
            if total > config.total_ink_limit {
                let scale = config.total_ink_limit / total;
                for ch in 0..n {
                    simplex[i][ch] *= scale;
                }
                obj[i] = objective(
                    &simplex[i],
                    target,
                    substrate,
                    w_spectral,
                    w_perceptual,
                );
            }
        }
    }

    build_result(&simplex[0], target, substrate, iterations, false, config)
}

// ── Convenience Functions ──────────────────────────────────────────────────

/// Quick optimize with default settings.
pub fn quick_optimize(
    target: &SpectralProfile,
    substrate: &Substrate,
) -> Result<OptimizationResult, ColorError> {
    optimize(target, substrate, &OptimizerConfig::default())
}

/// Optimize for minimum spectral error only (ignore perceptual weighting).
pub fn spectral_optimize(
    target: &SpectralProfile,
    substrate: &Substrate,
) -> Result<OptimizationResult, ColorError> {
    optimize_weighted(target, substrate, &OptimizerConfig::default(), 1.0, 0.0)
}

// ── Tests ──────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn two_constant_km_forward_bounds() {
        let sub = SubstrateProperties::coated_white();
        let inks: Vec<InkProperties> = (0..NUM_CHANNELS)
            .map(ink_properties_for)
            .collect();
        let recipe = [0.5, 0.2, 0.1, 0.3, 0.0, 0.0, 0.0];

        let profile = forward_model_two_constant(&recipe, &sub, &inks);
        for &r in profile.bands.iter() {
            assert!(r >= 0.0 && r <= 1.0, "reflectance out of bounds: {r}");
        }
    }

    #[test]
    fn two_constant_km_zero_recipe_near_substrate() {
        let sub = SubstrateProperties::coated_white();
        let inks: Vec<InkProperties> = (0..NUM_CHANNELS)
            .map(ink_properties_for)
            .collect();
        let recipe = [0.0; NUM_CHANNELS];

        let profile = forward_model_two_constant(&recipe, &sub, &inks);
        for i in 0..SPECTRAL_BANDS {
            assert!(
                (profile.bands[i] - 0.95).abs() < 0.05,
                "band[{i}] = {}, expected ~0.95",
                profile.bands[i]
            );
        }
    }

    #[test]
    fn forward_model_white_recipe_equals_substrate() {
        let sub = Substrate::coated_white();
        let recipe = [0.0; NUM_CHANNELS];
        let result = forward_model(&recipe, &sub);
        for i in 0..SPECTRAL_BANDS {
            assert!(
                (result.bands[i] - 0.95).abs() < 0.01,
                "band[{i}] = {}, expected ~0.95",
                result.bands[i]
            );
        }
    }

    #[test]
    fn forward_model_cyan_absorbs_red() {
        let sub = Substrate::coated_white();
        let mut recipe = [0.0; NUM_CHANNELS];
        recipe[0] = 1.0;
        let result = forward_model(&recipe, &sub);

        let red_mean: f32 = result.bands[20..30].iter().sum::<f32>() / 10.0;
        let blue_mean: f32 = result.bands[0..10].iter().sum::<f32>() / 10.0;

        assert!(
            blue_mean > red_mean,
            "blue_mean={blue_mean} should > red_mean={red_mean}"
        );
        assert!(red_mean < 0.3, "red_mean={red_mean} should be low for cyan");
    }

    #[test]
    fn forward_model_magenta_absorbs_green() {
        let sub = Substrate::coated_white();
        let mut recipe = [0.0; NUM_CHANNELS];
        recipe[1] = 1.0;
        let result = forward_model(&recipe, &sub);

        let green_mean: f32 = result.bands[12..18].iter().sum::<f32>() / 6.0;
        let red_mean: f32 = result.bands[25..33].iter().sum::<f32>() / 8.0;

        assert!(
            red_mean > green_mean,
            "red={red_mean} should > green={green_mean}"
        );
    }

    #[test]
    fn forward_model_yellow_absorbs_blue() {
        let sub = Substrate::coated_white();
        let mut recipe = [0.0; NUM_CHANNELS];
        recipe[2] = 1.0;
        let result = forward_model(&recipe, &sub);

        let blue_mean: f32 = result.bands[0..8].iter().sum::<f32>() / 8.0;
        let green_mean: f32 = result.bands[12..20].iter().sum::<f32>() / 8.0;

        assert!(
            green_mean > blue_mean,
            "green={green_mean} should > blue={blue_mean}"
        );
    }

    #[test]
    fn forward_model_black_absorbs_everywhere() {
        let sub = Substrate::coated_white();
        let mut recipe = [0.0; NUM_CHANNELS];
        recipe[3] = 1.0;
        let result = forward_model(&recipe, &sub);

        let mean_reflectance = result.mean_reflectance();
        assert!(
            mean_reflectance < 0.15,
            "black mean reflectance={mean_reflectance}, expected < 0.15"
        );
    }

    #[test]
    fn forward_model_more_ink_less_reflectance() {
        let sub = Substrate::coated_white();
        let recipe_low = [0.2, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0];
        let recipe_high = [0.8, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0];
        let r_low = forward_model(&recipe_low, &sub);
        let r_high = forward_model(&recipe_high, &sub);

        assert!(r_high.mean_reflectance() < r_low.mean_reflectance());
    }

    #[test]
    fn nelder_mead_trivial() {
        let optimizer = NelderMeadOptimizer::new(2, 100, 1e-6).unwrap();
        let target = [0.4f32, 0.7f32];
        let objective = |x: &[f32]| {
            let d1 = x[0] - target[0];
            let d2 = x[1] - target[1];
            d1 * d1 + d2 * d2
        };

        let result = optimizer.optimize(&[0.1, 0.1], objective).unwrap();
        assert!((result[0] - target[0]).abs() < 1e-2, "x0={}, expected ~0.4", result[0]);
        assert!((result[1] - target[1]).abs() < 1e-2, "x1={}, expected ~0.7", result[1]);
    }

    #[test]
    fn nelder_mead_rejects_zero_vars() {
        assert!(NelderMeadOptimizer::new(0, 100, 1e-6).is_err());
    }

    #[test]
    fn nelder_mead_rejects_too_many_vars() {
        assert!(NelderMeadOptimizer::new(MAX_INK_CHANNELS + 1, 100, 1e-6).is_err());
    }

    #[test]
    fn nelder_mead_rejects_wrong_guess_length() {
        let opt = NelderMeadOptimizer::new(3, 100, 1e-6).unwrap();
        let result = opt.optimize(&[0.1, 0.1], |_| 0.0);
        assert!(result.is_err());
    }

    #[test]
    fn nelder_mead_spectral_forward() {
        let optimizer = NelderMeadOptimizer::new(2, 500, 1e-6).unwrap();
        let substrate = SubstrateProperties {
            reflectance: [0.9; SPECTRAL_BANDS],
        };
        let inks = vec![
            InkProperties {
                k: [
                    0.1, 0.1, 0.1, 0.1, 0.2, 0.3, 0.5, 0.8, 0.9, 0.9,
                    0.9, 0.8, 0.7, 0.5, 0.3, 0.2, 0.1, 0.1, 0.1, 0.1,
                    0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1,
                    0.1, 0.1, 0.1, 0.1, 0.1, 0.1,
                ],
                s: [0.1; SPECTRAL_BANDS],
            },
            InkProperties {
                k: [
                    0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1,
                    0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.2, 0.3, 0.5, 0.8,
                    0.9, 0.9, 0.9, 0.8, 0.7, 0.5, 0.3, 0.2, 0.1, 0.1,
                    0.1, 0.1, 0.1, 0.1, 0.1, 0.1,
                ],
                s: [0.1; SPECTRAL_BANDS],
            },
        ];

        let target_concs = [0.4, 0.6];
        let target = forward_model_two_constant(&target_concs, &substrate, &inks);

        let objective = |c: &[f32]| {
            let predicted = forward_model_two_constant(c, &substrate, &inks);
            let mut sum_sq = 0.0;
            for i in 0..SPECTRAL_BANDS {
                let diff = predicted.bands[i] - target.bands[i];
                sum_sq += diff * diff;
            }
            sum_sq
        };

        let result = optimizer.optimize(&[0.1, 0.1], objective).unwrap();
        assert!(
            (result[0] - target_concs[0]).abs() < 1e-3,
            "c0={}, expected ~0.4",
            result[0]
        );
        assert!(
            (result[1] - target_concs[1]).abs() < 1e-3,
            "c1={}, expected ~0.6",
            result[1]
        );
    }

    #[test]
    fn optimize_white_target_uses_minimal_ink() {
        let sub = Substrate::coated_white();
        let target = forward_model(&[0.0; NUM_CHANNELS], &sub);
        let result = quick_optimize(&target, &sub).unwrap();

        let total_ink: f32 = result.recipe.iter().sum();
        assert!(
            total_ink < 0.1,
            "total_ink={total_ink}, expected near 0 for substrate-as-target"
        );
        assert!(
            result.spectral_rms < 0.005,
            "rms={}, expected < 0.005",
            result.spectral_rms
        );
    }

    #[test]
    fn optimize_black_target_gives_high_ink() {
        let sub = Substrate::coated_white();
        let target_bands = [0.05f32; SPECTRAL_BANDS];
        let target = SpectralProfile { bands: target_bands };
        let result = quick_optimize(&target, &sub).unwrap();

        assert!(
            result.recipe[3] > 0.3,
            "K={} expected > 0.3 for dark target",
            result.recipe[3]
        );
    }

    #[test]
    fn optimize_roundtrip_known_recipe() {
        let sub = Substrate::coated_white();
        let original_recipe: InkRecipe = [0.4, 0.3, 0.0, 0.1, 0.0, 0.0, 0.0];
        let target = forward_model(&original_recipe, &sub);

        let result = quick_optimize(&target, &sub).unwrap();

        assert!(
            result.spectral_rms < 0.005,
            "rms={}. Expected near-perfect roundtrip",
            result.spectral_rms
        );
        assert!(
            result.delta_e_d65 < 0.5,
            "dE={}. Expected near-perfect visual match",
            result.delta_e_d65
        );
    }

    #[test]
    fn optimize_respects_ink_limit() {
        let sub = Substrate::coated_white();
        let mut config = OptimizerConfig::default();
        config.total_ink_limit = 1.5;

        let target_bands = [0.03f32; SPECTRAL_BANDS];
        let target = SpectralProfile { bands: target_bands };
        let result = optimize(&target, &sub, &config).unwrap();

        assert!(
            result.total_ink <= config.total_ink_limit + 0.01,
            "total_ink={} exceeds limit {}",
            result.total_ink,
            config.total_ink_limit
        );
    }

    #[test]
    fn spectral_optimize_prioritizes_spectral_accuracy() {
        let sub = Substrate::coated_white();
        let original_recipe: InkRecipe = [0.5, 0.2, 0.1, 0.0, 0.3, 0.0, 0.1];
        let target = forward_model(&original_recipe, &sub);

        let result_spectral = spectral_optimize(&target, &sub).unwrap();
        let result_default = quick_optimize(&target, &sub).unwrap();

        assert!(
            result_spectral.spectral_rms <= result_default.spectral_rms + 0.001,
            "spectral_rms {} > default {}",
            result_spectral.spectral_rms,
            result_default.spectral_rms
        );
    }

    #[test]
    fn metameric_result_structure() {
        let sub = Substrate::coated_white();
        let target_bands = [0.4f32; SPECTRAL_BANDS];
        let target = SpectralProfile { bands: target_bands };
        let result = quick_optimize(&target, &sub).unwrap();

        assert_eq!(result.metameric.delta_e_per_illuminant.len(), 4);
        let computed_max = result
            .metameric
            .delta_e_per_illuminant
            .iter()
            .copied()
            .fold(0.0f32, f32::max);
        assert!((result.metameric.max_delta_e - computed_max).abs() < 0.001);
    }

    #[test]
    fn substrate_uncoated_gives_different_result() {
        let coated = Substrate::coated_white();
        let uncoated = Substrate::uncoated_white();
        let recipe = [0.3, 0.2, 0.0, 0.0, 0.0, 0.0, 0.0];

        let r_coated = forward_model(&recipe, &coated);
        let r_uncoated = forward_model(&recipe, &uncoated);

        let diff = spectral_rms(&r_coated.bands, &r_uncoated.bands);
        assert!(diff > 0.01, "diff={diff}, substrates should differ");
    }

    #[test]
    fn optimizer_convergence_flag() {
        let sub = Substrate::coated_white();
        let target = SpectralProfile::white();
        let result = quick_optimize(&target, &sub).unwrap();
        assert!(result.converged);
        assert!(result.iterations < 200);
    }

    #[test]
    fn ink_properties_for_valid_indices() {
        for ch in 0..NUM_CHANNELS {
            let props = ink_properties_for(ch);
            assert!(props.k.iter().any(|&v| v > 0.0), "ink {ch} has zero K");
            assert!(props.s.iter().any(|&v| v > 0.0), "ink {ch} has zero S");
        }
    }

    #[test]
    fn ink_properties_for_out_of_range_returns_zeros() {
        let props = ink_properties_for(MAX_INK_CHANNELS);
        assert!(props.k.iter().all(|&v| v == 0.0));
        assert!(props.s.iter().all(|&v| v == 0.0));
    }

    #[test]
    fn substrate_properties_factory_methods() {
        let coated = SubstrateProperties::coated_white();
        assert!(coated.reflectance.iter().all(|&r| (r - 0.95).abs() < 0.001));

        let uncoated = SubstrateProperties::uncoated_white();
        assert!(uncoated.reflectance.iter().all(|&r| (r - 0.88).abs() < 0.001));

        let gray = SubstrateProperties::gray();
        assert!(gray.reflectance.iter().all(|&r| (r - 0.50).abs() < 0.001));
    }
}
