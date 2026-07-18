use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct Point {
    pub x: f64,
    pub y: f64,
}

impl Point {
    #[must_use]
    pub fn new(x: f64, y: f64) -> Self {
        Self { x, y }
    }

    #[must_use]
    pub fn distance_to(self, other: Self) -> f64 {
        let dx = self.x - other.x;
        let dy = self.y - other.y;
        (dx * dx + dy * dy).sqrt()
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ImageBuffer {
    pub width: u32,
    pub height: u32,
    pub pixels: Vec<u8>,
}

impl ImageBuffer {
    pub fn new(width: u32, height: u32, pixels: Vec<u8>) -> Self {
        assert_eq!(
            pixels.len(),
            (width * height) as usize,
            "pixel buffer size mismatch"
        );
        Self {
            width,
            height,
            pixels,
        }
    }

    #[must_use]
    pub fn get(&self, x: u32, y: u32) -> u8 {
        self.pixels[(y * self.width + x) as usize]
    }

    pub fn set(&mut self, x: u32, y: u32, val: u8) {
        self.pixels[(y * self.width + x) as usize] = val;
    }

    #[must_use]
    pub fn pixel_count(&self) -> usize {
        self.pixels.len()
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub enum MarkType {
    Cross,
    Circle,
    Triangle,
    Diamond,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DetectedMark {
    pub position: Point,
    pub confidence: f64,
    pub mark_type: MarkType,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Contour {
    pub points: Vec<Point>,
    pub closed: bool,
    pub area: f64,
    pub perimeter: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HomographyMatrix {
    pub matrix: [f64; 9],
}

impl HomographyMatrix {
    #[must_use]
    pub fn identity() -> Self {
        Self {
            matrix: [1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0],
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AlignmentResult {
    pub marks_found: Vec<DetectedMark>,
    pub homography: Option<HomographyMatrix>,
    pub confidence: f64,
    pub pixel_error: f64,
}

#[derive(Debug, Clone)]
pub struct Blob {
    pub pixels: Vec<(u32, u32)>,
    pub area: u32,
    pub min_x: u32,
    pub max_x: u32,
    pub min_y: u32,
    pub max_y: u32,
    pub centroid: Point,
}

// ─── Registration System Tracking Types ───────────────────────────────────────

use crate::hal::SensorType;
use crate::mark_profiles::MarkProfileType;

/// Current runtime mode of the alignment engine.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TrackingState {
    /// Idle, awaiting active job spool configuration.
    Idle,
    /// Moving toolhead to scan for tracking marks.
    SearchingBarcode,
    /// Resolving sub-pixel centroids on target nodes.
    AcquiringMarks,
    /// System fully aligned. Toolpaths translating in real time.
    ActiveExecution,
    /// Error boundary broken (e.g., tracking mark lost, physical media jam).
    Fault,
}

/// Comprehensive tracking snapshot containing active telemetry vectors.
#[derive(Debug, Clone, PartialEq)]
pub struct AlignmentTelemetrySnapshot {
    pub current_state: TrackingState,
    pub connected_sensor: SensorType,
    pub targeted_profile: MarkProfileType,
    pub calculated_scale_x: f64,
    pub calculated_scale_y: f64,
    pub rotation_angle_deg: f64,
    pub mean_squared_residual_error: f64,
}
