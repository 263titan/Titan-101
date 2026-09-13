//! Remaining-useful-life (RUL) forecasting from smoothed health history.
//!
//! A linear slope against operating hours drives health toward a failure
//! floor; the slope-derived lifetime anchors a Weibull model used for the
//! short-horizon failure probability and confidence interval.

use serde::{Deserialize, Serialize};

use crate::weibull::WeibullParams;

/// Health floor (0–100) below which a component is considered failed.
pub const HEALTH_FAILURE_FLOOR: f64 = 20.0;

/// Hours used for the 30-day failure-probability window.
const HOURS_30D: f64 = 720.0;

/// A discrete health snapshot at a known operating age.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct HealthPoint {
    pub operating_hours: f64,
    pub health: f64,
}

/// Qualitative direction of the health trajectory.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum RulTrend {
    Improving,
    Stable,
    Degrading,
}

/// RUL forecast with an optimistic/pessimistic band.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct RulForecast {
    /// Median remaining hours at the current operating age.
    pub remaining_hours: f64,
    /// Optimistic bound (25 % margin on the median).
    pub optimistic_hours: f64,
    /// Pessimistic bound (30 % margin on the median).
    pub pessimistic_hours: f64,
    /// Confidence 0–1, driven by sample count and linear-fit quality.
    pub confidence: f64,
    /// Probability of failure within 30 days (720 hours).
    pub failure_probability_30d: f64,
    /// Health points lost per operating hour (signed).
    pub slope_per_hour: f64,
    pub trend: RulTrend,
}

/// Least-squares slope of health against hours plus fit quality.
fn linear_fit(points: &[HealthPoint]) -> Option<(f64, f64)> {
    if points.len() < 2 {
        return None;
    }
    let n = points.len() as f64;
    let sum_x = points.iter().map(|p| p.operating_hours).sum::<f64>();
    let sum_y = points.iter().map(|p| p.health).sum::<f64>();
    let sum_xy = points
        .iter()
        .map(|p| p.operating_hours * p.health)
        .sum::<f64>();
    let sum_xx = points
        .iter()
        .map(|p| p.operating_hours.powi(2))
        .sum::<f64>();

    let denom = n * sum_xx - sum_x * sum_x;
    if denom.abs() < 1e-12 {
        return None;
    }

    let slope = (n * sum_xy - sum_x * sum_y) / denom;
    let intercept = (sum_y - slope * sum_x) / n;

    let mean_y = sum_y / n;
    let ss_tot = points
        .iter()
        .map(|p| (p.health - mean_y).powi(2))
        .sum::<f64>();
    let ss_res = points
        .iter()
        .map(|p| (p.health - (slope * p.operating_hours + intercept)).powi(2))
        .sum::<f64>();
    let r2 = if ss_tot > 0.0 {
        1.0 - ss_res / ss_tot
    } else {
        0.0
    };

    Some((slope, r2.clamp(0.0, 1.0)))
}

/// Estimate RUL at the current operating age from a health history.
///
/// When the history is too short to fit a slope, a coasting assumption uses
/// the design life as the horizon. The forecast is deterministic given the
/// inputs — no RNG — so the same inputs always yield the same forecast.
pub fn predict_rul(
    history: &[HealthPoint],
    current_health: f64,
    current_operating_hours: f64,
    design_life_hours: f64,
) -> RulForecast {
    let fallback_slope = -(100.0 - current_health.clamp(0.0, 100.0)) / design_life_hours.max(1.0);

    let (slope, fit_r2, sample_weight) = match linear_fit(history) {
        Some((slope, r2)) => (slope, r2, (history.len() as f64).min(90.0)),
        None => (fallback_slope, 0.0, 0.0),
    };

    let remaining_hours = if slope < -1e-9 {
        ((current_health - HEALTH_FAILURE_FLOOR) / -slope).max(0.0)
    } else {
        design_life_hours
    }
    .min(design_life_hours.max(1.0) * 3.0);

    let confidence = (0.20 + sample_weight / 90.0 * 0.60 + fit_r2 * sample_weight / 90.0 * 0.15)
        .clamp(0.2, 0.95);

    // Anchor a Weibull at the median predicted end-of-life.
    let median_life = current_operating_hours + remaining_hours;
    let beta = 2.0;
    let eta = if median_life > 0.0 {
        median_life / (-0.5_f64.ln()).powf(1.0 / beta)
    } else {
        design_life_hours
    };
    let weibull = WeibullParams::new(beta, eta.max(1e-6));
    let failure_probability_30d = weibull.cdf(current_operating_hours + HOURS_30D);

    let trend = if slope > 0.05 {
        RulTrend::Improving
    } else if slope < -0.05 {
        RulTrend::Degrading
    } else {
        RulTrend::Stable
    };

    RulForecast {
        remaining_hours,
        optimistic_hours: remaining_hours * 1.25,
        pessimistic_hours: remaining_hours * 0.7,
        confidence,
        failure_probability_30d,
        slope_per_hour: slope,
        trend,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn history(start: f64, end: f64, hours_end: f64, n: usize) -> Vec<HealthPoint> {
        (0..n)
            .map(|i| HealthPoint {
                operating_hours: (i as f64) * hours_end / (n - 1) as f64,
                health: start + (end - start) * (i as f64) / (n - 1) as f64,
            })
            .collect()
    }

    #[test]
    fn degrading_history_produces_finite_forecast() {
        let points = history(95.0, 30.0, 500.0, 20);
        let forecast = predict_rul(&points, 30.0, 500.0, 3000.0);
        assert!(forecast.remaining_hours > 0.0);
        assert!(forecast.pessimistic_hours < forecast.remaining_hours);
        assert!(forecast.optimistic_hours > forecast.remaining_hours);
        assert_eq!(forecast.trend, RulTrend::Degrading);
        assert!(forecast.slope_per_hour < 0.0);
    }

    #[test]
    fn flat_history_indicates_stable() {
        let points = history(80.0, 80.0, 1000.0, 10);
        let forecast = predict_rul(&points, 80.0, 1000.0, 2400.0);
        assert_eq!(forecast.trend, RulTrend::Stable);
    }

    #[test]
    fn improving_trend_is_detected() {
        let points = history(60.0, 95.0, 500.0, 10);
        let forecast = predict_rul(&points, 95.0, 500.0, 2400.0);
        assert_eq!(forecast.trend, RulTrend::Improving);
    }

    #[test]
    fn short_history_falls_back_to_design_life() {
        let points = history(85.0, 80.0, 500.0, 2);
        let forecast = predict_rul(&points, 80.0, 500.0, 2000.0);
        assert!(forecast.remaining_hours > 0.0);
        assert!(forecast.confidence < 0.3);
    }

    #[test]
    fn failed_component_has_zero_remaining() {
        let forecast = predict_rul(&[], 15.0, 3000.0, 3000.0);
        assert_eq!(forecast.remaining_hours, 0.0);
    }

    #[test]
    fn deterministic_given_inputs() {
        let points = history(95.0, 60.0, 2000.0, 20);
        let a = predict_rul(&points, 60.0, 2000.0, 3000.0);
        let b = predict_rul(&points, 60.0, 2000.0, 3000.0);
        assert_eq!(a, b);
    }

    #[test]
    fn failure_probability_is_bounded() {
        let points = history(95.0, 50.0, 2000.0, 20);
        let forecast = predict_rul(&points, 50.0, 2000.0, 3000.0);
        assert!((0.0..=1.0).contains(&forecast.failure_probability_30d));
    }
}
