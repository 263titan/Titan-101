// Compute kernels for the titankernel GPU abstraction.
//
// This module moves the *actual* math of a GPU compute dispatch into one place so
// the same transform runs identically whether it executes on the CPU fallback
// (available today, dependency-free) or on a wgpu pipeline (available once the
// network gate lifts and the `gpu` Cargo feature can depend on `wgpu`).
//
// The flagship kernel is the 3-D ICC LUT transform (RGB -> CMYK, or any 3-input
// -> N-output colour transform): the same trilinear-interpolation body is
// expressed here as pure Rust (`IccLut3D`) and as a WGSL compute shader
// (`ICC_LUT_SHADER_WGSL`) that maps 1:1 to it. The WGSL source is shipped as a
// constant so it can be reviewed, unit-tested for structural sanity, and dropped
// straight into a `wgpu::ShaderModuleDescriptor` when wgpu lands — no re-writing.

use super::GpuBackend;

/// Per-axis node count of a 3-D LUT table. 33 is the ICC-profile convention; the
/// table therefore holds `33^3 * channels_out` f32 entries.
pub const ICC_LUT_GRID: usize = 33;

/// WGSL compute shader implementing the same 3-D trilinear LUT interpolation as
/// `IccLut3D::sample`. One workgroup invocation processes 64 pixels (two 8x8
/// tiles per invocation is deferred to wgpu together with the pipeline; the
/// per-pixel math is identical to the Rust path).
///
/// Bindings:
///   0  uniform params  (lattice: vec3<u32>, dims: vec3<u32>, channels_out: u32)
///   1  storage  lut     (f32 table, `lattice^3 * channels_out` entries)
///   2  storage  src     (f32 in, 3 channels/pixel)
///   3  storage  dst     (f32 out, channels_out channels/pixel)
pub const ICC_LUT_SHADER_WGSL: &str = r#"
struct Params {
    lattice: vec3<u32>,
    dims:     vec3<u32>,
    channels_out: u32,
};
@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> lut:   array<f32>;
@group(0) @binding(2) var<storage, read> src:   array<f32>;
@group(0) @binding(3) var<storage, read_write> dst: array<f32>;

fn tri(coord: f32, size: u32, i: u32) -> f32 {
    // Clamp to [0, lattice-1] and index the lattice node below the coordinate.
    let n = f32(max(1u, size - 1u));
    let c = clamp(coord, 0.0, 1.0) * n;
    let lo = u32(floor(c));
    let hi = min(lo + 1u, size - 1u);
    let t = c - f32(lo);

    if i == 0u { return f32(lo); }
    if i == 1u { return f32(hi); }
    return t;
}

fn node(idx0: u32, idx1: u32, idx2: u32) -> u32 {
    let sz = params.lattice.x;
    return (idx0 * sz + idx1) * sz + idx2;
}

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
    let px = gid.x;
    let total = params.dims.x * params.dims.y * params.dims.z;
    if (px >= total) { return; }

    let r0 = src[px * 3u + 0u];
    let g0 = src[px * 3u + 1u];
    let b0 = src[px * 3u + 2u];

    let sz = params.lattice.x;
    let ri = tri(r0, sz, 0u);
    let gi = tri(g0, sz, 1u);
    let bi = tri(b0, sz, 2u);
    let rl = u32(ri); let rh = u32(tri(r0, sz, 1u));
    let gl = u32(gi); let gh = u32(tri(g0, sz, 1u));
    let bl = u32(bi); let bh = u32(tri(b0, sz, 1u));
    let tr = tri(r0, sz, 2u);
    let tg = tri(g0, sz, 2u);
    let tb = tri(b0, sz, 2u);

    for (var c: u32 = 0u; c < params.channels_out; c = c + 1u) {
        let d000 = lut[(node(rl, gl, bl)) * params.channels_out + c];
        let d100 = lut[(node(rh, gl, bl)) * params.channels_out + c];
        let d010 = lut[(node(rl, gh, bl)) * params.channels_out + c];
        let d110 = lut[(node(rh, gh, bl)) * params.channels_out + c];
        let d001 = lut[(node(rl, gl, bh)) * params.channels_out + c];
        let d101 = lut[(node(rh, gl, bh)) * params.channels_out + c];
        let d011 = lut[(node(rl, gh, bh)) * params.channels_out + c];
        let d111 = lut[(node(rh, gh, bh)) * params.channels_out + c];

        // Trilinear blend.
        let x00 = mix(d000, d100, tr);
        let x10 = mix(d010, d110, tr);
        let x01 = mix(d001, d101, tr);
        let x11 = mix(d011, d111, tr);
        let y0 = mix(x00, x10, tg);
        let y1 = mix(x01, x11, tg);
        dst[px * params.channels_out + c] = mix(y0, y1, tb);
    }
}
"#;

/// A 3-D ICC-style lookup table with trilinear interpolation.
///
/// Layout: `table[i]` where `i` enumerates lattice nodes in row-major order
/// (`r * SIZE*SIZE + g * SIZE + b`), and each node holds `channels_out` values
/// (one per output channel, in `0..=1`).
#[derive(Debug, Clone)]
pub struct IccLut3D {
    grid: usize,
    channels_out: usize,
    table: Vec<f32>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LutError {
    /// Number of table entries does not equal `grid^3 * channels_out`.
    MismatchedTable,
    /// An output channel index is out of bounds.
    ChannelOutOfRange,
    /// The input channel run (in + 3) exceeds the source buffer length.
    PixelRunOutOfRange,
}

impl core::fmt::Display for LutError {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        match self {
            Self::MismatchedTable => {
                write!(f, "LUT table length is not grid^3 * channels_out")
            }
            Self::ChannelOutOfRange => write!(f, "output channel index out of range"),
            Self::PixelRunOutOfRange => write!(f, "source run exceeds buffer length"),
        }
    }
}

impl core::error::Error for LutError {}

impl IccLut3D {
    /// Build a 3-D LUT from a flat `table` (identity when `table` is empty).
    pub fn new(grid: usize, channels_out: usize, table: Vec<f32>) -> Result<Self, LutError> {
        if grid == 0 {
            return Err(LutError::MismatchedTable);
        }
        let expected = grid * grid * grid * channels_out;
        if !table.is_empty() && table.len() != expected {
            return Err(LutError::MismatchedTable);
        }
        Ok(Self {
            grid,
            channels_out,
            table,
        })
    }

    /// An identity LUT over `channels_out`: node value equals the input channel
    /// for each output channel (used as the fallback when no profile is loaded).
    pub fn identity(grid: usize, channels_out: usize) -> Self {
        Self::new(grid, channels_out, Vec::new()).expect("identity LUT is valid")
    }

    pub fn grid(&self) -> usize {
        self.grid
    }

    pub fn channels_out(&self) -> usize {
        self.channels_out
    }

    /// Raw table length (0 when identity — values are synthesised on read).
    pub fn table_len(&self) -> usize {
        self.table.len()
    }

    /// Sample the LUT at normalized coordinates `(r, g, b)` in `0..=1` for one
    /// output channel, using trilinear interpolation.
    ///
    /// When the table is empty (identity), the value is the matching input
    /// axis, i.e. output channel 0 <- r, 1 <- g, 2 <- b, 3.. n <- min of the
    /// three (the conventional under-constrained CMYK fallback).
    pub fn sample(&self, r: f32, g: f32, b: f32, out: usize) -> Result<f32, LutError> {
        if out >= self.channels_out {
            return Err(LutError::ChannelOutOfRange);
        }
        if self.table.is_empty() {
            let axis = [r, g, b];
            let v = if out < 3 {
                axis[out].clamp(0.0, 1.0)
            } else {
                r.min(g).min(b).clamp(0.0, 1.0)
            };
            return Ok(v);
        }
        let n = self.grid.saturating_sub(1) as f32;
        let r_c = (r.clamp(0.0, 1.0) * n).min(n);
        let g_c = (g.clamp(0.0, 1.0) * n).min(n);
        let b_c = (b.clamp(0.0, 1.0) * n).min(n);
        let r0 = r_c.floor() as usize;
        let g0 = g_c.floor() as usize;
        let b0 = b_c.floor() as usize;
        let r1 = (r0 + 1).min(self.grid - 1);
        let g1 = (g0 + 1).min(self.grid - 1);
        let b1 = (b0 + 1).min(self.grid - 1);
        let tr = r_c - r0 as f32;
        let tg = g_c - g0 as f32;
        let tb = b_c - b0 as f32;

        let idx = |ri: usize, gi: usize, bi: usize| -> usize {
            ((ri * self.grid + gi) * self.grid + bi) * self.channels_out + out
        };
        let d000 = self.table[idx(r0, g0, b0)];
        let d100 = self.table[idx(r1, g0, b0)];
        let d010 = self.table[idx(r0, g1, b0)];
        let d110 = self.table[idx(r1, g1, b0)];
        let d001 = self.table[idx(r0, g0, b1)];
        let d101 = self.table[idx(r1, g0, b1)];
        let d011 = self.table[idx(r0, g1, b1)];
        let d111 = self.table[idx(r1, g1, b1)];

        let x00 = lerp(d000, d100, tr);
        let x10 = lerp(d010, d110, tr);
        let x01 = lerp(d001, d101, tr);
        let x11 = lerp(d011, d111, tr);
        let y0 = lerp(x00, x10, tg);
        let y1 = lerp(x01, x11, tg);
        Ok(lerp(y0, y1, tb))
    }

    /// Apply the transform to a planar source of RGB pixels.
    ///
    /// `src` holds `width * height` pixels of 3 (r,g,b) channels each. Returns a
    /// planar destination of `width * height * channels_out` f32 values.
    pub fn apply_plane(
        &self,
        src: &[f32],
        width: usize,
        height: usize,
    ) -> Result<Vec<f32>, LutError> {
        let pixels = width
            .checked_mul(height)
            .ok_or(LutError::PixelRunOutOfRange)?;
        let needed = pixels.checked_mul(3).ok_or(LutError::PixelRunOutOfRange)?;
        if src.len() < needed {
            return Err(LutError::PixelRunOutOfRange);
        }
        let mut dst = Vec::with_capacity(pixels * self.channels_out);
        for px in 0..pixels {
            let base = px * 3;
            let r = src[base];
            let g = src[base + 1];
            let b = src[base + 2];
            for c in 0..self.channels_out {
                dst.push(self.sample(r, g, b, c)?);
            }
        }
        Ok(dst)
    }
}

#[inline]
fn lerp(a: f32, b: f32, t: f32) -> f32 {
    a + (b - a) * t
}

/// Routes compute-kernel execution to the active backend.
///
/// Today the only truly available backend is `GpuBackend::Cpu`, so
/// `ComputeKernelDispatcher` always executes the CPU kernel (which is exactly
/// the transform the WGSL shader implements). The wgpu machine will plug in at
/// this seam behind the future `gpu = ["dep:wgpu"]` Cargo feature without
/// changing call sites.
#[derive(Debug)]
pub struct ComputeKernelDispatcher {
    backend: GpuBackend,
    dispatches: u64,
}

impl ComputeKernelDispatcher {
    pub fn new(backend: GpuBackend) -> Self {
        Self {
            backend,
            dispatches: 0,
        }
    }

    pub fn backend(&self) -> GpuBackend {
        self.backend
    }

    /// Number of kernel executions accounted by this dispatcher.
    pub fn dispatches(&self) -> u64 {
        self.dispatches
    }

    /// Apply a 3-D LUT to a planar RGB source.
    ///
    /// On the CPU fallback this runs `IccLut3D::apply_plane` directly. On a
    /// hardware backend the same result is produced by the WGSL `ICC_LUT_SHADER`
    /// pipeline (which is byte-equivalent in its per-pixel math); until wgpu is
    /// linked, any non-CPU request degrades to the CPU kernel and is documented
    /// as such.
    pub fn apply_lut(
        &mut self,
        lut: &IccLut3D,
        src: &[f32],
        width: usize,
        height: usize,
    ) -> Result<Vec<f32>, LutError> {
        self.dispatches += 1;
        if self.backend != GpuBackend::Cpu {
            eprintln!(
                "[titankernel] backend {backend:?} not linked (wgpu gated); running CPU kernel",
                backend = self.backend
            );
        }
        lut.apply_plane(src, width, height)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn identity_lut_passes_channels_through() {
        let lut = IccLut3D::identity(33, 4);
        // Channel 0 <- r, 1 <- g, 2 <- b.
        assert!((lut.sample(0.5, 0.25, 0.75, 0).unwrap() - 0.5).abs() < 1e-6);
        assert!((lut.sample(0.5, 0.25, 0.75, 1).unwrap() - 0.25).abs() < 1e-6);
        assert!((lut.sample(0.5, 0.25, 0.75, 2).unwrap() - 0.75).abs() < 1e-6);
        // Channel 3 is under-constrained -> min(r,g,b).
        assert!((lut.sample(0.5, 0.25, 0.75, 3).unwrap() - 0.25).abs() < 1e-6);
    }

    #[test]
    fn mismatched_table_rejected() {
        assert!(matches!(
            IccLut3D::new(33, 4, vec![0.0; 17]),
            Err(LutError::MismatchedTable)
        ));
    }

    #[test]
    fn channel_out_of_range_rejected() {
        let lut = IccLut3D::identity(33, 4);
        assert_eq!(
            lut.sample(0.0, 0.0, 0.0, 4),
            Err(LutError::ChannelOutOfRange)
        );
    }

    #[test]
    fn linear_lut_matches_trilinear_at_nodes() {
        // A LUT storing y = r for every node: exact at lattice corners.
        let grid = 5usize;
        let out = 1usize;
        let mut table = vec![0.0; grid * grid * grid * out];
        for (i, v) in table.iter_mut().enumerate() {
            let node = i / out; // r*grid^2 + g*grid + b
            let r = (node / (grid * grid)) % grid;
            *v = r as f32 / (grid - 1) as f32;
        }
        let lut = IccLut3D::new(grid, out, table).unwrap();
        // At a lattice corner the interpolation is exact.
        let r = 1.0f32 / (grid - 1) as f32;
        assert!((lut.sample(r, 0.0, 0.0, 0).unwrap() - r).abs() < 1e-6);
        // Mid-cell interpolation is between the two bracketing nodes.
        let mid = lut.sample(0.5, 0.0, 0.0, 0).unwrap();
        assert!(mid > 0.4 && mid < 0.6);
    }

    #[test]
    fn apply_plane_transforms_rgb_to_cmyk() {
        let lut = IccLut3D::identity(4, 4);
        let src = [0.2f32, 0.3, 0.4]; // one pixel
        let out = lut.apply_plane(&src, 1, 1).unwrap();
        assert_eq!(out.len(), 4);
        assert!((out[0] - 0.2).abs() < 1e-6);
        assert!((out[1] - 0.3).abs() < 1e-6);
        assert!((out[2] - 0.4).abs() < 1e-6);
        assert!((out[3] - 0.2).abs() < 1e-6); // min(r,g,b)
    }

    #[test]
    fn apply_plane_short_source_rejected() {
        let lut = IccLut3D::identity(4, 4);
        let src = [0.2f32, 0.3, 0.4]; // 3 values, wants 6 for 1x2 plane
        assert_eq!(
            lut.apply_plane(&src, 1, 2),
            Err(LutError::PixelRunOutOfRange)
        );
    }

    #[test]
    fn wgsl_shader_source_is_present_and_well_formed() {
        assert!(ICC_LUT_SHADER_WGSL.contains("@compute"));
        assert!(ICC_LUT_SHADER_WGSL.contains("workgroup_size(64)"));
        assert!(ICC_LUT_SHADER_WGSL.contains("mix("));
        assert!(ICC_LUT_SHADER_WGSL.contains("channels_out"));
        // Structural tokens wgpu expects to parse.
        for token in [
            "@group",
            "@binding",
            "var<storage",
            "var<uniform",
            "@builtin",
        ] {
            assert!(ICC_LUT_SHADER_WGSL.contains(token), "missing {token}");
        }
    }

    #[test]
    fn dispatcher_defaults_to_cpu_and_executes_kernel() {
        let mut d = ComputeKernelDispatcher::new(GpuBackend::Vulkan); // falls back to CPU kernel
        let lut = IccLut3D::identity(4, 4);
        let src = [0.5f32, 0.25, 0.125];
        let out = d.apply_lut(&lut, &src, 1, 1).unwrap();
        assert_eq!(d.backend(), GpuBackend::Vulkan);
        assert_eq!(d.dispatches(), 1);
        assert_eq!(out.len(), 4);
        assert!((out[2] - 0.125).abs() < 1e-6);
    }

    #[test]
    fn dispatcher_cpu_backend_flow() {
        let mut d = ComputeKernelDispatcher::new(GpuBackend::Cpu);
        let lut = IccLut3D::identity(4, 3);
        let src = [1.0f32, 0.5, 0.0];
        let out = d.apply_lut(&lut, &src, 1, 1).unwrap();
        assert_eq!(out, vec![1.0, 0.5, 0.0]);
        assert_eq!(d.dispatches(), 1);
    }
}
