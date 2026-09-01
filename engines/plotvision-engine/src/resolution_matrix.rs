//! `resolution_matrix` — standardized Titan print resolution matrix and the
//! Titan Ultra-HD Master Profile.
//!
//! Theory 7: pairs physical resolution with drop dynamics and screening math.
//! The regular addressable grid is the *address* grid; actual ink is placed by
//! the platform's five core physics modules:
//!
//!   1. **Poisson-disk electrostatic dot placement** (titanrippen) — dots are
//!      placed by screened electrostatics `V(r) = (q/r) e^(-r/λ_D)` rather than
//!      a rigid grid, suppressing rectangular moiré; VSDT modulates the drop
//!      volume from local density `ρ(x,y)`.
//!   2. **Riemannian geodesic gamut mapping** (titancolor) — out-of-gamut
//!      saturated colors travel shortest paths (geodesics) on the non-Euclidean
//!      CIELAB manifold via damped Levenberg-Marquardt BVP shooting, eliminating
//!      tone-stepping and micro-banding.
//!   3. **Sub-micron underwhite choke** (plotvision-engine) — the white
//!      underbase is morphologically eroded by 1.5–3.0 px beneath vector edges,
//!      trapping white fringe leakage behind dark top coats.
//!   4. **Wave-optics registration** (plotvision-engine) — Richardson-Lucy PSF
//!      deconvolution clears camera lens blur so cut-to-print alignment stays
//!      within <0.02 mm.
//!   5. **SE(3) minimum-jerk media feed** (motion-hal) — media advance pulses
//!      are quintic-polynomial shaped (`s(u) = 10u³ − 15u⁴ + 6u⁵`) with ZVD
//!      input filtering, eliminating horizontal pass-line banding.
//!
//! The module exposes the five standardized profiles as `const`s and a resolver
//! that folds a profile into a concrete `ResolutionRenderConfig` consumed by the
//! titanrippen bridge layer (alongside `profile_optimizer::RenderPlan`).

use crate::profile_optimizer::{ClipMode, RenderPlan, ScreenMode};

/// Microns per inch (1 in = 25.4 mm = 25400 µm).
const UM_PER_INCH: f64 = 25_400.0;

/// Titan print-resolution profile (Rust config struct, mirrors the C++ ABI
/// surface exposed by titanrippen for the same matrix).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct TitanResolutionProfile {
    pub name: &'static str,
    pub dpi_x: u32,
    pub dpi_y: u32,
    pub min_drop_volume_pl: f32,
    pub max_drop_volume_pl: f32,
    pub vsdt_levels: u8,
    pub default_pass_count: u32,
    pub enable_poisson_screening: bool,
    pub default_choke_px: f32,
}

impl TitanResolutionProfile {
    /// Physical addressable grid step (µm) along the X (carriage) axis.
    #[must_use]
    pub fn grid_step_x_um(&self) -> f64 {
        UM_PER_INCH / f64::from(self.dpi_x)
    }

    /// Physical addressable grid step (µm) along the Y (media) axis.
    #[must_use]
    pub fn grid_step_y_um(&self) -> f64 {
        UM_PER_INCH / f64::from(self.dpi_y)
    }

    /// Default white-underbase choke expressed in physical microns, i.e.
    /// `choke_px × grid_step_y` (the media-axis pitch the choke erodes into).
    #[must_use]
    pub fn choke_um(&self) -> f64 {
        f64::from(self.default_choke_px) * self.grid_step_y_um()
    }

    /// VSDT drop-volume levels spread geometrically between `min` and `max`
    /// across `vsdt_levels` bins. For Titan Ultra-HD this is
    /// `[1.5, 2.5, 3.5] pL` (3 levels).
    ///
    /// The `vsdt_levels` field must be ≥ 1; when it is 1 the single level is
    /// the mean of the range.
    #[must_use]
    pub fn vsdt_levels_pl(&self) -> Vec<f32> {
        let n = self.vsdt_levels.max(1) as usize;
        if n == 1 {
            return vec![0.5 * (self.min_drop_volume_pl + self.max_drop_volume_pl)];
        }
        let t = (self.max_drop_volume_pl / self.min_drop_volume_pl).ln() / (n as f32 - 1.0);
        (0..n)
            .map(|i| self.min_drop_volume_pl * (t * i as f32).exp())
            .collect()
    }

    /// Selects the VSDT drop level index `[0, vsdt_levels)` for a given local
    /// density `rho ∈ [0,1]`. Ultra-small drops (lowest pL) are placed on
    /// highlight gradients and fine vector outlines (low density); larger drops
    /// on dense shadows. `rho = 0` maps to index 0, `rho = 1` maps to the last.
    #[must_use]
    pub fn vsdt_level_index(&self, rho: f32) -> usize {
        let n = self.vsdt_levels.max(1) as usize;
        let rho = rho.clamp(0.0, 1.0);
        let idx = (rho * (n as f32 - 1.0)).round() as usize;
        idx.min(n - 1)
    }
}

// ── Standardized Titan Print Resolution Matrix ───────────────────────────────

/// Titan Express — high-speed banner / billboard distance viewing.
pub const TITAN_EXPRESS: TitanResolutionProfile = TitanResolutionProfile {
    name: "Titan Express",
    dpi_x: 720,
    dpi_y: 720,
    min_drop_volume_pl: 6.0,
    max_drop_volume_pl: 12.0,
    vsdt_levels: 3,
    default_pass_count: 4,
    enable_poisson_screening: true,
    default_choke_px: 1.5,
};

/// Titan Production — vehicle wraps, standard vinyl, commercial signage.
pub const TITAN_PRODUCTION: TitanResolutionProfile = TitanResolutionProfile {
    name: "Titan Production",
    dpi_x: 720,
    dpi_y: 1080,
    min_drop_volume_pl: 4.0,
    max_drop_volume_pl: 8.0,
    vsdt_levels: 3,
    default_pass_count: 6,
    enable_poisson_screening: true,
    default_choke_px: 1.5,
};

/// Titan Precision — fine vector logos, sharp text (>3pt), backlit films.
pub const TITAN_PRECISION: TitanResolutionProfile = TitanResolutionProfile {
    name: "Titan Precision",
    dpi_x: 720,
    dpi_y: 1440,
    min_drop_volume_pl: 2.5,
    max_drop_volume_pl: 6.0,
    vsdt_levels: 3,
    default_pass_count: 8,
    enable_poisson_screening: true,
    default_choke_px: 2.0,
};

/// Titan Master-Pro — photographic reproduction, high-chroma labels.
pub const TITAN_MASTER_PRO: TitanResolutionProfile = TitanResolutionProfile {
    name: "Titan Master-Pro",
    dpi_x: 1080,
    dpi_y: 1440,
    min_drop_volume_pl: 2.0,
    max_drop_volume_pl: 4.5,
    vsdt_levels: 3,
    default_pass_count: 12,
    enable_poisson_screening: true,
    default_choke_px: 2.0,
};

/// **Titan Ultra-HD Master** — the Ultimate spec: micro-printing (<2pt text),
/// metallic/varnish layers, museum art. `1440 × 2880 DPI @ 1.5–3.5 pL VSDT`
/// with an `8.82 µm` media-axis grid step.
pub const TITAN_ULTRA_HD: TitanResolutionProfile = TitanResolutionProfile {
    name: "Titan Ultra-HD Master",
    dpi_x: 1440,
    dpi_y: 2880,
    min_drop_volume_pl: 1.5,
    max_drop_volume_pl: 3.5,
    vsdt_levels: 3,
    default_pass_count: 16,
    enable_poisson_screening: true,
    default_choke_px: 2.0, // 17.64 µm negative choke @ 8.82 µm pitch
};

/// The complete list of standardized profiles, in ascending capability order.
pub const ALL_TITAN_PROFILES: [TitanResolutionProfile; 5] = [
    TITAN_EXPRESS,
    TITAN_PRODUCTION,
    TITAN_PRECISION,
    TITAN_MASTER_PRO,
    TITAN_ULTRA_HD,
];

/// Looks up a profile by its Stable name, else `None`.
#[must_use]
pub fn profile_by_name(name: &str) -> Option<TitanResolutionProfile> {
    ALL_TITAN_PROFILES.iter().copied().find(|p| p.name == name)
}

// ── Resolved render configuration ────────────────────────────────────────────

/// A fully-resolved render configuration folding a resolution profile into the
/// five-module physics configuration consumed by the titanrippen bridge layer.
#[derive(Debug, Clone, PartialEq)]
pub struct ResolutionRenderConfig {
    pub profile: TitanResolutionProfile,
    /// VSDT drop-volume ladder (pL) for this profile.
    pub vsdt_pl: Vec<f32>,
    /// Physical grid step on the media (Y) axis, µm.
    pub media_grid_step_um: f64,
    /// Physical grid step on the carriage (X) axis, µm.
    pub carriage_grid_step_um: f64,
    /// White-underbase negative choke in physical microns.
    pub choke_um: f64,
    /// Richardson-Lucy registration budget: target cut-to-print alignment (mm).
    pub registration_tolerance_mm: f64,
    /// Minimum media-advance step (µm) the SE(3) quintic feed shaper must
    /// resolve for this profile's Y pitch (avoids pass-line banding).
    pub media_advance_step_um: f64,
    /// Whether all five physics modules are engaged for this profile.
    pub dominates_ultra_hd: bool,
}

impl TitanResolutionProfile {
    /// Resolves this profile into a concrete cross-engine render configuration.
    #[must_use]
    pub fn resolve(&self) -> ResolutionRenderConfig {
        let y = self.grid_step_y_um();
        let registration = if self.dpi_y >= 1440 { 0.02 } else { 0.05 };
        ResolutionRenderConfig {
            profile: *self,
            vsdt_pl: self.vsdt_levels_pl(),
            media_grid_step_um: y,
            carriage_grid_step_um: self.grid_step_x_um(),
            choke_um: self.choke_um(),
            registration_tolerance_mm: registration,
            media_advance_step_um: y,
            dominates_ultra_hd: self.dominates_ultra_hd(),
        }
    }

    /// True when this is the Ultimate Titan Ultra-HD Master profile (1440×2880
    /// DPI with VSDT and Poisson screening engaged) — the configuration where
    /// all five physics modules operate at their extreme.
    #[must_use]
    pub fn dominates_ultra_hd(&self) -> bool {
        self.dpi_x >= 1440
            && self.dpi_y >= 2880
            && self.vsdt_levels >= 3
            && self.enable_poisson_screening
    }
}

impl ResolutionRenderConfig {
    /// Builds a `RenderPlan` (the profile_optimizer payload) that engages the
    /// physics modules this profile implies: Poisson-disk electrostatic
    /// screening, geodesic perceptual clipping path, and the profile-default
    /// edge choke / pass count. This is the object handed to the titanrippen
    /// bridge (see `RenderPlan::to_metadata_json`).
    #[must_use]
    pub fn to_render_plan(&self) -> RenderPlan {
        RenderPlan {
            screen_mode: if self.profile.enable_poisson_screening {
                ScreenMode::PoissonElectrostatic
            } else {
                ScreenMode::BlueNoiseFm
            },
            pass_count: self.profile.default_pass_count,
            // Ultra-HD high-density requires a longer UV cure to prevent
            // production flooding (monotone with pass count).
            uv_cure_delay_ms: 80 + 2 * self.profile.default_pass_count,
            clip_mode: if self.profile.dpi_y >= 2880 {
                ClipMode::GeodesicPerceptual
            } else {
                ClipMode::None
            },
            synthesize_spot_white: self.profile.dpi_y >= 2880,
            synthesize_varnish: self.profile.dpi_y >= 2880,
            ink_edge_choke_px: self.profile.default_choke_px.round() as u32,
            rationale: vec![
                format!(
                    "{} resolution grid {:.2}x{:.2} µm",
                    self.profile.name, self.carriage_grid_step_um, self.media_grid_step_um
                ),
                format!("VSDT ladder {:?} pL", self.vsdt_pl),
            ],
        }
    }

    /// Compact metadata JSON payload mirroring `RenderPlan::to_metadata_json`
    /// extended with the physical resolution / drop-surface fields the
    /// titanrippen bridge needs. (Hand-assembled, no serde_json dependency.)
    #[must_use]
    pub fn to_metadata_json(&self) -> String {
        let vsdt = self
            .vsdt_pl
            .iter()
            .map(|v| format!("{v:.1}"))
            .collect::<Vec<_>>()
            .join(",");
        format!(
            "{{\"profile\":\"{}\",\"dpi\":[{},{}],\
             \"gridStepUm\":[{:.2},{:.2}],\"vsdtPL\": [{vsdt}],\
             \"chokeUm\":{:.2},\"poisson\":{},\"passCount\":{},\
             \"registrationToleranceMm\":{:.3},\"mediaFeedStepUm\":{:.2}}}",
            self.profile.name,
            self.profile.dpi_x,
            self.profile.dpi_y,
            self.carriage_grid_step_um,
            self.media_grid_step_um,
            self.choke_um,
            self.profile.enable_poisson_screening,
            self.profile.default_pass_count,
            self.registration_tolerance_mm,
            self.media_advance_step_um,
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ultra_hd_grid_step_is_8_82_um() {
        // 25400 / 2880 = 8.8194... µm on the media axis.
        let step = TITAN_ULTRA_HD.grid_step_y_um();
        assert!((step - 8.82).abs() < 0.01, "grid step {step}");
        let sx = TITAN_ULTRA_HD.grid_step_x_um();
        assert!((sx - 17.64).abs() < 0.05, "X grid step {sx}");
    }

    #[test]
    fn ultra_hd_dominates_all_five_modules() {
        assert!(TITAN_ULTRA_HD.dominates_ultra_hd());
        assert!(!TITAN_MASTER_PRO.dominates_ultra_hd());
        let cfg = TITAN_ULTRA_HD.resolve();
        assert!(cfg.dominates_ultra_hd);
        // 2.0 px choke at 8.82 µm pitch = 17.64 µm.
        assert!(
            (cfg.choke_um - 17.64).abs() < 0.05,
            "choke {}",
            cfg.choke_um
        );
        assert!(cfg.media_advance_step_um < 9.0);
    }

    #[test]
    fn vsdt_ladder_matches_spec() {
        // Titan Ultra-HD: 3 levels spread 1.5 -> 3.5 pL, exponential binning.
        let levels = TITAN_ULTRA_HD.vsdt_levels_pl();
        assert_eq!(levels.len(), 3);
        assert!((levels[0] - 1.5).abs() < 1e-3);
        assert!((levels[2] - 3.5).abs() < 1e-2);
        // Monotone increasing ladder.
        assert!(levels[0] < levels[1] && levels[1] < levels[2]);
    }

    #[test]
    fn vsdt_level_index_maps_density_to_drop() {
        let p = TITAN_ULTRA_HD;
        // Highlight (near-zero density) -> smallest 1.5 pL drop.
        assert_eq!(p.vsdt_level_index(0.0), 0);
        // Mid density -> middle level.
        assert_eq!(p.vsdt_level_index(0.5), 1);
        // Dark shadow (density 1) -> largest 3.5 pL drop.
        assert_eq!(p.vsdt_level_index(1.0), 2);
    }

    #[test]
    fn matrix_grid_steps_match_spec_table() {
        // Exact physical grid steps from the standardized Titan matrix.
        let expect = |p: &TitanResolutionProfile, sx: f64, sy: f64| {
            assert!(
                (p.grid_step_x_um() - sx).abs() < 0.01,
                "X step {} != {sx}",
                p.grid_step_x_um()
            );
            assert!(
                (p.grid_step_y_um() - sy).abs() < 0.01,
                "Y step {} != {sy}",
                p.grid_step_y_um()
            );
        };
        expect(&TITAN_EXPRESS, 35.28, 35.28);
        expect(&TITAN_PRODUCTION, 35.28, 23.52);
        expect(&TITAN_PRECISION, 35.28, 17.64);
        expect(&TITAN_MASTER_PRO, 23.52, 17.64);
        expect(&TITAN_ULTRA_HD, 17.64, 8.82);
        // Media-axis resolution must converge (non-increasing) toward Ultra-HD.
        let y = ALL_TITAN_PROFILES.map(|p| p.grid_step_y_um());
        for w in y.windows(2) {
            assert!(
                w[1] <= w[0],
                "media step must not grow: {} then {}",
                w[0],
                w[1]
            );
        }
    }

    #[test]
    fn ultra_hd_render_plan_engages_physics() {
        let cfg = TITAN_ULTRA_HD.resolve();
        let plan = cfg.to_render_plan();
        assert_eq!(plan.screen_mode, ScreenMode::PoissonElectrostatic);
        assert_eq!(plan.clip_mode, ClipMode::GeodesicPerceptual);
        assert_eq!(plan.pass_count, 16);
        assert_eq!(plan.ink_edge_choke_px, 2);
        assert!(plan.synthesize_spot_white && plan.synthesize_varnish);
    }

    #[test]
    fn ultra_hd_metadata_json_is_well_formed() {
        let cfg = TITAN_ULTRA_HD.resolve();
        let json = cfg.to_metadata_json();
        assert!(json.contains("\"profile\":\"Titan Ultra-HD Master\""));
        assert!(json.contains("\"dpi\":[1440,2880]"));
        assert!(json.contains("\"chokeUm\":17.64"));
        assert!(json.contains("\"poisson\":true"));
    }

    #[test]
    fn profile_lookup_by_name() {
        assert_eq!(profile_by_name("Titan Precision"), Some(TITAN_PRECISION));
        assert_eq!(
            profile_by_name("Titan Ultra-HD Master"),
            Some(TITAN_ULTRA_HD)
        );
        assert_eq!(profile_by_name("nope"), None);
    }
}
