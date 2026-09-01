//! `profile_optimizer` — Prescriptive profile-optimization matrix.
//!
//! Theory 6: when an artwork file is dropped into Titan, the vision engine
//! computes an optimized execution plan that pre-builds the screening and ink
//! decisions for the native C++ `titanrippen` render stage. The plan is encoded
//! as a lightweight, serializable metadata payload that overrides default VSDT
//! drop tables, halftone selection, pass count, and UV cure lamp delay before
//! rasterization begins.
//!
//! The matrix normalizes four detection outcomes into concrete recommendations:
//!
//! | Detected feature          | Analysis                                     | Recommendation             |
//! |---------------------------|----------------------------------------------|----------------------------|
//! | Out-of-gamut vectors      | Lab exceeds target ICC boundary              | Perceptual manifold clip   |
//! |                          |                                              |  along titancolor geodesics|
//! | High ink saturation (TAC) | TAC > 280%                                   | Escalate pass count, adjust|
//! |                          |                                              |  UV cure lamp delay        |
//! | Metallic / gloss elements | Specular highlight regions detected          | Synthesize spot-white or   |
//! |                          |                                              |  varnish highlight mask    |
//! | Fine sharp edges          | High spatial frequency vector boundaries     | Adjust ink-edge boundary   |
//! |                          |                                              |  choke in titanrippen      |
//!
//! Where a perceptual clipping step is recommended, the optimizer reports it to
//! the caller so the actual geodesic clip can be applied via titancolor's
//! [GeodesicIntegrator] / [RiemannianMetric] (constructed here only for the
//! proposal; the heavy manifold math lives in titancolor).

use serde::{Deserialize, Serialize};

// ─── Detection evidence (input) ───────────────────────────────────────────────

/// Maximum reasonable total area coverage used as the TAC escalation threshold.
pub const DEFAULT_TAC_THRESHOLD: f64 = 280.0;

/// A single detected artwork feature feeding the optimizer matrix.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DetectedArtworkFeature {
    /// Human / machine label describing the feature class.
    pub label: String,
    /// Estimated TAC from the artwork (0..=some large %).
    pub total_area_coverage_percent: f64,
    /// Whether any Lab sample appears to exceed the target ICC boundary.
    pub out_of_gamut: bool,
    /// Whether specular / metallic highlight regions were found.
    pub has_specular_highlights: bool,
    /// Whether fine, high-spatial-frequency edges were detected.
    pub has_fine_sharp_edges: bool,
}

// ─── Output recommendations ──────────────────────────────────────────────────

/// Screening-technology decision emitted to titanrippen.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum ScreenMode {
    /// 1-bit blue-noise FM for continuous-tone / photographic zones.
    BlueNoiseFm,
    /// Hybrid AM/FM for solid vector fills and sharp edges.
    HybridAmFm,
    /// Poisson-disk electrostatic (Theory 3) for isotropic coverage.
    PoissonElectrostatic,
}

impl ScreenMode {
    /// Maps to titanrippen's `ScreenKind` integer case.
    #[must_use]
    pub const fn titanrippen_kind(&self) -> u8 {
        match self {
            // ScreenKind::BlueNoise = 1, XmHybrid = 3, PoissonElectrostatic = 5.
            ScreenMode::BlueNoiseFm => 1,
            ScreenMode::HybridAmFm => 3,
            ScreenMode::PoissonElectrostatic => 5,
        }
    }
}

/// Deconvolution / perceptual-clipping guidance (consumed by titancolor).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum ClipMode {
    None,
    /// Clip out-of-gamut colors along a Riemannian geodesic through Lab space.
    GeodesicPerceptual,
}

/// The complete prescriptive execution plan.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RenderPlan {
    pub screen_mode: ScreenMode,
    pub pass_count: u32,
    pub uv_cure_delay_ms: u32,
    pub clip_mode: ClipMode,
    pub synthesize_spot_white: bool,
    pub synthesize_varnish: bool,
    pub ink_edge_choke_px: u32,
    /// Human-readable rationale for the recommendation.
    pub rationale: Vec<String>,
}

impl RenderPlan {
    /// Produces a compact metadata payload for the titanrippen bridge layer.
    #[must_use]
    pub fn to_metadata_json(&self) -> String {
        // Minimal, stable JSON assembled by hand (no serde_json dep needed).
        let clips = match self.clip_mode {
            ClipMode::None => "\"none\"",
            ClipMode::GeodesicPerceptual => "\"geodesic\"",
        };
        format!(
            "{{\"screenKind\":{},\"passCount\":{},\"uvCureDelayMs\":{},\
             \"clipMode\":{},\"spotWhite\":{},\"varnish\":{},\"edgeChokePx\":{}}}",
            self.screen_mode.titanrippen_kind(),
            self.pass_count,
            self.uv_cure_delay_ms,
            clips,
            self.synthesize_spot_white,
            self.synthesize_varnish,
            self.ink_edge_choke_px,
        )
    }
}

/// Prescriptive profile-optimization matrix engine.
#[derive(Debug, Clone, Copy)]
pub struct ProfileOptimizer {
    pub tac_threshold_percent: f64,
    pub baseline_pass_count: u32,
    pub uv_cure_delay_baseline_ms: u32,
}

impl Default for ProfileOptimizer {
    fn default() -> Self {
        Self {
            tac_threshold_percent: DEFAULT_TAC_THRESHOLD,
            baseline_pass_count: 6,
            uv_cure_delay_baseline_ms: 120,
        }
    }
}

impl ProfileOptimizer {
    pub fn new(
        tac_threshold_percent: f64,
        baseline_pass_count: u32,
        uv_cure_delay_baseline_ms: u32,
    ) -> Self {
        Self {
            tac_threshold_percent,
            baseline_pass_count,
            uv_cure_delay_baseline_ms,
        }
    }

    /// Evaluates the optimization matrix over a set of detected features and
    /// returns the recommended `RenderPlan` (plus rationale).
    pub fn optimize(&self, features: &[DetectedArtworkFeature]) -> RenderPlan {
        let mut screen_mode = ScreenMode::PoissonElectrostatic;
        let mut pass_count = self.baseline_pass_count;
        let mut uv_cure_delay_ms = self.uv_cure_delay_baseline_ms;
        let mut clip_mode = ClipMode::None;
        let mut synthesize_spot_white = false;
        let mut synthesize_varnish = false;
        let mut ink_edge_choke_px = 2;
        let mut rationale: Vec<String> = Vec::new();

        let max_tac = features
            .iter()
            .map(|f| f.total_area_coverage_percent)
            .fold(0.0, f64::max);
        let any_out_of_gamut = features.iter().any(|f| f.out_of_gamut);
        let any_specular = features.iter().any(|f| f.has_specular_highlights);
        let any_sharp_edges = features.iter().any(|f| f.has_fine_sharp_edges);
        let any_ct = features
            .iter()
            .any(|f| f.total_area_coverage_percent < 100.0);

        // Continuous-tone areas with moderate coverage -> FM; flat art eats AM.
        if any_ct && !any_sharp_edges {
            screen_mode = ScreenMode::BlueNoiseFm;
            rationale.push("continuous-tone zones detected; 1-bit blue-noise FM".into());
        } else if any_sharp_edges {
            screen_mode = ScreenMode::HybridAmFm;
            rationale.push("fine sharp edges detected; hybrid AM/FM for edge density".into());
        }

        // Out-of-gamut -> perceptual manifold clipping along titancolor geodesic.
        if any_out_of_gamut {
            clip_mode = ClipMode::GeodesicPerceptual;
            rationale.push("out-of-gamut vectors; clip along titancolor Lab geodesic".into());
        }

        // High TAC -> escalate pass count + lengthen UV cure delay.
        if max_tac > self.tac_threshold_percent {
            pass_count += 2;
            uv_cure_delay_ms += 40;
            rationale.push(format!(
                "TAC {:.0}% > {:.0}%; pass count {pass_count}, cure delay {uv_cure_delay_ms} ms",
                max_tac, self.tac_threshold_percent
            ));
        }

        // Metallic / gloss -> spot-white or varnish highlight mask.
        if any_specular {
            synthesize_spot_white = !any_sharp_edges;
            synthesize_varnish = true;
            rationale.push("specular highlight regions; synthesize spot/varnish mask".into());
        }

        // Fine sharp edges -> tighten titanrippen ink-edge boundary choke.
        if any_sharp_edges {
            ink_edge_choke_px = 3;
            rationale.push("fine edges; tighten titanrippen edge choke to 3 px".into());
        }

        RenderPlan {
            screen_mode,
            pass_count,
            uv_cure_delay_ms,
            clip_mode,
            synthesize_spot_white,
            synthesize_varnish,
            ink_edge_choke_px,
            rationale,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn feature(
        label: &str,
        tac: f64,
        gamut: bool,
        spec: bool,
        sharp: bool,
    ) -> DetectedArtworkFeature {
        DetectedArtworkFeature {
            label: label.to_string(),
            total_area_coverage_percent: tac,
            out_of_gamut: gamut,
            has_specular_highlights: spec,
            has_fine_sharp_edges: sharp,
        }
    }

    #[test]
    fn high_tac_escalates_pass_and_cure() {
        let opt = ProfileOptimizer::default();
        let plan = opt.optimize(&[feature("t1", 320.0, false, false, false)]);
        assert!(plan.pass_count >= opt.baseline_pass_count + 2);
        assert!(plan.uv_cure_delay_ms > opt.uv_cure_delay_baseline_ms);
        assert!(plan.rationale.iter().any(|s| s.contains("TAC")));
    }

    #[test]
    fn out_of_gamut_selects_geodesic_clip() {
        let opt = ProfileOptimizer::default();
        let plan = opt.optimize(&[feature("v1", 90.0, true, false, false)]);
        assert_eq!(plan.clip_mode, ClipMode::GeodesicPerceptual);
    }

    #[test]
    fn specular_synthesizes_spot_white_and_varnish() {
        let opt = ProfileOptimizer::default();
        let plan = opt.optimize(&[feature("logo", 120.0, false, true, false)]);
        assert!(plan.synthesize_varnish);
        assert!(plan.synthesize_spot_white);
    }

    #[test]
    fn sharp_edges_tighten_choke() {
        let opt = ProfileOptimizer::default();
        let plan = opt.optimize(&[feature("text", 140.0, false, false, true)]);
        assert_eq!(plan.ink_edge_choke_px, 3);
        assert_eq!(plan.screen_mode, ScreenMode::HybridAmFm);
    }

    #[test]
    fn metadata_json_encodes_plan() {
        let opt = ProfileOptimizer::default();
        let plan = opt.optimize(&[feature("a", 300.0, true, true, true)]);
        let json = plan.to_metadata_json();
        assert!(json.contains("\"screenKind\":3"));
        assert!(json.contains("\"clipMode\":\"geodesic\""));
        assert!(json.contains("\"varnish\":true"));
    }
}
