use serde::{Deserialize, Serialize};
use std::collections::HashMap;

// Compute kernels (3-D ICC LUT transform with a CPU fallback + WGSL shader).
// See `compute.rs` for the dependency-free kernel layer that wgpu will drive.
pub mod compute;

pub use compute::{ComputeKernelDispatcher, ICC_LUT_GRID, ICC_LUT_SHADER_WGSL, IccLut3D};
pub mod riemannian_geodesic;
pub use riemannian_geodesic::{
    LabPair, RIEMANNIAN_GEODESIC_WGSL, RiemannianBatchEvaluator, RiemannianBatchResult,
};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum GpuBackend {
    Cpu,
    Vulkan,
    Metal,
    Dx12,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum BufferUsage {
    Vertex,
    Index,
    Uniform,
    Storage,
    Staging,
    Transfer,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum MemoryProperty {
    DeviceLocal,
    HostVisible,
    HostCoherent,
    HostCached,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GpuDeviceInfo {
    pub name: String,
    pub backend: GpuBackend,
    pub vram_bytes: u64,
    pub compute_units: u32,
    pub max_texture_dim: u32,
    pub supports_compute: bool,
    pub supports_transfer: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BufferDescriptor {
    pub size: usize,
    pub usage: BufferUsage,
    pub memory: MemoryProperty,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Buffer {
    pub id: u64,
    pub size: usize,
    pub usage: BufferUsage,
    pub memory: MemoryProperty,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TextureDescriptor {
    pub width: u32,
    pub height: u32,
    pub depth: u32,
    pub format: PixelFormat,
    pub usage: BufferUsage,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum PixelFormat {
    Rgba8Unorm,
    Rgba16Float,
    Bgra8Unorm,
    R8Unorm,
    Rg16Float,
    Bgr8Unorm,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Texture {
    pub id: u64,
    pub width: u32,
    pub height: u32,
    pub depth: u32,
    pub format: PixelFormat,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ComputeDispatch {
    pub shader_id: u32,
    pub groups_x: u32,
    pub groups_y: u32,
    pub groups_z: u32,
    pub bindings: Vec<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GpuStats {
    pub buffers_allocated: u32,
    pub textures_allocated: u32,
    pub total_vram_used: u64,
    pub total_vram_available: u64,
    pub compute_dispatches: u64,
}

pub trait GpuBackendImpl: Send + Sync {
    fn info(&self) -> GpuDeviceInfo;
    fn create_buffer(&mut self, desc: &BufferDescriptor) -> Result<Buffer, String>;
    fn destroy_buffer(&mut self, id: u64) -> Result<(), String>;
    fn write_buffer(&mut self, id: u64, offset: usize, data: &[u8]) -> Result<(), String>;
    fn read_buffer(&mut self, id: u64, offset: usize, len: usize) -> Result<Vec<u8>, String>;
    fn create_texture(&mut self, desc: &TextureDescriptor) -> Result<Texture, String>;
    fn destroy_texture(&mut self, id: u64) -> Result<(), String>;
    fn dispatch_compute(&mut self, dispatch: &ComputeDispatch) -> Result<(), String>;
    fn flush(&mut self) -> Result<(), String>;
    fn stats(&self) -> GpuStats;
}

pub struct CpuBackend {
    buffers: HashMap<u64, Vec<u8>>,
    textures: HashMap<u64, Vec<u8>>,
    next_id: u64,
    dispatch_count: u64,
}

impl CpuBackend {
    pub fn new() -> Self {
        Self {
            buffers: HashMap::new(),
            textures: HashMap::new(),
            next_id: 1,
            dispatch_count: 0,
        }
    }

    fn alloc_id(&mut self) -> u64 {
        let id = self.next_id;
        self.next_id += 1;
        id
    }
}

impl Default for CpuBackend {
    fn default() -> Self {
        Self::new()
    }
}

impl GpuBackendImpl for CpuBackend {
    fn info(&self) -> GpuDeviceInfo {
        GpuDeviceInfo {
            name: "CPU Fallback".into(),
            backend: GpuBackend::Cpu,
            vram_bytes: u64::MAX,
            compute_units: num_cpus().max(1),
            max_texture_dim: 16384,
            supports_compute: true,
            supports_transfer: true,
        }
    }

    fn create_buffer(&mut self, desc: &BufferDescriptor) -> Result<Buffer, String> {
        let id = self.alloc_id();
        let mut data = vec![0u8; desc.size];
        if matches!(desc.usage, BufferUsage::Uniform) {
            data[0..4].copy_from_slice(&1.0f32.to_ne_bytes());
        }
        self.buffers.insert(id, data);
        Ok(Buffer {
            id,
            size: desc.size,
            usage: desc.usage,
            memory: desc.memory,
        })
    }

    fn destroy_buffer(&mut self, id: u64) -> Result<(), String> {
        self.buffers
            .remove(&id)
            .map(|_| ())
            .ok_or_else(|| format!("buffer {id} not found"))
    }

    fn write_buffer(&mut self, id: u64, offset: usize, data: &[u8]) -> Result<(), String> {
        let buf = self
            .buffers
            .get_mut(&id)
            .ok_or_else(|| format!("buffer {id} not found"))?;
        let end = offset + data.len();
        if end > buf.len() {
            return Err(format!("write exceeds buffer size: {end} > {}", buf.len()));
        }
        buf[offset..end].copy_from_slice(data);
        Ok(())
    }

    fn read_buffer(&mut self, id: u64, offset: usize, len: usize) -> Result<Vec<u8>, String> {
        let buf = self
            .buffers
            .get(&id)
            .ok_or_else(|| format!("buffer {id} not found"))?;
        let end = offset + len;
        if end > buf.len() {
            return Err(format!("read exceeds buffer size: {end} > {}", buf.len()));
        }
        Ok(buf[offset..end].to_vec())
    }

    fn create_texture(&mut self, desc: &TextureDescriptor) -> Result<Texture, String> {
        let id = self.alloc_id();
        let bpp = pixel_format_bytes(desc.format);
        let size = (desc.width as usize) * (desc.height as usize) * (desc.depth as usize) * bpp;
        self.textures.insert(id, vec![0u8; size]);
        Ok(Texture {
            id,
            width: desc.width,
            height: desc.height,
            depth: desc.depth,
            format: desc.format,
        })
    }

    fn destroy_texture(&mut self, id: u64) -> Result<(), String> {
        self.textures
            .remove(&id)
            .map(|_| ())
            .ok_or_else(|| format!("texture {id} not found"))
    }

    fn dispatch_compute(&mut self, _dispatch: &ComputeDispatch) -> Result<(), String> {
        self.dispatch_count += 1;
        Ok(())
    }

    fn flush(&mut self) -> Result<(), String> {
        Ok(())
    }

    fn stats(&self) -> GpuStats {
        let vram_used: u64 = self.buffers.values().map(|b| b.len() as u64).sum();
        let tex_used: u64 = self.textures.values().map(|t| t.len() as u64).sum();
        GpuStats {
            buffers_allocated: self.buffers.len() as u32,
            textures_allocated: self.textures.len() as u32,
            total_vram_used: vram_used + tex_used,
            total_vram_available: u64::MAX,
            compute_dispatches: self.dispatch_count,
        }
    }
}

fn pixel_format_bytes(fmt: PixelFormat) -> usize {
    match fmt {
        PixelFormat::Rgba8Unorm | PixelFormat::Bgra8Unorm | PixelFormat::Bgr8Unorm => 4,
        PixelFormat::R8Unorm => 1,
        PixelFormat::Rg16Float => 4,
        PixelFormat::Rgba16Float => 8,
    }
}

fn num_cpus() -> u32 {
    std::thread::available_parallelism()
        .map(|n| n.get() as u32)
        .unwrap_or(1)
}

pub fn create_backend(preferred: GpuBackend) -> Box<dyn GpuBackendImpl> {
    match preferred {
        GpuBackend::Cpu => Box::new(CpuBackend::new()),
        _ => {
            eprintln!("[titankernel] GPU backend {preferred:?} not available, falling back to CPU");
            Box::new(CpuBackend::new())
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cpu_backend_info() {
        let b = CpuBackend::new();
        let info = b.info();
        assert_eq!(info.backend, GpuBackend::Cpu);
        assert!(info.supports_compute);
    }

    #[test]
    fn create_and_destroy_buffer() {
        let mut b = CpuBackend::new();
        let buf = b
            .create_buffer(&BufferDescriptor {
                size: 1024,
                usage: BufferUsage::Storage,
                memory: MemoryProperty::HostVisible,
            })
            .unwrap();
        assert_eq!(buf.size, 1024);
        assert!(b.destroy_buffer(buf.id).is_ok());
        assert!(b.destroy_buffer(buf.id).is_err());
    }

    #[test]
    fn buffer_write_read() {
        let mut b = CpuBackend::new();
        let buf = b
            .create_buffer(&BufferDescriptor {
                size: 256,
                usage: BufferUsage::Storage,
                memory: MemoryProperty::HostVisible,
            })
            .unwrap();
        b.write_buffer(buf.id, 0, b"hello kernel").unwrap();
        let data = b.read_buffer(buf.id, 0, 12).unwrap();
        assert_eq!(&data, b"hello kernel");
    }

    #[test]
    fn buffer_write_out_of_bounds() {
        let mut b = CpuBackend::new();
        let buf = b
            .create_buffer(&BufferDescriptor {
                size: 8,
                usage: BufferUsage::Vertex,
                memory: MemoryProperty::DeviceLocal,
            })
            .unwrap();
        assert!(b.write_buffer(buf.id, 0, &[0; 16]).is_err());
    }

    #[test]
    fn create_texture() {
        let mut b = CpuBackend::new();
        let tex = b
            .create_texture(&TextureDescriptor {
                width: 100,
                height: 100,
                depth: 1,
                format: PixelFormat::Rgba8Unorm,
                usage: BufferUsage::Storage,
            })
            .unwrap();
        assert_eq!(tex.width, 100);
        assert!(b.destroy_texture(tex.id).is_ok());
    }

    #[test]
    fn dispatch_compute() {
        let mut b = CpuBackend::new();
        b.dispatch_compute(&ComputeDispatch {
            shader_id: 0,
            groups_x: 1,
            groups_y: 1,
            groups_z: 1,
            bindings: vec![],
        })
        .unwrap();
        assert_eq!(b.stats().compute_dispatches, 1);
    }

    #[test]
    fn stats_tracking() {
        let mut b = CpuBackend::new();
        let s = b.stats();
        assert_eq!(s.buffers_allocated, 0);
        assert_eq!(s.total_vram_used, 0);

        let buf = b
            .create_buffer(&BufferDescriptor {
                size: 4096,
                usage: BufferUsage::Storage,
                memory: MemoryProperty::DeviceLocal,
            })
            .unwrap();
        let s = b.stats();
        assert_eq!(s.buffers_allocated, 1);
        assert_eq!(s.total_vram_used, 4096);

        b.destroy_buffer(buf.id).unwrap();
        let s = b.stats();
        assert_eq!(s.buffers_allocated, 0);
        assert_eq!(s.total_vram_used, 0);
    }

    #[test]
    fn create_backend_factory() {
        let b = create_backend(GpuBackend::Cpu);
        assert_eq!(b.info().backend, GpuBackend::Cpu);

        let b = create_backend(GpuBackend::Vulkan);
        assert_eq!(b.info().backend, GpuBackend::Cpu);
    }
}
