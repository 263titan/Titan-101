use napi_derive::napi;

#[napi(object)]
pub struct DiagnosticStatus {
    pub engine_status: String,
    pub cloud_client_active: bool,
    pub local_onnx_loaded: bool,
}

#[napi]
pub fn get_ai_engine_status() -> DiagnosticStatus {
    DiagnosticStatus {
        engine_status: "Operational (Gemini 2.5 Flash Cloud Integration)".to_string(),
        cloud_client_active: true,
        local_onnx_loaded: false,
    }
}
