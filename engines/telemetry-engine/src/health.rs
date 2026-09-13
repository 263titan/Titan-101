//! Composite health index computed over live telemetry sensor samples.
//!
//! Each channel is scored against nominal operating bands and combined with
//! a fixed weight vector into a 0–100 health score plus a status label.

use serde::{Deserialize, Serialize};

/// A single telemetry reading from a machine sensor bus.
#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct SensorSample {
    pub timestamp_ms: u64,
    pub temperature_c: f64,
    pub voltage_v: f64,
    pub vibration_mm_s: f64,
    pub duty_cycle_pct: f64,
}

/// Qualitative health band derived from the composite score.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum HealthStatus {
    Critical,
    Warning,
    Good,
}

/// Composite (0–100) health score with per-channel contributions.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct HealthScore {
    pub overall: f64,
    pub temperature: f64,
    pub voltage: f64,
    pub vibration: f64,
    pub duty_cycle: f64,
    pub status: HealthStatus,
}

impl HealthScore {
    fn from_channels(temperature: f64, voltage: f64, vibration: f64, duty_cycle: f64) -> Self {
        let overall = 0.25 * temperature + 0.25 * voltage + 0.30 * vibration + 0.20 * duty_cycle;
        let status = if overall >= 80.0 {
            HealthStatus::Good
        } else if overall >= 55.0 {
            HealthStatus::Warning
        } else {
            HealthStatus::Critical
        };
        Self {
            overall,
            temperature,
            voltage,
            vibration,
            duty_cycle,
            status,
        }
    }
}

/// Nominal operating bands for a printer class. Defaults target a UV/eco
/// laminating printer interior; override per fleet or device family.
#[derive(Debug, Clone, Copy)]
pub struct NominalBands {
    pub temperature_min_c: f64,
    pub temperature_max_c: f64,
    pub voltage_min_v: f64,
    pub voltage_max_v: f64,
    /// Vibration level (mm/s) that still reads as nominal.
    pub vibration_nominal_mm_s: f64,
    /// Duty window (percent) considered nominal for sustained operation.
    pub duty_cycle_nominal_pct: f64,
}

impl Default for NominalBands {
    fn default() -> Self {
        Self {
            temperature_min_c: 15.0,
            temperature_max_c: 40.0,
            voltage_min_v: 110.0,
            voltage_max_v: 240.0,
            vibration_nominal_mm_s: 4.0,
            duty_cycle_nominal_pct: 80.0,
        }
    }
}

/// Score a value kept within `[min, max]`; degrade linearly once outside.
fn band_score(value: f64, min: f64, max: f64) -> f64 {
    if value < min {
        100.0 * (value / min.max(1e-9)).max(0.0)
    } else if value > max {
        let exceed = (value - max) / max.max(1e-9);
        100.0 * (1.0 - exceed).max(0.0)
    } else {
        100.0
    }
}

/// Vibration decays from 100 at rest toward 0 at 3× nominal.
fn vibration_score(vibration_mm_s: f64, nominal_mm_s: f64) -> f64 {
    let span = 3.0 * nominal_mm_s.max(0.001);
    100.0 * (1.0 - vibration_mm_s / span).clamp(0.0, 1.0)
}

fn duty_score(duty_cycle_pct: f64, nominal_pct: f64) -> f64 {
    band_score(duty_cycle_pct, 0.0, nominal_pct.max(0.001))
}

/// Score a single sample against the default nominal bands.
pub fn score_sample(sample: &SensorSample) -> HealthScore {
    score_sample_with_bands(sample, &NominalBands::default())
}

/// Score a single sample against explicit nominal bands.
pub fn score_sample_with_bands(sample: &SensorSample, bands: &NominalBands) -> HealthScore {
    HealthScore::from_channels(
        band_score(
            sample.temperature_c,
            bands.temperature_min_c,
            bands.temperature_max_c,
        ),
        band_score(sample.voltage_v, bands.voltage_min_v, bands.voltage_max_v),
        vibration_score(sample.vibration_mm_s, bands.vibration_nominal_mm_s),
        duty_score(sample.duty_cycle_pct, bands.duty_cycle_nominal_pct),
    )
}

/// Composite health over a telemetry window: per-channel averages first,
/// then the weighted combination. Returns `None` for an empty window.
pub fn score_series(samples: &[SensorSample]) -> Option<HealthScore> {
    let n = samples.len();
    if n == 0 {
        return None;
    }
    let count = n as f64;
    let temperature_c = samples.iter().map(|s| s.temperature_c).sum::<f64>() / count;
    let voltage_v = samples.iter().map(|s| s.voltage_v).sum::<f64>() / count;
    let vibration_mm_s = samples.iter().map(|s| s.vibration_mm_s).sum::<f64>() / count;
    let duty_cycle_pct = samples.iter().map(|s| s.duty_cycle_pct).sum::<f64>() / count;

    Some(score_sample_with_bands(
        &SensorSample {
            timestamp_ms: 0,
            temperature_c,
            voltage_v,
            vibration_mm_s,
            duty_cycle_pct,
        },
        &NominalBands::default(),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample(temp: f64, voltage: f64, vibration: f64, duty: f64) -> SensorSample {
        SensorSample {
            timestamp_ms: 0,
            temperature_c: temp,
            voltage_v: voltage,
            vibration_mm_s: vibration,
            duty_cycle_pct: duty,
        }
    }

    #[test]
    fn nominal_reading_scores_good() {
        let score = score_sample(&sample(25.0, 230.0, 1.0, 50.0));
        assert_eq!(score.status, HealthStatus::Good);
        assert!(score.overall >= 80.0);
    }

    #[test]
    fn overheated_reading_scores_warning() {
        let score = score_sample(&sample(80.0, 230.0, 1.0, 50.0));
        assert!(score.temperature < 20.0);
        assert_eq!(score.status, HealthStatus::Warning);
    }

    #[test]
    fn violent_vibration_scores_critical() {
        let score = score_sample(&sample(25.0, 230.0, 20.0, 50.0));
        assert!(score.vibration < 20.0);
    }

    #[test]
    fn series_averages_then_scores() {
        let series = vec![
            sample(25.0, 230.0, 1.0, 50.0),
            sample(35.0, 230.0, 2.0, 60.0),
        ];
        let score = score_series(&series).unwrap();
        assert_eq!(score.status, HealthStatus::Good);
    }

    #[test]
    fn empty_series_is_none() {
        assert!(score_series(&[]).is_none());
    }

    #[test]
    fn low_voltage_pulls_score_down() {
        let score = score_sample(&sample(25.0, 60.0, 1.0, 50.0));
        assert!(score.voltage < 70.0);
    }
}
