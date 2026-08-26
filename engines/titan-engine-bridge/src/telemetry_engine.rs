use napi_derive::napi;

#[napi(object)]
pub struct TelemetrySnapshot {
    pub event_count: u32,
    pub buffer_usage_pct: f64,
}

#[napi]
pub fn get_telemetry_snapshot() -> TelemetrySnapshot {
    TelemetrySnapshot {
        event_count: 0,
        buffer_usage_pct: 0.0,
    }
}
