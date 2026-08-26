use napi_derive::napi;

#[napi(object)]
pub struct KernelInfo {
    pub backend_type: String,
    pub is_cpu_fallback: bool,
    pub compute_units: u32,
}

#[napi]
pub fn get_kernel_info() -> KernelInfo {
    KernelInfo {
        backend_type: "CPU Fallback (Vulkan/Metal/DX12 stubs pending)".to_string(),
        is_cpu_fallback: true,
        compute_units: num_cpus::get() as u32,
    }
}
