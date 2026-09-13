// ═══════════════════════════════════════════════════════════════════════════════
// Telemetry & Degradation Engine Bindings
// Digital Twin (v0.2.0): composite health index over live sensor telemetry,
// Weibull curve fitting, remaining-useful-life (RUL) and printhead life.
// ═══════════════════════════════════════════════════════════════════════════════

use napi_derive::napi;
use telemetry_engine::degradation::{
    self, ECO_SOLVENT, ECO_SOLVENT_PIEZO, LATEX, LATEX_PIEZO, UV, UV_PIEZO,
};
use telemetry_engine::degradation::{
    DEFAULT_DRIVE_VOLTAGE, DEFAULT_THERMAL_SHOCK, ThermalShockSample,
};
use telemetry_engine::health::{self, HealthScore, HealthStatus, SensorSample};
use telemetry_engine::rul::{self, HealthPoint as RulPoint, RulTrend};
use telemetry_engine::weibull::{WeibullParams, fit_weibull_mle};

#[derive(Debug, Clone)]
#[napi(object)]
pub struct JsSensorSample {
    pub timestamp_ms: f64,
    pub temperature_c: f64,
    pub voltage_v: f64,
    pub vibration_mm_s: f64,
    pub duty_cycle_pct: f64,
}

impl From<JsSensorSample> for SensorSample {
    fn from(s: JsSensorSample) -> Self {
        Self {
            timestamp_ms: s.timestamp_ms.max(0.0) as u64,
            temperature_c: s.temperature_c,
            voltage_v: s.voltage_v,
            vibration_mm_s: s.vibration_mm_s,
            duty_cycle_pct: s.duty_cycle_pct,
        }
    }
}

#[derive(Debug, Clone)]
#[napi(object)]
pub struct JsHealthScore {
    pub overall: f64,
    pub temperature: f64,
    pub voltage: f64,
    pub vibration: f64,
    pub duty_cycle: f64,
    pub status: String,
}

impl From<HealthScore> for JsHealthScore {
    fn from(s: HealthScore) -> Self {
        Self {
            overall: s.overall,
            temperature: s.temperature,
            voltage: s.voltage,
            vibration: s.vibration,
            duty_cycle: s.duty_cycle,
            status: match s.status {
                HealthStatus::Critical => "critical".to_string(),
                HealthStatus::Warning => "warning".to_string(),
                HealthStatus::Good => "good".to_string(),
            },
        }
    }
}

/// Composite health index (0–100) over a telemetry window. Returns `null`
/// when no samples are supplied.
#[napi]
pub fn estimate_health_index(samples: Vec<JsSensorSample>) -> Option<JsHealthScore> {
    let mapped: Vec<SensorSample> = samples.into_iter().map(SensorSample::from).collect();
    health::score_series(&mapped).map(JsHealthScore::from)
}

#[derive(Debug, Clone)]
#[napi(object)]
pub struct JsWeibullFit {
    pub beta: f64,
    pub eta: f64,
}

impl From<WeibullParams> for JsWeibullFit {
    fn from(w: WeibullParams) -> Self {
        Self {
            beta: w.beta,
            eta: w.eta,
        }
    }
}

/// Maximum-likelihood Weibull fit over positive observed lifetimes.
#[napi]
pub fn fit_weibull_curve(lifetimes: Vec<f64>) -> Option<JsWeibullFit> {
    fit_weibull_mle(&lifetimes).map(JsWeibullFit::from)
}

#[derive(Debug, Clone)]
#[napi(object)]
pub struct JsHealthPoint {
    pub operating_hours: f64,
    pub health: f64,
}

#[derive(Debug, Clone)]
#[napi(object)]
pub struct JsRulForecast {
    pub remaining_hours: f64,
    pub optimistic_hours: f64,
    pub pessimistic_hours: f64,
    pub confidence: f64,
    pub failure_probability_30d: f64,
    pub slope_per_hour: f64,
    pub trend: String,
}

impl From<rul::RulForecast> for JsRulForecast {
    fn from(f: rul::RulForecast) -> Self {
        Self {
            remaining_hours: f.remaining_hours,
            optimistic_hours: f.optimistic_hours,
            pessimistic_hours: f.pessimistic_hours,
            confidence: f.confidence,
            failure_probability_30d: f.failure_probability_30d,
            slope_per_hour: f.slope_per_hour,
            trend: match f.trend {
                RulTrend::Improving => "improving".to_string(),
                RulTrend::Stable => "stable".to_string(),
                RulTrend::Degrading => "degrading".to_string(),
            },
        }
    }
}

/// Remaining-useful-life forecast from a smoothed health history.
#[napi]
pub fn predict_remaining_life(
    history: Vec<JsHealthPoint>,
    current_health: f64,
    current_operating_hours: f64,
    design_life_hours: f64,
) -> JsRulForecast {
    let points: Vec<RulPoint> = history
        .into_iter()
        .map(|p| RulPoint {
            operating_hours: p.operating_hours,
            health: p.health,
        })
        .collect();
    rul::predict_rul(
        &points,
        current_health,
        current_operating_hours,
        design_life_hours,
    )
    .into()
}

#[derive(Debug, Clone)]
#[napi(object)]
pub struct JsPrintheadLife {
    pub health_percent: f64,
    pub remaining_hours: f64,
    pub eta_hours: f64,
    pub service_due_hours: f64,
    pub failure_probability_30d: f64,
}

/// Printhead end-of-life forecast for a head family. Returns `null` for an
/// unknown family. `head_family` is one of `eco-solvent`, `latex`, `uv`.
/// `dropout_ratio` is the fraction of missing jets (0–1) from nozzle scans.
#[napi]
pub fn predict_printhead_life(
    head_family: String,
    usage_hours: f64,
    dropout_ratio: f64,
    temperature_c: f64,
) -> Option<JsPrintheadLife> {
    let model = match head_family.as_str() {
        "eco-solvent" => ECO_SOLVENT,
        "latex" => LATEX,
        "uv" => UV,
        _ => return None,
    };
    let forecast =
        degradation::predict_printhead_life(&model, usage_hours, dropout_ratio, temperature_c);
    Some(JsPrintheadLife {
        health_percent: forecast.health_percent,
        remaining_hours: forecast.remaining_hours,
        eta_hours: forecast.eta_hours,
        service_due_hours: forecast.service_due_hours,
        failure_probability_30d: forecast.failure_probability_30d,
    })
}

#[derive(Debug, Clone)]
#[napi(object)]
pub struct JsPiezoFatigue {
    pub health_index: f64,
    pub fatigue_exponent: f64,
    pub pulse_ratio: f64,
}

fn piezo_model(family: &str) -> Option<degradation::PiezoFatigueModel> {
    match family {
        "eco-solvent" => Some(ECO_SOLVENT_PIEZO),
        "latex" => Some(LATEX_PIEZO),
        "uv" => Some(UV_PIEZO),
        _ => None,
    }
}

/// Cumulative piezo pulse-fatigue index
/// `H = H₀·exp(−[α(N/N_max)² + βΣΔT + γP])`. `head_family` is one of
/// `eco-solvent`, `latex`, `uv`; `drive_voltage_v` defaults to 0 (reference
/// measurement) and `initial_health` to 100. Returns `null` for an unknown
/// family.
#[napi]
pub fn piezo_pulse_fatigue_index(
    head_family: String,
    total_pulses: f64,
    thermal_delta_sum_c: f64,
    drive_voltage_v: Option<f64>,
    initial_health: Option<f64>,
) -> Option<JsPiezoFatigue> {
    let model = piezo_model(&head_family)?;
    let index = degradation::piezo_pulse_fatigue_index(
        &model,
        initial_health.unwrap_or(100.0),
        total_pulses,
        thermal_delta_sum_c,
        drive_voltage_v.unwrap_or(0.0),
    );
    Some(JsPiezoFatigue {
        health_index: index.health_index,
        fatigue_exponent: index.fatigue_exponent,
        pulse_ratio: index.pulse_ratio,
    })
}

#[derive(Debug, Clone)]
#[napi(object)]
pub struct JsThermalShockSample {
    pub temperature_c: f64,
    pub elapsed_seconds_since_previous: f64,
}

impl From<JsThermalShockSample> for ThermalShockSample {
    fn from(s: JsThermalShockSample) -> Self {
        Self {
            temperature_c: s.temperature_c,
            elapsed_seconds_since_previous: s.elapsed_seconds_since_previous,
        }
    }
}

#[derive(Debug, Clone)]
#[napi(object)]
pub struct JsThermalShockState {
    pub accumulator: f64,
    pub max_rate_c_per_min: f64,
    pub stress_index: f64,
}

/// Accumulate warmup thermal-shock stress over a temperature series
/// (`dT/dt` tracking). Uses the default 2 °C/min benign-rate profile and
/// continues from an optional existing accumulator.
#[napi]
pub fn thermal_shock_accumulator(
    samples: Vec<JsThermalShockSample>,
    initial_accumulator: Option<f64>,
) -> JsThermalShockState {
    let mapped: Vec<ThermalShockSample> =
        samples.into_iter().map(ThermalShockSample::from).collect();
    let state = degradation::run_thermal_shock_accumulator(
        &DEFAULT_THERMAL_SHOCK,
        &mapped,
        initial_accumulator.unwrap_or(0.0),
    );
    JsThermalShockState {
        accumulator: state.accumulator,
        max_rate_c_per_min: state.max_rate_c_per_min,
        stress_index: state.stress_index,
    }
}

#[derive(Debug, Clone)]
#[napi(object)]
pub struct JsDriveVoltageCompensation {
    pub offset_v: f64,
    pub drive_voltage_v: f64,
    pub updated_velocity_m_s: f64,
}

/// Drive-voltage boost ΔV_drive required to hold target drop velocity as piezo
/// elasticity degrades. Uses the default 28 V / 12 V-max / 0.18 (m/s)/V profile.
#[napi]
pub fn drive_voltage_offset(
    elasticity: f64,
    measured_velocity_m_s: f64,
    target_velocity_m_s: f64,
) -> JsDriveVoltageCompensation {
    let comp = degradation::drive_voltage_offset(
        &DEFAULT_DRIVE_VOLTAGE,
        elasticity,
        measured_velocity_m_s,
        target_velocity_m_s,
    );
    JsDriveVoltageCompensation {
        offset_v: comp.offset_v,
        drive_voltage_v: comp.drive_voltage_v,
        updated_velocity_m_s: comp.updated_velocity_m_s,
    }
}
