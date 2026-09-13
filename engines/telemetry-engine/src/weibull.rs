//! Two-parameter Weibull lifetime distribution model.
//!
//! `WeibullParams { beta, eta }` models time-to-failure distributions where
//! `beta` is the shape (drives hazard behaviour) and `eta` is the
//! characteristic life. Also provides a deterministic maximum-likelihood
//! fitter over observed positive lifetimes.

use serde::{Deserialize, Serialize};

/// Two-parameter Weibull failure model.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct WeibullParams {
    /// Shape parameter. `beta < 1` ⇒ infant mortality, `beta > 1` ⇒ wear-out.
    pub beta: f64,
    /// Scale (characteristic life) — survival falls to `e^-1 ≈ 36.8 %` at `t = eta`.
    pub eta: f64,
}

impl WeibullParams {
    pub const fn new(beta: f64, eta: f64) -> Self {
        Self { beta, eta }
    }

    /// Cumulative failure probability `F(t) = P(T ≤ t)`.
    pub fn cdf(&self, t: f64) -> f64 {
        if t <= 0.0 {
            0.0
        } else {
            1.0 - self.survival(t)
        }
    }

    /// Survival probability `S(t) = P(T > t)`.
    pub fn survival(&self, t: f64) -> f64 {
        if t < 0.0 {
            1.0
        } else {
            (-(t / self.eta).powf(self.beta)).exp()
        }
    }

    /// Instantaneous hazard rate `h(t) = f(t) / S(t)`.
    pub fn hazard(&self, t: f64) -> f64 {
        if t < 0.0 {
            0.0
        } else {
            (self.beta / self.eta) * (t / self.eta).powf(self.beta - 1.0)
        }
    }

    /// Mean time between failures (`eta · Γ(1 + 1/β)`).
    pub fn mtbf(&self) -> f64 {
        self.eta * gamma(1.0 + 1.0 / self.beta)
    }

    /// Elapsed life at which reliability equals `q` where `q ∈ (0, 1]`.
    pub fn life_at_reliability(&self, q: f64) -> Option<f64> {
        if q <= 0.0 || q > 1.0 {
            return None;
        }
        Some(self.eta * (-q.ln()).powf(1.0 / self.beta))
    }

    /// Median life (`q = 0.5`).
    pub fn median_life(&self) -> f64 {
        self.life_at_reliability(0.5).unwrap_or(self.eta)
    }
}

/// Gamma function via the Lanczos approximation (used for the MTBF).
pub fn gamma(x: f64) -> f64 {
    const G: f64 = 7.0;
    const COEFFS: [f64; 9] = [
        0.999_999_999_999_81,
        676.520_368_121_885,
        -1_259.139_216_722_4,
        771.323_428_777_653,
        -176.615_029_162_14,
        12.507_343_278_687,
        -0.138_571_095_265_72,
        9.984_369_578_019_57e-6,
        1.505_632_735_149_31e-7,
    ];

    if x < 0.5 {
        std::f64::consts::PI / (std::f64::consts::PI * x).sin() / gamma(1.0 - x)
    } else {
        let x = x - 1.0;
        let mut a = COEFFS[0];
        for (i, &c) in COEFFS.iter().enumerate().skip(1) {
            a += c / (x + i as f64);
        }
        let t = x + G + 0.5;
        std::f64::consts::TAU.sqrt() * t.powf(x + 0.5) * (-t).exp() * a
    }
}

/// Maximum-likelihood fit of a two-parameter Weibull to positive lifetimes.
///
/// Solves the shape score equation
/// `1/β + mean(ln t) − Σ(tᵝ · ln t) / Σ tᵝ = 0`
/// with Newton-Raphson on the shape, then recovers
/// `η = (mean(tᵝ))^(1/β)`. Returns `None` when fewer than two strictly
/// positive samples are available or the solver diverges.
pub fn fit_weibull_mle(samples: &[f64]) -> Option<WeibullParams> {
    let positive: Vec<f64> = samples.iter().copied().filter(|t| *t > 0.0).collect();
    let n = positive.len();
    if n < 2 {
        return None;
    }

    let mean_ln = positive.iter().map(|t| t.ln()).sum::<f64>() / n as f64;

    let mut beta = 1.0;
    for _ in 0..100 {
        let sum_tb = positive.iter().map(|t| t.powf(beta)).sum::<f64>();
        let sum_tb_ln = positive.iter().map(|t| t.powf(beta) * t.ln()).sum::<f64>();
        if sum_tb <= 0.0 || !sum_tb.is_finite() {
            return None;
        }

        let score = 1.0 / beta + mean_ln - sum_tb_ln / sum_tb;
        let sum_tb_ln2 = positive
            .iter()
            .map(|t| t.powf(beta) * t.ln().powi(2))
            .sum::<f64>();
        let jacobian = -(sum_tb_ln2 * sum_tb - sum_tb_ln * sum_tb_ln) / (sum_tb * sum_tb)
            - 1.0 / (beta * beta);
        if jacobian.abs() < 1e-12 {
            break;
        }

        let next = beta - score / jacobian;
        if !next.is_finite() {
            break;
        }
        if (next - beta).abs() < 1e-10 {
            beta = next;
            break;
        }
        beta = next.clamp(0.01, 30.0);
    }

    if beta < 0.01 {
        return None;
    }

    let eta = (positive.iter().map(|t| t.powf(beta)).sum::<f64>() / n as f64).powf(1.0 / beta);
    if !eta.is_finite() || eta <= 0.0 {
        return None;
    }

    Some(WeibullParams { beta, eta })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn seeded_uniform(seed: u64, i: usize) -> f64 {
        let x = seed.wrapping_add(i as u64).wrapping_mul(2_650_443_589);
        let x = x ^ (x >> 13);
        let x = x.wrapping_mul(1_103_515_245);
        ((x >> 8) as f64 % 1_000_000.0) / 1_000_000.0
    }

    fn sample_weibull(params: &WeibullParams, seed: u64, n: usize) -> Vec<f64> {
        (0..n)
            .map(|i| {
                params.eta * (-(1.0 - seeded_uniform(seed, i) - 1e-9).ln()).powf(1.0 / params.beta)
            })
            .collect()
    }

    #[test]
    fn survival_inverts_cdf() {
        let w = WeibullParams::new(2.0, 1000.0);
        assert!((w.survival(1000.0) - (-1.0_f64).exp()).abs() < 1e-9);
        assert!((w.survival(0.0) - 1.0).abs() < 1e-12);
        assert!((w.cdf(0.0)).abs() < 1e-12);
        assert!((w.survival(1000.0) + w.cdf(1000.0) - 1.0).abs() < 1e-9);
    }

    #[test]
    fn median_life_matches_inverse_reliability() {
        let w = WeibullParams::new(2.4, 4200.0);
        let q50 = w.life_at_reliability(0.5).unwrap();
        assert!((w.median_life() - q50).abs() < 1e-9);
        assert!((w.survival(q50) - 0.5).abs() < 1e-9);
    }

    #[test]
    fn mtbf_uses_gamma() {
        // Exponential tail (beta = 1) has MTBF equal to eta.
        let exp = WeibullParams::new(1.0, 800.0);
        assert!((exp.mtbf() - 800.0).abs() < 1e-6);
    }

    #[test]
    fn fit_recovers_known_parameters() {
        let truth = WeibullParams::new(2.0, 1000.0);
        let samples = sample_weibull(&truth, 42, 5000);
        let fit = fit_weibull_mle(&samples).expect("fit should succeed");
        assert!((fit.beta - 2.0).abs() < 0.15, "beta = {}", fit.beta);
        assert!((fit.eta - 1000.0).abs() < 60.0, "eta = {}", fit.eta);
    }

    #[test]
    fn early_infant_mortality_shape_is_recovered() {
        let truth = WeibullParams::new(0.8, 2000.0);
        let samples = sample_weibull(&truth, 7, 5000);
        let fit = fit_weibull_mle(&samples).expect("fit should succeed");
        assert!((fit.beta - 0.8).abs() < 0.08, "beta = {}", fit.beta);
    }

    #[test]
    fn fit_rejects_insufficient_or_non_positive_samples() {
        assert!(fit_weibull_mle(&[]).is_none());
        assert!(fit_weibull_mle(&[5.0]).is_none());
        assert!(fit_weibull_mle(&[0.0, -1.0, 3.0]).is_none());
    }
}
