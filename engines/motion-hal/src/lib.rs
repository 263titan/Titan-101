use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Point2D {
    pub x: f64,
    pub y: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub enum PathSegment {
    MoveTo(Point2D),
    LineTo(Point2D),
    ArcTo {
        center: Point2D,
        end: Point2D,
        clockwise: bool,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PathSequence {
    pub tool_number: u8,
    pub velocity_mm_s: f64,
    pub pressure_grams: u16,
    pub segments: Vec<PathSegment>,
}

#[derive(Debug, thiserror::Error)]
pub enum MotionError {
    #[error("Coordinate out of machine bounds: x={0}, y={1}")]
    OutOfBounds(f64, f64),
    #[error("Unsupported path segment type: {0}")]
    UnsupportedSegment(&'static str),
    #[error("Driver encoding error: {0}")]
    EncodingError(String),
}

pub trait MachineDriver: Send + Sync {
    fn name(&self) -> &'static str;
    fn translate_sequence(&self, sequence: &PathSequence) -> Result<Vec<u8>, MotionError>;
}

pub mod discovery;
pub mod gcode;
pub mod hpgl;
pub mod se3_trajectory;

pub use se3_trajectory::{
    CascadedInputShaper, MinimumJerkTrajectory, MotionConstraints, NotchFilterConfig,
    ResonanceInputShaper, SE3Pose, TrajectoryError, TrajectoryPoint, ZvdInputShaper,
};

#[cfg(test)]
mod tests;
