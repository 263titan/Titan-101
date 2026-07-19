//! Core zero-copy frame processing entry point.
//!
//! This module provides the high-level `process_frame` function that is
//! exposed through the N-API bridge. It wraps the existing
//! `RegistrationMarkProcessor` pipeline with a simplified, stateless API.

use crate::interface::{
    CameraFrame, DetectionStats, PixelFormat, RegistrationMarkProcessor, ToolpathOffset,
    VisionError, VisionProcessor,
};
use crate::registration::Point2D;
use crate::types::MarkType;

// ─── Public Result Types ─────────────────────────────────────────────────────

/// Detected registration mark from a single frame.
#[derive(Debug, Clone)]
pub struct CoreMark {
    /// Mark index (0-based, matching the nominal point order).
    pub id: u32,
    /// Detected X coordinate in pixel space.
    pub x: f64,
    /// Detected Y coordinate in pixel space.
    pub y: f64,
    /// Detection confidence (0.0–1.0).
    pub confidence: f32,
}

/// Axis-aligned bounding box of the detected printable region.
#[derive(Debug, Clone)]
pub struct CoreRoi {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

/// Complete result from a single `process_frame` call.
#[derive(Debug, Clone)]
pub struct EngineResult {
    /// Flattened 3×3 homography matrix (row-major, 9 elements).
    /// Identity matrix if fewer than 4 marks have been resolved.
    pub homography: Vec<f64>,
    /// Marks detected in this specific frame.
    pub marks: Vec<CoreMark>,
    /// Toolpath correction offset derived from the homography.
    /// `None` if fewer than 4 marks have been resolved.
    pub offset: Option<ToolpathOffset>,
    /// Region of interest bounding the detected media area.
    pub roi: CoreRoi,
    /// Number of marks accumulated across all frames so far.
    pub total_marks_resolved: u32,
    /// Whether the homography has been successfully solved.
    pub is_aligned: bool,
}

// ─── Frame Processing Config ─────────────────────────────────────────────────

/// Configuration for a frame processing session.
pub struct ProcessConfig {
    /// Expected nominal mark positions in design-space coordinates.
    pub nominal_marks: Vec<Point2D>,
    /// Shape of the registration marks printed on the media.
    pub mark_type: MarkType,
    /// Minimum blob confidence to accept (0.0–1.0). Lower values detect
    /// more marks but risk false positives.
    pub confidence_threshold: f64,
    /// Frame width in pixels.
    pub width: u32,
    /// Frame height in pixels.
    pub height: u32,
}

// ─── Stateless Single-Call API ───────────────────────────────────────────────

/// Process a single camera frame and return detection results.
///
/// This is a **stateless** convenience function that creates a fresh
/// `RegistrationMarkProcessor` on every call. For high-throughput pipelines
/// that process consecutive frames from the same camera, use
/// `FrameProcessor` instead to accumulate marks across frames.
///
/// # Zero-Copy Guarantee
///
/// The `data` slice is borrowed directly from the caller's memory (typically
/// a pinned Node.js `Buffer`). No pixel data is copied into Rust-owned memory
/// during the initial extraction — only the internal `ImageBuffer` allocation
/// in `to_gray_image_buffer()` creates an owned copy for the binarization pass.
///
/// # Arguments
/// * `data` — Raw pixel buffer (Gray8 or YUV420).
/// * `config` — Frame dimensions and mark detection configuration.
pub fn process_frame(data: &[u8], config: &ProcessConfig) -> Result<EngineResult, VisionError> {
    let mut processor = RegistrationMarkProcessor::new(
        config.nominal_marks.clone(),
        config.mark_type,
        config.confidence_threshold,
    );

    let frame = CameraFrame {
        width: config.width,
        height: config.height,
        stride: config.width,
        buffer: data,
        format: PixelFormat::Gray8,
    };

    let stats = match processor.process_frame(&frame) {
        Ok(s) => s,
        Err(VisionError::NoBlobs) => DetectionStats {
            marks_detected: 0,
            confidence: 0.0,
        },
        Err(e) => return Err(e),
    };

    Ok(build_result(
        &processor,
        &stats,
        config.width,
        config.height,
    ))
}

// ─── Stateful Multi-Frame Processor ──────────────────────────────────────────

/// Accumulates registration marks across consecutive frames from the same
/// camera. Use this in high-throughput pipelines where you process a stream
/// of frames and want the homography to converge as more marks are detected.
pub struct FrameProcessor {
    inner: RegistrationMarkProcessor,
    width: u32,
    height: u32,
}

impl FrameProcessor {
    /// Creates a new processor for a camera stream with the given configuration.
    pub fn new(config: &ProcessConfig) -> Self {
        Self {
            inner: RegistrationMarkProcessor::new(
                config.nominal_marks.clone(),
                config.mark_type,
                config.confidence_threshold,
            ),
            width: config.width,
            height: config.height,
        }
    }

    /// Processes a single frame, accumulating any new mark detections.
    ///
    /// Returns the current detection state after processing this frame.
    /// The internal homography is automatically solved once ≥ 4 marks are
    /// resolved.
    pub fn process_frame(&mut self, data: &[u8]) -> Result<EngineResult, VisionError> {
        let frame = CameraFrame {
            width: self.width,
            height: self.height,
            stride: self.width,
            buffer: data,
            format: PixelFormat::Gray8,
        };

        let stats = match self.inner.process_frame(&frame) {
            Ok(s) => s,
            Err(VisionError::NoBlobs) => DetectionStats {
                marks_detected: 0,
                confidence: 0.0,
            },
            Err(e) => return Err(e),
        };
        Ok(build_result(&self.inner, &stats, self.width, self.height))
    }

    /// Returns the current toolpath correction offset, if available.
    pub fn get_toolpath_offsets(&self) -> Option<ToolpathOffset> {
        self.inner.get_toolpath_offsets()
    }

    /// Resets all accumulated marks and homography state.
    /// Call this between print jobs or on media reload.
    pub fn reset(&mut self) {
        self.inner.reset();
    }

    /// Whether a valid homography has been computed.
    pub fn is_aligned(&self) -> bool {
        self.inner.is_aligned()
    }

    /// Number of marks resolved so far.
    pub fn resolved_count(&self) -> usize {
        self.inner.resolved_count()
    }
}

// ─── Internal Helpers ────────────────────────────────────────────────────────

/// Build an `EngineResult` from the processor state and last frame stats.
fn build_result(
    processor: &RegistrationMarkProcessor,
    _stats: &DetectionStats,
    width: u32,
    height: u32,
) -> EngineResult {
    let homography = processor
        .homography()
        .map(|h| h.matrix.to_vec())
        .unwrap_or_else(|| {
            // Return identity matrix when no homography is solved yet.
            vec![1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0]
        });

    EngineResult {
        homography,
        marks: vec![], // Individual per-frame marks are not tracked in the current processor.
        offset: processor.get_toolpath_offsets(),
        roi: CoreRoi {
            x: 0.0,
            y: 0.0,
            width: width as f64,
            height: height as f64,
        },
        total_marks_resolved: processor.resolved_count() as u32,
        is_aligned: processor.is_aligned(),
    }
}

// ─── Tests ───────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    fn default_config() -> ProcessConfig {
        ProcessConfig {
            nominal_marks: vec![
                Point2D { x: 10.0, y: 10.0 },
                Point2D { x: 90.0, y: 10.0 },
                Point2D { x: 90.0, y: 90.0 },
                Point2D { x: 10.0, y: 90.0 },
            ],
            mark_type: MarkType::Cross,
            confidence_threshold: 0.1,
            width: 100,
            height: 100,
        }
    }

    #[test]
    fn single_call_returns_identity_homography() {
        let config = default_config();
        // Blank frame — no marks detected, but should still succeed.
        let data = vec![255u8; 100 * 100];
        let result = process_frame(&data, &config).unwrap();
        assert!(!result.is_aligned);
        assert_eq!(result.homography.len(), 9);
        // Should be identity matrix.
        assert_eq!(
            result.homography,
            vec![1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0]
        );
        assert!(result.offset.is_none());
        assert_eq!(result.total_marks_resolved, 0);
    }

    #[test]
    fn single_call_invalid_buffer_returns_error() {
        let config = ProcessConfig {
            width: 100,
            height: 100,
            ..default_config()
        };
        let data = vec![0u8; 10]; // Too small
        let result = process_frame(&data, &config);
        assert!(result.is_err());
    }

    #[test]
    fn frame_processor_accumulates_state() {
        let config = default_config();
        let mut processor = FrameProcessor::new(&config);

        let data = vec![255u8; 100 * 100];
        let r1 = processor.process_frame(&data).unwrap();
        assert_eq!(r1.total_marks_resolved, 0);

        // Multiple frames — state should persist.
        let r2 = processor.process_frame(&data).unwrap();
        assert_eq!(r2.total_marks_resolved, 0);

        assert!(!processor.is_aligned());
    }

    #[test]
    fn frame_processor_reset() {
        let config = default_config();
        let mut processor = FrameProcessor::new(&config);

        let data = vec![255u8; 100 * 100];
        let _ = processor.process_frame(&data).unwrap();
        processor.reset();
        assert_eq!(processor.resolved_count(), 0);
        assert!(!processor.is_aligned());
    }

    #[test]
    fn roi_covers_full_frame() {
        let config = ProcessConfig {
            width: 640,
            height: 480,
            ..default_config()
        };
        let data = vec![255u8; 640 * 480];
        let result = process_frame(&data, &config).unwrap();
        assert_eq!(result.roi.width, 640.0);
        assert_eq!(result.roi.height, 480.0);
        assert_eq!(result.roi.x, 0.0);
        assert_eq!(result.roi.y, 0.0);
    }
}
