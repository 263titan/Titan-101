use napi_derive::napi;

#[napi(object)]
pub struct SimStepResult {
    pub timestamp_ms: f64,
    pub active_nodes: u32,
    pub convergence_error: f64,
}

#[napi]
pub fn run_simulation_step(time_delta_ms: f64) -> SimStepResult {
    SimStepResult {
        timestamp_ms: time_delta_ms,
        active_nodes: 1,
        convergence_error: 0.0001,
    }
}
