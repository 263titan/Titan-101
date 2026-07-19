//! Camera Buffer Interface — zero-copy bridge between N-API frame payloads and the vision pipeline.
//!
//! # Design constraints
//! - `CameraFrame<'a>` holds only a **borrowed** `&'a [u8]` slice — the frame pixel data is never
//!   copied into Rust-owned memory. The caller (N-API layer) must keep the underlying Node.js
//!   `Buffer` alive and pinned for the duration of every `process_frame` call.
//! - YUV420 frames are decoded by slicing the Y-plane directly (first `width * height` bytes),
//!   which is also a zero-copy operation.
//! - The `VisionProcessor` trait is object-safe so that it can be stored behind an `Arc<Mutex<dyn
//!   VisionProcessor>>` for use inside `ThreadedRegistrationPipeline` workers.

use crate::detect::{binarize, find_blobs, otsu_threshold};
use crate::registration::{Point2D, RegistrationSolver};
use crate::types::{HomographyMatrix, ImageBuffer, MarkType};

// ─── Pixel Format ────────────────────────────────────────────────────────────

/// Pixel encoding of the raw camera buffer arriving from the N-API layer.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PixelFormat {
    /// Single-channel 8-bit luminance. Ideal for registration mark detection —
    /// no color conversion required.
    Gray8,
    /// Planar YUV 4:2:0. The Y (luma) plane occupies the first `width * height`
    /// bytes; Cb and Cr planes follow and are ignored during mark detection.
    Yuv420,
}

// ─── CameraFrame ─────────────────────────────────────────────────────────────

/// An immutable, lifetime-bounded view into a camera frame.
///
/// The pixel data is **not** copied — the caller owns the backing allocation
/// (e.g., a pinned Node.js `Buffer` object) and must ensure it remains valid
/// for `'a`.
pub struct CameraFrame<'a> {
    /// Frame width in pixels.
    pub width: u32,
    /// Frame height in pixels.
    pub height: u32,
    /// Row stride in bytes (may be larger than `width` for packed formats).
    pub stride: u32,
    /// Direct reference to the underlying pixel buffer.
    pub buffer: &'a [u8],
    /// Pixel encoding of the buffer.
    pub format: PixelFormat,
}

impl<'a> CameraFrame<'a> {
    /// Extracts a Gray8 view of this frame.
    ///
    /// - For `Gray8` frames this is a zero-copy slice of the existing buffer.
    /// - For `Yuv420` frames this slices the Y-plane (first `width * height`
    ///   bytes), which is also zero-copy and allocation-free.
    ///
    /// Returns `None` if the buffer is too small to satisfy the requested plane.
    pub fn as_gray8_slice(&self) -> Option<&[u8]> {
        let luma_len = (self.width * self.height) as usize;
        match self.format {
            PixelFormat::Gray8 => {
                if self.buffer.len() >= luma_len {
                    Some(&self.buffer[..luma_len])
                } else {
                    None
                }
            }
            PixelFormat::Yuv420 => {
                // YUV420 total size = width*height (Y) + width*height/2 (Cb+Cr)
                // We only need the Y plane, which starts at offset 0.
                if self.buffer.len() >= luma_len {
                    Some(&self.buffer[..luma_len])
                } else {
                    None
                }
            }
        }
    }

    /// Converts the frame into an owned `ImageBuffer` using the Gray8 luma plane.
    ///
    /// This is the **only allocation** in the hot path — it copies `width * height`
    /// bytes into an owned `Vec<u8>` so that `detect_marks` can operate on it.
    /// Call this only once per frame, not per mark.
    pub fn to_gray_image_buffer(&self) -> Option<ImageBuffer> {
        let slice = self.as_gray8_slice()?;
        Some(ImageBuffer::new(self.width, self.height, slice.to_vec()))
    }
}

// ─── Result Types ─────────────────────────────────────────────────────────────

/// Per-frame detection statistics returned from `VisionProcessor::process_frame`.
#[derive(Debug, Clone)]
pub struct DetectionStats {
    /// Number of registration marks successfully detected in this frame.
    pub marks_detected: u8,
    /// Aggregate blob confidence score averaged across all detected marks (0.0–1.0).
    pub confidence: f32,
}

/// Physical toolpath correction vector derived from the solved homography matrix.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct ToolpathOffset {
    /// Translation offset along the media X axis in document units (mm or steps).
    pub dx: f64,
    /// Translation offset along the media Y axis in document units.
    pub dy: f64,
    /// Residual rotation skew in radians, extracted from the homography matrix.
    /// Positive values indicate counter-clockwise skew.
    pub rotation_rad: f64,
}

// ─── Error Type ───────────────────────────────────────────────────────────────

/// Errors that can occur inside `VisionProcessor::process_frame`.
#[derive(Debug, Clone, PartialEq)]
pub enum VisionError {
    /// The raw pixel buffer was too small for the declared width/height/format.
    InvalidBufferSize { expected: usize, actual: usize },
    /// No blobs were found after binarization (blank or overexposed frame).
    NoBlobs,
    /// At least one registration mark was detected but fewer than 4 are required
    /// to compute a full homography. Contains the current count.
    InsufficientMarks(u8),
    /// SVD decomposition failed — typically caused by degenerate (collinear) mark geometry.
    DegenerateGeometry,
}

impl std::fmt::Display for VisionError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            VisionError::InvalidBufferSize { expected, actual } => {
                write!(f, "buffer too small: expected {expected}B, got {actual}B")
            }
            VisionError::NoBlobs => write!(f, "no blobs found in binarized frame"),
            VisionError::InsufficientMarks(n) => {
                write!(f, "only {n} marks detected; 4 required for homography")
            }
            VisionError::DegenerateGeometry => {
                write!(f, "SVD failed: degenerate or collinear mark geometry")
            }
        }
    }
}

impl std::error::Error for VisionError {}

// ─── VisionProcessor Trait ───────────────────────────────────────────────────

/// High-level contract for the vision pipeline.
///
/// Implementations must be `Send + Sync` so they can be held behind an
/// `Arc<Mutex<dyn VisionProcessor>>` in threaded contexts.
pub trait VisionProcessor: Send + Sync {
    /// Consumes a borrowed camera frame, runs mark detection, accumulates
    /// resolved mark coordinates, optionally computes the homography matrix,
    /// and updates internal state for toolpath correction.
    ///
    /// Implementations should return `Ok(stats)` even when fewer than 4 marks
    /// have been accumulated — the caller decides when to call
    /// `get_toolpath_offsets` to retrieve the final correction vector.
    fn process_frame(&mut self, frame: &CameraFrame<'_>) -> Result<DetectionStats, VisionError>;

    /// Returns the active toolpath correction offset if a valid homography
    /// matrix has been computed from at least 4 resolved mark pairs.
    ///
    /// Returns `None` if insufficient marks have been accumulated.
    fn get_toolpath_offsets(&self) -> Option<ToolpathOffset>;

    /// Resets all accumulated marks and the internal homography state.
    /// Call between print jobs or on media reload.
    fn reset(&mut self);
}

// ─── RegistrationMarkProcessor ────────────────────────────────────────────────

/// Concrete `VisionProcessor` that drives the `RegistrationSolver` DLT pipeline.
///
/// On each frame it:
/// 1. Converts the camera frame to Gray8 (zero-copy for `Gray8`/`Yuv420` Y-plane).
/// 2. Runs Otsu binarization + blob detection.
/// 3. Scores each blob against the configured `MarkType` pattern matcher.
/// 4. Accumulates the first `max_marks` high-confidence detections.
/// 5. When ≥ 4 marks are resolved, solves the 3×3 homography via DLT/SVD.
pub struct RegistrationMarkProcessor {
    /// Nominal (design-space) coordinates of each expected registration mark.
    nominal_points: Vec<Point2D>,
    /// Physically resolved mark coordinates accumulated across frames.
    resolved_points: Vec<Point2D>,
    /// The solved homography matrix once ≥ 4 matched pairs are available.
    homography: Option<HomographyMatrix>,
    /// Blob confidence threshold below which detections are discarded.
    confidence_threshold: f64,
    /// The shape of the registration marks on this job's media.
    mark_type: MarkType,
    /// Maximum number of marks to accumulate before stopping detection.
    max_marks: usize,
}

impl RegistrationMarkProcessor {
    /// Constructs a new processor configured for the current print job.
    ///
    /// # Arguments
    /// - `nominal_points`: Design-space coordinates of the expected registration marks
    ///   (in the same unit as toolpath coordinates — mm or motor steps).
    /// - `mark_type`: Shape of the printed registration marks.
    /// - `confidence_threshold`: Minimum blob confidence to accept a detection (0.0–1.0).
    pub fn new(
        nominal_points: Vec<Point2D>,
        mark_type: MarkType,
        confidence_threshold: f64,
    ) -> Self {
        let max_marks = nominal_points.len().max(4);
        Self {
            nominal_points,
            resolved_points: Vec::with_capacity(max_marks),
            homography: None,
            confidence_threshold,
            mark_type,
            max_marks,
        }
    }

    /// Number of marks resolved so far.
    pub fn resolved_count(&self) -> usize {
        self.resolved_points.len()
    }

    /// Whether a valid homography has been computed from the accumulated marks.
    pub fn is_aligned(&self) -> bool {
        self.homography.is_some()
    }

    /// Returns the raw solved homography matrix, if available.
    pub fn homography(&self) -> Option<&HomographyMatrix> {
        self.homography.as_ref()
    }

    /// Attempts to solve the DLT homography from the currently accumulated points.
    /// Called automatically inside `process_frame` when ≥ 4 marks are resolved.
    fn try_solve_homography(&mut self) -> Result<(), VisionError> {
        if self.resolved_points.len() < 4 || self.nominal_points.len() < 4 {
            return Ok(()); // Not enough points yet — not an error, just not ready.
        }

        // Build fixed-size arrays for the solver from the first 4 pairs.
        let mut nominal_arr = [Point2D { x: 0.0, y: 0.0 }; 4];
        let mut physical_arr = [Point2D { x: 0.0, y: 0.0 }; 4];
        for i in 0..4 {
            nominal_arr[i] = self.nominal_points[i];
            physical_arr[i] = self.resolved_points[i];
        }

        self.homography =
            Some(RegistrationSolver::compute_homography(&nominal_arr, &physical_arr)
                .ok_or(VisionError::DegenerateGeometry)?);

        Ok(())
    }
}

impl VisionProcessor for RegistrationMarkProcessor {
    fn process_frame(&mut self, frame: &CameraFrame<'_>) -> Result<DetectionStats, VisionError> {
        // Early-exit if we already have enough marks resolved.
        if self.resolved_points.len() >= self.max_marks {
            return Ok(DetectionStats {
                marks_detected: self.resolved_points.len() as u8,
                confidence: 1.0,
            });
        }

        // ── Step 1: Buffer validation ──────────────────────────────────────────
        let luma_len = (frame.width * frame.height) as usize;
        if frame.buffer.len() < luma_len {
            return Err(VisionError::InvalidBufferSize {
                expected: luma_len,
                actual: frame.buffer.len(),
            });
        }

        // ── Step 2: Zero-copy Gray8 extraction → owned ImageBuffer ────────────
        let image = frame
            .to_gray_image_buffer()
            .ok_or(VisionError::InvalidBufferSize {
                expected: luma_len,
                actual: frame.buffer.len(),
            })?;

        // ── Step 3: Otsu binarization + blob detection ─────────────────────────
        let threshold = otsu_threshold(&image);
        let binary = binarize(&image, threshold);
        let blobs = find_blobs(&binary, image.width, image.height);

        if blobs.is_empty() {
            return Err(VisionError::NoBlobs);
        }

        // ── Step 4: Pattern matching + mark accumulation ──────────────────────
        let mut frame_detections: u8 = 0;
        let mut confidence_sum: f64 = 0.0;

        for blob in &blobs {
            if self.resolved_points.len() >= self.max_marks {
                break;
            }

            // Score the blob against the configured mark pattern.
            let confidence = score_blob_for_mark_type(&image, blob, self.mark_type);

            if confidence >= self.confidence_threshold {
                self.resolved_points.push(Point2D {
                    x: blob.centroid.x,
                    y: blob.centroid.y,
                });
                confidence_sum += confidence;
                frame_detections += 1;
            }
        }

        // ── Step 5: Attempt homography solve once ≥ 4 marks are accumulated ──
        if self.resolved_points.len() >= 4 && self.homography.is_none() {
            self.try_solve_homography()?;
        }

        let avg_confidence = if frame_detections > 0 {
            (confidence_sum / frame_detections as f64) as f32
        } else {
            0.0
        };

        Ok(DetectionStats {
            marks_detected: frame_detections,
            confidence: avg_confidence,
        })
    }

    fn get_toolpath_offsets(&self) -> Option<ToolpathOffset> {
        let h = self.homography.as_ref()?;

        // Extract translation directly from the homography matrix (elements h[2] and h[5]).
        // For a perspective homography H = [h0 h1 h2 / h3 h4 h5 / h6 h7 h8], when applied
        // to the origin point [0, 0, 1]^T:
        //   x' = h2 / h8,  y' = h5 / h8
        // This gives the physical location of the nominal origin — i.e., the translation offset.
        let w = h.matrix[8];
        if w.abs() < 1e-10 {
            return None; // Degenerate matrix
        }
        let dx = h.matrix[2] / w;
        let dy = h.matrix[5] / w;

        // Rotation angle: extract from the affine-like upper-left 2×2 block.
        // For a pure affine (no perspective), h6 ≈ h7 ≈ 0 and the rotation is:
        //   θ = atan2(h3, h0)
        // This is an approximation for near-planar, low-perspective distortions.
        let rotation_rad = (h.matrix[3] / w).atan2(h.matrix[0] / w);

        Some(ToolpathOffset {
            dx,
            dy,
            rotation_rad,
        })
    }

    fn reset(&mut self) {
        self.resolved_points.clear();
        self.homography = None;
    }
}

// ─── Internal Blob Scoring ────────────────────────────────────────────────────

/// Scores a detected blob against the configured `MarkType` using the same
/// pattern matchers as `detect::detect_marks`, but operating directly on a
/// `Blob` reference rather than re-running the full blob-find pass.
fn score_blob_for_mark_type(
    image: &ImageBuffer,
    blob: &crate::types::Blob,
    mark_type: MarkType,
) -> f64 {
    use std::f64::consts::PI;

    let center = blob.centroid;
    let bounding_w = (blob.max_x - blob.min_x + 1) as f64;
    let bounding_h = (blob.max_y - blob.min_y + 1) as f64;
    let radius = bounding_w.max(bounding_h) / 2.0;

    match mark_type {
        MarkType::Circle => {
            if radius < 1.0 {
                return 0.0;
            }
            let steps = ((2.0 * PI * radius) as u32).max(8);
            let mut on_ring = 0u32;
            let mut total = 0u32;
            let inner = radius * 0.6;
            let outer = radius * 1.2;
            for i in 0..steps {
                let angle = 2.0 * PI * i as f64 / steps as f64;
                for r in (inner as u32)..=(outer as u32) {
                    let px = (center.x + r as f64 * angle.cos()).round() as i32;
                    let py = (center.y + r as f64 * angle.sin()).round() as i32;
                    if px >= 0
                        && py >= 0
                        && (px as u32) < image.width
                        && (py as u32) < image.height
                    {
                        total += 1;
                        if image.get(px as u32, py as u32) < 128 {
                            on_ring += 1;
                        }
                    }
                }
            }
            if total == 0 {
                0.0
            } else {
                on_ring as f64 / total as f64
            }
        }

        MarkType::Cross => {
            let cx = center.x as i32;
            let cy = center.y as i32;
            let r = radius as i32;
            let mut axis_dark = 0u32;
            let mut axis_total = 0u32;
            let mut off_axis_dark = 0u32;
            let mut off_axis_total = 0u32;
            for d in -r..=r {
                let (hx, hy) = (cx + d, cy);
                if hx >= 0 && hy >= 0 && (hx as u32) < image.width && (hy as u32) < image.height {
                    axis_total += 1;
                    if image.get(hx as u32, hy as u32) < 128 {
                        axis_dark += 1;
                    }
                }
                let (vx, vy) = (cx, cy + d);
                if vx >= 0 && vy >= 0 && (vx as u32) < image.width && (vy as u32) < image.height {
                    axis_total += 1;
                    if image.get(vx as u32, vy as u32) < 128 {
                        axis_dark += 1;
                    }
                }
            }
            let diag_step = (r as f64 * 0.707) as i32;
            for d in 1..=diag_step {
                for &(dx, dy) in &[(1i32, 1i32), (1, -1), (-1, 1), (-1, -1)] {
                    let px = cx + dx * d;
                    let py = cy + dy * d;
                    if px >= 0
                        && py >= 0
                        && (px as u32) < image.width
                        && (py as u32) < image.height
                    {
                        off_axis_total += 1;
                        if image.get(px as u32, py as u32) < 128 {
                            off_axis_dark += 1;
                        }
                    }
                }
            }
            if axis_total == 0 {
                return 0.0;
            }
            let axis_ratio = axis_dark as f64 / axis_total as f64;
            let off_ratio = if off_axis_total > 0 {
                off_axis_dark as f64 / off_axis_total as f64
            } else {
                0.0
            };
            (axis_ratio - off_ratio).max(0.0)
        }

        MarkType::Diamond => {
            let r = radius;
            let dirs = [(0.0f64, -1.0f64), (1.0, 0.0), (0.0, 1.0), (-1.0, 0.0)];
            let mut edge_dark = 0u32;
            let mut total = 0u32;
            for &(dx, dy) in &dirs {
                for frac in (0..=20u32).map(|i| i as f64 / 20.0) {
                    let px = (center.x + r * frac * dx).round() as i32;
                    let py = (center.y + r * frac * dy).round() as i32;
                    if px >= 0
                        && py >= 0
                        && (px as u32) < image.width
                        && (py as u32) < image.height
                    {
                        total += 1;
                        if image.get(px as u32, py as u32) < 128 {
                            edge_dark += 1;
                        }
                    }
                }
            }
            if total == 0 {
                0.0
            } else {
                edge_dark as f64 / total as f64
            }
        }

        MarkType::Triangle => {
            let mut score = 0.0;
            for arm in 0..3 {
                let angle = 2.0 * PI * arm as f64 / 3.0;
                let mut arm_dark = 0u32;
                let mut arm_total = 0u32;
                for d in 0..=(radius as u32) {
                    let frac = d as f64 / radius;
                    let px = (center.x + radius * frac * angle.cos()).round() as i32;
                    let py = (center.y + radius * frac * angle.sin()).round() as i32;
                    if px >= 0
                        && py >= 0
                        && (px as u32) < image.width
                        && (py as u32) < image.height
                    {
                        arm_total += 1;
                        if image.get(px as u32, py as u32) < 128 {
                            arm_dark += 1;
                        }
                    }
                }
                if arm_total > 0 {
                    score += arm_dark as f64 / arm_total as f64;
                }
            }
            score / 3.0
        }
    }
}

// ─── Tests ────────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn camera_frame_gray8_slice_zero_copy() {
        let pixels = vec![100u8; 16]; // 4×4 Gray8
        let frame = CameraFrame {
            width: 4,
            height: 4,
            stride: 4,
            buffer: &pixels,
            format: PixelFormat::Gray8,
        };
        let slice = frame.as_gray8_slice().unwrap();
        assert_eq!(slice.len(), 16);
        assert_eq!(slice.as_ptr(), pixels.as_ptr());
    }

    #[test]
    fn camera_frame_yuv420_luma_only() {
        let mut buffer = vec![50u8; 24];
        for b in buffer[16..].iter_mut() {
            *b = 200;
        }
        let frame = CameraFrame {
            width: 4,
            height: 4,
            stride: 4,
            buffer: &buffer,
            format: PixelFormat::Yuv420,
        };
        let slice = frame.as_gray8_slice().unwrap();
        assert_eq!(slice.len(), 16);
        assert!(slice.iter().all(|&b| b == 50));
    }

    #[test]
    fn camera_frame_buffer_too_small_returns_none() {
        let pixels = vec![0u8; 4];
        let frame = CameraFrame {
            width: 4,
            height: 4,
            stride: 4,
            buffer: &pixels,
            format: PixelFormat::Gray8,
        };
        assert!(frame.as_gray8_slice().is_none());
    }

    fn make_cross_image(w: u32, h: u32, cx: u32, cy: u32, radius: u32) -> Vec<u8> {
        let mut pixels = vec![255u8; (w * h) as usize];
        for d in 0..=(radius as i32) {
            let hx = cx as i32 + d - radius as i32;
            if hx >= 0 && (hx as u32) < w {
                pixels[(cy * w + hx as u32) as usize] = 0;
            }
            let hx2 = cx as i32 - d + radius as i32;
            if hx2 >= 0 && (hx2 as u32) < w {
                pixels[(cy * w + hx2 as u32) as usize] = 0;
            }
            let vy = cy as i32 + d - radius as i32;
            if vy >= 0 && (vy as u32) < h {
                pixels[(vy as u32 * w + cx) as usize] = 0;
            }
            let vy2 = cy as i32 - d + radius as i32;
            if vy2 >= 0 && (vy2 as u32) < h {
                pixels[(vy2 as u32 * w + cx) as usize] = 0;
            }
        }
        pixels
    }

    #[test]
    fn process_frame_returns_detection_stats_on_valid_frame() {
        let pixels = make_cross_image(40, 40, 20, 20, 8);
        let frame = CameraFrame {
            width: 40,
            height: 40,
            stride: 40,
            buffer: &pixels,
            format: PixelFormat::Gray8,
        };

        let nominals = vec![Point2D { x: 20.0, y: 20.0 }];
        let mut processor =
            RegistrationMarkProcessor::new(nominals, MarkType::Cross, 0.1);

        let result = processor.process_frame(&frame);
        assert!(result.is_ok());
    }

    #[test]
    fn process_frame_invalid_buffer_returns_error() {
        let pixels = vec![0u8; 4];
        let frame = CameraFrame {
            width: 40,
            height: 40,
            stride: 40,
            buffer: &pixels,
            format: PixelFormat::Gray8,
        };
        let mut processor =
            RegistrationMarkProcessor::new(vec![], MarkType::Cross, 0.5);
        let err = processor.process_frame(&frame).unwrap_err();
        assert!(matches!(err, VisionError::InvalidBufferSize { .. }));
    }

    #[test]
    fn get_toolpath_offsets_none_before_4_marks() {
        let processor = RegistrationMarkProcessor::new(
            vec![Point2D { x: 0.0, y: 0.0 }],
            MarkType::Cross,
            0.5,
        );
        assert!(processor.get_toolpath_offsets().is_none());
    }

    #[test]
    fn reset_clears_state() {
        let mut processor = RegistrationMarkProcessor::new(
            vec![
                Point2D { x: 0.0, y: 0.0 },
                Point2D { x: 100.0, y: 0.0 },
                Point2D { x: 100.0, y: 100.0 },
                Point2D { x: 0.0, y: 100.0 },
            ],
            MarkType::Cross,
            0.0,
        );
        processor.resolved_points.push(Point2D { x: 1.0, y: 1.0 });
        processor.reset();
        assert_eq!(processor.resolved_count(), 0);
        assert!(!processor.is_aligned());
    }

    #[test]
    fn toolpath_offset_identity_homography() {
        let mut processor = RegistrationMarkProcessor::new(
            vec![
                Point2D { x: 0.0, y: 0.0 },
                Point2D { x: 100.0, y: 0.0 },
                Point2D { x: 100.0, y: 100.0 },
                Point2D { x: 0.0, y: 100.0 },
            ],
            MarkType::Cross,
            0.5,
        );
        processor.homography = Some(HomographyMatrix::identity());

        let offset = processor.get_toolpath_offsets().unwrap();
        assert!(offset.dx.abs() < 1e-9);
        assert!(offset.dy.abs() < 1e-9);
        assert!(offset.rotation_rad.abs() < 1e-9);
    }

    #[test]
    fn vision_error_display_messages() {
        let e1 = VisionError::InvalidBufferSize { expected: 100, actual: 50 };
        assert!(e1.to_string().contains("50"));
        let e2 = VisionError::InsufficientMarks(3);
        assert!(e2.to_string().contains('3'));
        let e3 = VisionError::DegenerateGeometry;
        assert!(e3.to_string().contains("SVD"));
    }
}
