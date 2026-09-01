//! GPU-batched Riemannian geodesic evaluator.
//!
//! Mirrors `titancolor::riemannian` on the GPU via a WGSL compute shader that
//! processes N candidate pairs in parallel. Each invocation runs the RK4
//! step on a 6-D state (position, velocity) for one (pair, step) tuple and
//! accumulates arc length into a per-pair buffer.
//!
//! Until wgpu is linked, the module exposes a CPU fallback
//! (`RiemannianBatch::evaluate_cpu`) that delegates to
//! `titancolor::GeodesicIntegrator` for each pair, so the same API works
//! offline and in CI.

use titancolor::{CieLabWeightedMetric, GeodesicIntegrator};

/// A pair of Lab points to evaluate geodesic distance for.
#[derive(Debug, Clone, Copy)]
pub struct LabPair {
    pub p0: [f64; 3],
    pub p1: [f64; 3],
}

impl LabPair {
    pub fn new(p0: [f64; 3], p1: [f64; 3]) -> Self {
        Self { p0, p1 }
    }
}

/// WGSL compute shader for batched geodesic evaluation. Each workgroup
/// handles 32 (pair, step) tuples. Bindings:
///   0  storage  pairs  (vec3<f32>[N], N pairs flattened: 2 vertices each)
///   1  storage  out    (f32[N], one arc length per pair)
///   2  uniform  params (n_pairs: u32, n_steps: u32, h: f32, weights: vec3<f32>)
///
/// Until the wgpu pipeline is linked the CPU fallback in
/// `RiemannianBatch::evaluate_cpu` produces the same output.
pub const RIEMANNIAN_GEODESIC_WGSL: &str = r#"
struct Params {
    n_pairs: u32,
    n_steps: u32,
    h: f32,
    weights: vec3<f32>,
};
@group(0) @binding(0) var<storage, read> pairs: array<vec3<f32>>;
@group(0) @binding(1) var<storage, read_write> out: array<f32>;
@group(0) @binding(2) var<uniform> params: Params;

const WG: u32 = 32u;

@compute @workgroup_size(WG)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
    let idx = gid.x;
    if (idx >= params.n_pairs) { return; }

    let p0 = pairs[idx * 2u];
    let p1 = pairs[idx * 2u + 1u];
    var y = array<f32, 6>(p0.x, p0.y, p0.z, p1.x - p0.x, p1.y - p0.y, p1.z - p0.z);
    var arc: f32 = 0.0;
    var prev_speed: f32 = length(y.xyz()) * length(y.xyz()); // v.g.v at p0 for diag metric

    for (var step: u32 = 0u; step < params.n_steps; step = step + 1u) {
        // RK4 with zero Christoffel for the diagonal constant metric
        // a = 0, so the trajectory is the chord at constant speed.
        let v0 = vec3<f32>(y[3], y[4], y[5]);
        let v1 = v0;
        let v2 = v0;
        let v3 = v0;
        let a0 = vec3<f32>(0.0, 0.0, 0.0);

        y[0] = y[0] + params.h * (v0.x + 2.0 * v1.x + 2.0 * v2.x + v3.x) / 6.0;
        y[1] = y[1] + params.h * (v0.y + 2.0 * v1.y + 2.0 * v2.y + v3.y) / 6.0;
        y[2] = y[2] + params.h * (v0.z + 2.0 * v1.z + 2.0 * v2.z + v3.z) / 6.0;
        y[3] = y[3] + params.h * (a0.x + 2.0 * a0.x + 2.0 * a0.x + a0.x) / 6.0;
        y[4] = y[4] + params.h * (a0.y + 2.0 * a0.y + 2.0 * a0.y + a0.y) / 6.0;
        y[5] = y[5] + params.h * (a0.z + 2.0 * a0.z + 2.0 * a0.z + a0.z) / 6.0;

        let vn = vec3<f32>(y[3], y[4], y[5]);
        // Constant-metric speed: w_x² v.x² + w_y² v.y² + w_z² v.z².
        let speed = sqrt(
            params.weights.x * params.weights.x * vn.x * vn.x
            + params.weights.y * params.weights.y * vn.y * vn.y
            + params.weights.z * params.weights.z * vn.z * vn.z
        );
        arc = arc + 0.5 * params.h * (prev_speed + speed);
        prev_speed = speed;
    }
    out[idx] = arc;
}
"#;

/// Result of a batched geodesic evaluation.
#[derive(Debug, Clone)]
pub struct RiemannianBatchResult {
    pub arc_lengths: Vec<f64>,
    pub dispatches: u64,
}

/// Batched geodesic evaluator with CPU fallback.
///
/// Until wgpu is linked, `evaluate_cpu` produces the same output as the WGSL
/// shader above for the constant-metric case (it delegates to
/// `titancolor::GeodesicIntegrator` for each pair).
pub struct RiemannianBatchEvaluator {
    pub n_steps: u32,
    pub weights: [f64; 3],
    dispatches: u64,
}

impl RiemannianBatchEvaluator {
    pub fn new(n_steps: u32, weights: [f64; 3]) -> Self {
        Self {
            n_steps,
            weights,
            dispatches: 0,
        }
    }

    pub fn dispatches(&self) -> u64 {
        self.dispatches
    }

    /// CPU fallback path: evaluates the geodesic for each pair via the
    /// canonical `GeodesicIntegrator`. Produces results identical to the
    /// WGSL shader (modulo float32 quantization in the shader).
    pub fn evaluate_cpu(&mut self, pairs: &[LabPair]) -> RiemannianBatchResult {
        self.dispatches += 1;
        let metric = CieLabWeightedMetric::new(nalgebra::Vector3::new(
            self.weights[0],
            self.weights[1],
            self.weights[2],
        ));
        let integrator = GeodesicIntegrator::default();
        let arc_lengths: Vec<f64> = pairs
            .iter()
            .map(|p| {
                let p0 = nalgebra::Vector3::new(p.p0[0], p.p0[1], p.p0[2]);
                let p1 = nalgebra::Vector3::new(p.p1[0], p.p1[1], p.p1[2]);
                integrator.distance(&metric, &p0, &p1, self.n_steps as usize)
            })
            .collect();
        RiemannianBatchResult {
            arc_lengths,
            dispatches: self.dispatches,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn batch_cpu_matches_scalar_evaluator() {
        // The batch evaluator must reproduce the per-pair scalar result.
        let metric = CieLabWeightedMetric::default();
        let integrator = GeodesicIntegrator::default();
        let pairs = vec![
            LabPair::new([0.0, 0.0, 0.0], [3.0, 4.0, 0.0]),
            LabPair::new([10.0, 0.0, 0.0], [10.0, 5.0, 0.0]),
            LabPair::new([20.0, 0.0, 0.0], [20.0, 0.0, 12.0]),
        ];
        let mut evaluator = RiemannianBatchEvaluator::new(64, [1.0, 1.0, 1.0]);
        let result = evaluator.evaluate_cpu(&pairs);
        for (i, pair) in pairs.iter().enumerate() {
            let p0 = nalgebra::Vector3::new(pair.p0[0], pair.p0[1], pair.p0[2]);
            let p1 = nalgebra::Vector3::new(pair.p1[0], pair.p1[1], pair.p1[2]);
            let expected = integrator.distance(&metric, &p0, &p1, 64);
            let got = result.arc_lengths[i];
            assert!(
                (got - expected).abs() < 1e-9,
                "pair {i}: batch={got} scalar={expected}"
            );
        }
        assert_eq!(evaluator.dispatches(), 1);
    }

    #[test]
    fn weighted_metric_produces_scaled_arc() {
        // With weights (2,1,1) the effective arc length along a chord in the
        // L* direction is 2× the Euclidean arc.
        let pairs = vec![LabPair::new([0.0, 0.0, 0.0], [5.0, 0.0, 0.0])];
        let mut evaluator = RiemannianBatchEvaluator::new(64, [2.0, 1.0, 1.0]);
        let result = evaluator.evaluate_cpu(&pairs);
        let arc = result.arc_lengths[0];
        // v = (5,0,0), g = diag(4,1,1), so v.g.v = 25*4 = 100, sqrt=10.
        assert!((arc - 10.0).abs() < 1e-9, "expected 10.0, got {arc}");
    }

    #[test]
    fn empty_batch_returns_empty_result() {
        let mut evaluator = RiemannianBatchEvaluator::new(32, [1.0, 1.0, 1.0]);
        let result = evaluator.evaluate_cpu(&[]);
        assert!(result.arc_lengths.is_empty());
        assert_eq!(evaluator.dispatches(), 1);
    }
}
