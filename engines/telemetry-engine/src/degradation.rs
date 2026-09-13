//! Per-head-type degradation curves and printhead life forecasting.
//!
//! Each family exposes a base Weibull character (`beta`, `eta_hours`) that is
//! derated by operating temperature and nozzle dropout ratio (missing jets
//! from nozzle test scans) before life predictions are made.

use serde::{Deserialize, Serialize};

use crate::weibull::WeibullParams;

/// Reference operating temperature for un-derated life (degrees Celsius).
pub const REFERENCE_TEMPERATURE_C: f64 = 25.0;

/// Degradation curve parameters for a printhead family.
#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct PrintheadModel {
    /// Weibull shape for the head family (> 1 ⇒ wear-out behaviour).
    pub beta: f64,
    /// Characteristic life (hours) at the reference temperature and zero dropout.
    pub eta_hours: f64,
    /// Fractional eta reduction per degree above the reference temperature.
    pub thermal_coeff: f64,
    /// Fractional eta reduction per 1 % elapsed-channel dropout.
    pub dropout_coeff: f64,
}

/// Generic eco-solvent 6-channel printhead (e.g. Roland VG2 class).
pub const ECO_SOLVENT: PrintheadModel = PrintheadModel {
    beta: 2.4,
    eta_hours: 4200.0,
    thermal_coeff: 0.012,
    dropout_coeff: 0.02,
};

/// Latex printhead (e.g. HP Latex class) — more thermal sensitivity.
pub const LATEX: PrintheadModel = PrintheadModel {
    beta: 2.0,
    eta_hours: 3600.0,
    thermal_coeff: 0.018,
    dropout_coeff: 0.015,
};

/// UV-curable printhead — longer base life, sensitive to nozzle dropout.
pub const UV: PrintheadModel = PrintheadModel {
    beta: 2.8,
    eta_hours: 5200.0,
    thermal_coeff: 0.010,
    dropout_coeff: 0.025,
};

impl PrintheadModel {
    /// Resolve the effective characteristic life under current conditions.
    pub fn effective_eta(&self, temperature_c: f64, dropout_ratio: f64) -> f64 {
        let thermal = (temperature_c - REFERENCE_TEMPERATURE_C).max(0.0) * self.thermal_coeff;
        let dropout = dropout_ratio.clamp(0.0, 1.0) * 100.0 * self.dropout_coeff;
        self.eta_hours * (1.0 - thermal - dropout).clamp(0.15, 1.0)
    }

    /// Weibull model derated for the given operating conditions.
    pub fn weibull(&self, temperature_c: f64, dropout_ratio: f64) -> WeibullParams {
        WeibullParams::new(self.beta, self.effective_eta(temperature_c, dropout_ratio))
    }

    /// Survival-based residual health (0–100) after `usage_hours`.
    pub fn health_at_hours(&self, usage_hours: f64, temperature_c: f64, dropout_ratio: f64) -> f64 {
        self.weibull(temperature_c, dropout_ratio)
            .survival(usage_hours)
            * 100.0
    }
}

/// Printhead life forecast for a single head at a point in time.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct PrintheadLifeForecast {
    /// Residual survival-based health 0–100.
    pub health_percent: f64,
    /// Median remaining life in hours.
    pub remaining_hours: f64,
    /// Effective characteristic life used for the forecast.
    pub eta_hours: f64,
    /// Hours until a planned service window (90 % reliability horizon).
    pub service_due_hours: f64,
    /// Probability of failure over the next 30 days (720 hours).
    pub failure_probability_30d: f64,
}

/// Predict printhead end-of-life from usage, dropout and temperature.
pub fn predict_printhead_life(
    model: &PrintheadModel,
    usage_hours: f64,
    dropout_ratio: f64,
    temperature_c: f64,
) -> PrintheadLifeForecast {
    let weibull = model.weibull(temperature_c, dropout_ratio);
    let health_percent = weibull.survival(usage_hours) * 100.0;
    let remaining_hours =
        (weibull.life_at_reliability(0.5).unwrap_or(weibull.eta) - usage_hours).max(0.0);
    let service_due_hours =
        (weibull.life_at_reliability(0.9).unwrap_or(weibull.eta) - usage_hours).max(0.0);
    let failure_probability_30d = weibull.cdf(usage_hours + 720.0);

    PrintheadLifeForecast {
        health_percent,
        remaining_hours,
        eta_hours: weibull.eta,
        service_due_hours,
        failure_probability_30d,
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
// Piezo actuator physics: pulse fatigue, thermal shock, drive-voltage offset.
// ═══════════════════════════════════════════════════════════════════════════════

/// Cumulative piezo pulse-fatigue model.
///
/// Actuator wear from total firing pulses `N`, cumulative thermal deviation
/// `ΣΔT` (°C·hours above reference) and applied drive voltage `P`:
///
/// `H(t) = H₀ · exp( −[ α·(N/N_max)² + β·ΣΔT + γ·P ] )`
#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct PiezoFatigueModel {
    /// Pulse-wear coefficient scaling the `(N/N_max)²` term.
    pub alpha: f64,
    /// Thermal-deviation coefficient (per cumulative °C·hour).
    pub beta_c_per_c_h: f64,
    /// Drive-voltage coefficient (per volt).
    pub gamma_per_v: f64,
    /// Rated maximum cumulative pulses for the actuator.
    pub n_max: f64,
}

/// Generic eco-solvent 6-channel piezo actuator (Roland VG2 class).
pub const ECO_SOLVENT_PIEZO: PiezoFatigueModel = PiezoFatigueModel {
    alpha: 2.0,
    beta_c_per_c_h: 2.0e-4,
    gamma_per_v: 0.003,
    n_max: 5.0e12,
};

/// Latex piezo actuator (HP Latex class) — more thermally sensitive.
pub const LATEX_PIEZO: PiezoFatigueModel = PiezoFatigueModel {
    alpha: 1.8,
    beta_c_per_c_h: 3.0e-4,
    gamma_per_v: 0.003,
    n_max: 4.0e12,
};

/// UV-curable piezo actuator — longer rated life, lighter thermal weighting.
pub const UV_PIEZO: PiezoFatigueModel = PiezoFatigueModel {
    alpha: 2.2,
    beta_c_per_c_h: 1.5e-4,
    gamma_per_v: 0.0025,
    n_max: 8.0e12,
};

impl PiezoFatigueModel {
    /// Coupled wear exponent `α·(N/N_max)² + β·ΣΔT + γ·P`.
    pub fn fatigue_exponent(
        &self,
        total_pulses: f64,
        thermal_delta_sum_c: f64,
        drive_voltage_v: f64,
    ) -> f64 {
        let pulse_term = self.alpha * (total_pulses.max(0.0) / self.n_max).powi(2);
        let thermal_term = self.beta_c_per_c_h * thermal_delta_sum_c.max(0.0);
        let voltage_term = self.gamma_per_v * drive_voltage_v.max(0.0);
        pulse_term + thermal_term + voltage_term
    }

    /// Residual health `0..=100` under the current cumulative usage.
    pub fn health_index(
        &self,
        initial_health: f64,
        total_pulses: f64,
        thermal_delta_sum_c: f64,
        drive_voltage_v: f64,
    ) -> f64 {
        let exponent = self.fatigue_exponent(total_pulses, thermal_delta_sum_c, drive_voltage_v);
        initial_health.clamp(0.0, 100.0) * (-exponent).exp()
    }
}

/// Piezo pulse-fatigue evaluation for a single point in time.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct PulseFatigueIndex {
    /// Residual health 0–100.
    pub health_index: f64,
    /// The coupled wear exponent inside the survival term.
    pub fatigue_exponent: f64,
    /// Fraction of rated pulses consumed (`N/N_max`).
    pub pulse_ratio: f64,
}

/// Evaluate the piezo pulse-fatigue index for cumulative actuator usage.
pub fn piezo_pulse_fatigue_index(
    model: &PiezoFatigueModel,
    initial_health: f64,
    total_pulses: f64,
    thermal_delta_sum_c: f64,
    drive_voltage_v: f64,
) -> PulseFatigueIndex {
    PulseFatigueIndex {
        health_index: model.health_index(
            initial_health,
            total_pulses,
            thermal_delta_sum_c,
            drive_voltage_v,
        ),
        fatigue_exponent: model.fatigue_exponent(
            total_pulses,
            thermal_delta_sum_c,
            drive_voltage_v,
        ),
        pulse_ratio: total_pulses.max(0.0) / model.n_max,
    }
}

/// Thermal-shock accumulation parameters.
#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct ThermalShockParams {
    /// Warmup/cooldown rate (°C/min) below which no stress accumulates.
    pub benign_rate_c_per_min: f64,
    /// Stress units per (°C/min above benign) · minute of exposure.
    pub stress_weight: f64,
    /// Accumulator level that maps to a 100 stress index.
    pub saturation_level: f64,
}

/// Default shock profile: 2 °C/min is benign; ~20 °C·min cumulative excess is saturation.
pub const DEFAULT_THERMAL_SHOCK: ThermalShockParams = ThermalShockParams {
    benign_rate_c_per_min: 2.0,
    stress_weight: 0.5,
    saturation_level: 20.0,
};

/// One temperature reading in a warmup series.
#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct ThermalShockSample {
    pub temperature_c: f64,
    /// Seconds elapsed since the previous reading (ignored for the first one).
    pub elapsed_seconds_since_previous: f64,
}

/// Thermal-shock state after processing a warmup series.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct ThermalShockState {
    /// Monotonic cumulative stress from rapid temperature change.
    pub accumulator: f64,
    /// Largest observed |dT/dt| in °C/min.
    pub max_rate_c_per_min: f64,
    /// Stress index 0–100 (100 at `saturation_level`).
    pub stress_index: f64,
}

/// Accumulate warmup thermal-shock stress over a temperature series. Only
/// temperature ramps above the benign rate contribute, mirroring mechanical
/// stress on nozzle plates during rapid warmup cycles.
pub fn run_thermal_shock_accumulator(
    params: &ThermalShockParams,
    samples: &[ThermalShockSample],
    initial_accumulator: f64,
) -> ThermalShockState {
    let mut accumulator = initial_accumulator.max(0.0);
    let mut max_rate_c_per_min: f64 = 0.0;
    for pair in samples.windows(2) {
        let (a, b) = (pair[0], pair[1]);
        let dt_min = (b.elapsed_seconds_since_previous.max(0.0) / 60.0).max(1e-6);
        let rate = (b.temperature_c - a.temperature_c) / dt_min;
        if rate.is_finite() {
            max_rate_c_per_min = max_rate_c_per_min.max(rate.abs());
        }
        if rate > params.benign_rate_c_per_min {
            accumulator += (rate - params.benign_rate_c_per_min) * dt_min * params.stress_weight;
        }
    }
    let stress_index = (accumulator / params.saturation_level * 100.0).clamp(0.0, 100.0);
    ThermalShockState {
        accumulator,
        max_rate_c_per_min,
        stress_index,
    }
}

/// Drive-voltage compensation parameters for a piezo printhead.
#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct DriveVoltageParams {
    /// Nominal (factory) drive voltage in volts.
    pub nominal_voltage_v: f64,
    /// Maximum permissible compensation in volts.
    pub max_offset_v: f64,
    /// Drop-velocity sensitivity in (m/s) per volt at full elasticity.
    pub velocity_per_volt: f64,
}

/// Default compensation profile for eco-solvent/latex class heads.
pub const DEFAULT_DRIVE_VOLTAGE: DriveVoltageParams = DriveVoltageParams {
    nominal_voltage_v: 28.0,
    max_offset_v: 12.0,
    velocity_per_volt: 0.18,
};

/// Computed drive-voltage compensation plus the resulting velocity.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct DriveVoltageCompensation {
    /// Applied voltage boost ΔV_drive in volts.
    pub offset_v: f64,
    /// New drive voltage (nominal + offset), clamped to the maximum.
    pub drive_voltage_v: f64,
    /// Projected drop velocity after compensation, capped at the target.
    pub updated_velocity_m_s: f64,
}

/// Compute the drive-voltage boost required to hold target drop velocity as
/// piezo ceramic elasticity degrades. Elasticity is clamped to a 0.15 floor so
/// compensation never exceeds the configured maximum.
pub fn drive_voltage_offset(
    params: &DriveVoltageParams,
    elasticity: f64,
    measured_velocity_m_s: f64,
    target_velocity_m_s: f64,
) -> DriveVoltageCompensation {
    let e = elasticity.clamp(0.15, 1.0);
    let elasticity_offset = params.nominal_voltage_v * (1.0 / e - 1.0);
    let targeting_offset =
        (target_velocity_m_s - measured_velocity_m_s).max(0.0) / params.velocity_per_volt;
    let raw_offset = elasticity_offset + targeting_offset;
    if raw_offset <= 0.0 {
        return DriveVoltageCompensation {
            offset_v: 0.0,
            drive_voltage_v: params.nominal_voltage_v,
            updated_velocity_m_s: measured_velocity_m_s,
        };
    }
    let offset_v = raw_offset.min(params.max_offset_v);
    let drive_voltage_v = params.nominal_voltage_v + offset_v;
    let updated_velocity_m_s =
        (measured_velocity_m_s + offset_v * params.velocity_per_volt).min(target_velocity_m_s);
    DriveVoltageCompensation {
        offset_v,
        drive_voltage_v,
        updated_velocity_m_s,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unused_head_grades_good() {
        let forecast = predict_printhead_life(&ECO_SOLVENT, 120.0, 0.0, 25.0);
        assert!(forecast.health_percent > 99.0);
        assert!(forecast.remaining_hours > 3000.0);
    }

    #[test]
    fn heavy_use_drops_health() {
        let forecast = predict_printhead_life(&LATEX, 3000.0, 0.0, 25.0);
        assert!(forecast.health_percent < 50.0);
    }

    #[test]
    fn dropout_accelerates_degradation() {
        let clean = predict_printhead_life(&UV, 2000.0, 0.0, 25.0);
        let dropout = predict_printhead_life(&UV, 2000.0, 0.15, 25.0);
        assert!(dropout.health_percent < clean.health_percent);
        assert!(dropout.remaining_hours < clean.remaining_hours);
    }

    #[test]
    fn heat_shortens_life() {
        let cool = predict_printhead_life(&ECO_SOLVENT, 2000.0, 0.0, 25.0);
        let hot = predict_printhead_life(&ECO_SOLVENT, 2000.0, 0.0, 45.0);
        assert!(hot.eta_hours < cool.eta_hours);
        assert!(hot.remaining_hours < cool.remaining_hours);
    }

    #[test]
    fn overburnt_head_has_zero_remaining() {
        let forecast = predict_printhead_life(&ECO_SOLVENT, 100_000.0, 0.0, 25.0);
        assert_eq!(forecast.remaining_hours, 0.0);
        assert_eq!(forecast.service_due_hours, 0.0);
    }

    #[test]
    fn dropout_ratio_is_clamped() {
        let model = ECO_SOLVENT;
        let mini = model.effective_eta(25.0, -0.5);
        let maxi = model.effective_eta(25.0, 5.0);
        assert!(mini <= model.eta_hours);
        assert!(maxi >= 0.15 * model.eta_hours);
    }

    #[test]
    fn fresh_piezo_grades_full_health() {
        let index = piezo_pulse_fatigue_index(&ECO_SOLVENT_PIEZO, 100.0, 0.0, 0.0, 0.0);
        assert_eq!(index.health_index, 100.0);
        assert_eq!(index.fatigue_exponent, 0.0);
        assert_eq!(index.pulse_ratio, 0.0);
    }

    #[test]
    fn pulse_fatigue_is_monotonic() {
        let low = piezo_pulse_fatigue_index(&ECO_SOLVENT_PIEZO, 100.0, 1.0e9, 0.0, 0.0);
        let high = piezo_pulse_fatigue_index(&ECO_SOLVENT_PIEZO, 100.0, 5.0e12, 0.0, 0.0);
        assert!(high.health_index < low.health_index);
        assert!(high.pulse_ratio > low.pulse_ratio);
        assert!(high.health_index < 40.0);
    }

    #[test]
    fn thermal_and_voltage_terms_deplete_health() {
        let pristine = piezo_pulse_fatigue_index(&LATEX_PIEZO, 100.0, 1.0e12, 0.0, 0.0);
        let heated = piezo_pulse_fatigue_index(&LATEX_PIEZO, 100.0, 1.0e12, 5000.0, 0.0);
        let driven = piezo_pulse_fatigue_index(&LATEX_PIEZO, 100.0, 1.0e12, 0.0, 32.0);
        assert!(heated.health_index < pristine.health_index);
        assert!(driven.health_index < pristine.health_index);
    }

    #[test]
    fn benign_warmup_accumulates_no_shock() {
        let samples: Vec<ThermalShockSample> = (0..10)
            .map(|i| ThermalShockSample {
                temperature_c: 20.0 + i as f64 * 0.5,
                elapsed_seconds_since_previous: 60.0,
            })
            .collect();
        let state = run_thermal_shock_accumulator(&DEFAULT_THERMAL_SHOCK, &samples, 0.0);
        assert_eq!(state.accumulator, 0.0);
        assert_eq!(state.stress_index, 0.0);
        assert!(state.max_rate_c_per_min < DEFAULT_THERMAL_SHOCK.benign_rate_c_per_min);
    }

    #[test]
    fn rapid_warmup_stresses_nozzle_plate() {
        let mut samples = Vec::new();
        for i in 0..6 {
            samples.push(ThermalShockSample {
                temperature_c: 20.0 + i as f64 * 5.0,
                elapsed_seconds_since_previous: 30.0,
            });
        }
        let state = run_thermal_shock_accumulator(&DEFAULT_THERMAL_SHOCK, &samples, 0.0);
        assert!(state.max_rate_c_per_min > DEFAULT_THERMAL_SHOCK.benign_rate_c_per_min);
        assert!(state.stress_index > 0.0);
        assert!(state.stress_index <= 100.0);
        assert!(state.accumulator > 0.0);
    }

    #[test]
    fn fresh_elasticity_needs_no_voltage_boost() {
        let comp = drive_voltage_offset(&DEFAULT_DRIVE_VOLTAGE, 1.0, 6.5, 6.5);
        assert_eq!(comp.offset_v, 0.0);
        assert_eq!(
            comp.drive_voltage_v,
            DEFAULT_DRIVE_VOLTAGE.nominal_voltage_v
        );
    }

    #[test]
    fn degraded_elasticity_boosts_drive_voltage() {
        let comp = drive_voltage_offset(&DEFAULT_DRIVE_VOLTAGE, 0.8, 6.5, 6.5);
        assert!((comp.offset_v - 7.0).abs() < 1e-9);
        assert!((comp.drive_voltage_v - 35.0).abs() < 1e-9);
        assert_eq!(comp.updated_velocity_m_s, 6.5);
    }

    #[test]
    fn compensation_respects_max_offset() {
        let comp = drive_voltage_offset(&DEFAULT_DRIVE_VOLTAGE, 0.15, 6.5, 6.5);
        assert!(comp.offset_v <= DEFAULT_DRIVE_VOLTAGE.max_offset_v);
        assert!((comp.drive_voltage_v - 40.0).abs() < 1e-9);
    }
}
