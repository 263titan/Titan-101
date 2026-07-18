use std::fmt;

/// A 2D point in millimetre coordinates.
#[derive(Debug, Clone, Copy, PartialEq, serde::Serialize, serde::Deserialize)]
pub struct Point {
    pub x: f64,
    pub y: f64,
}

/// A single straight cut segment from `start` to `end`.
#[derive(Debug, Clone, PartialEq, serde::Serialize, serde::Deserialize)]
pub struct CutSegment {
    pub start: Point,
    pub end: Point,
    pub is_closed: bool,
    pub layer: u32,
}

/// An ordered sequence of segments forming a continuous cut path.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct CutPath {
    pub segments: Vec<CutSegment>,
    pub layer: u32,
    pub closed: bool,
}

/// A complete cut job containing all paths plus summary metrics.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct CutJob {
    pub paths: Vec<CutPath>,
    pub total_length_mm: f64,
    pub estimated_time_ms: u64,
}

/// Result type alias for optimisation operations.
pub type OptResult<T> = Result<T, OptError>;

/// Errors produced by the optimisation pipeline.
#[derive(Debug, Clone)]
pub enum OptError {
    /// The input path is degenerate (e.g. zero-length or empty).
    DegeneratePath(String),
    /// A configuration parameter is out of range.
    InvalidParameter(String),
}

impl fmt::Display for OptError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::DegeneratePath(msg) => write!(f, "Degenerate path: {msg}"),
            Self::InvalidParameter(msg) => write!(f, "Invalid parameter: {msg}"),
        }
    }
}

impl std::error::Error for OptError {}

impl Point {
    /// Create a new point.
    #[must_use]
    pub fn new(x: f64, y: f64) -> Self {
        Self { x, y }
    }
}

impl CutSegment {
    /// Length of this segment in mm.
    #[must_use]
    pub fn length(&self) -> f64 {
        let dx = self.end.x - self.start.x;
        let dy = self.end.y - self.start.y;
        (dx * dx + dy * dy).sqrt()
    }
}

impl CutPath {
    /// Total length of all segments in the path.
    #[must_use]
    pub fn total_length(&self) -> f64 {
        self.segments.iter().map(CutSegment::length).sum()
    }

    /// Start point of the first segment.
    #[must_use]
    pub fn start_point(&self) -> Option<Point> {
        self.segments.first().map(|s| s.start)
    }

    /// End point of the last segment.
    #[must_use]
    pub fn end_point(&self) -> Option<Point> {
        self.segments.last().map(|s| s.end)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn point_new() {
        let p = Point::new(1.0, 2.0);
        assert_eq!(p.x, 1.0);
        assert_eq!(p.y, 2.0);
    }

    #[test]
    fn segment_length() {
        let s = CutSegment {
            start: Point::new(0.0, 0.0),
            end: Point::new(3.0, 4.0),
            is_closed: false,
            layer: 0,
        };
        assert!((s.length() - 5.0).abs() < 1e-10);
    }

    #[test]
    fn segment_zero_length() {
        let s = CutSegment {
            start: Point::new(1.0, 1.0),
            end: Point::new(1.0, 1.0),
            is_closed: false,
            layer: 0,
        };
        assert!((s.length()).abs() < 1e-10);
    }

    #[test]
    fn path_total_length() {
        let path = CutPath {
            segments: vec![
                CutSegment {
                    start: Point::new(0.0, 0.0),
                    end: Point::new(1.0, 0.0),
                    is_closed: false,
                    layer: 0,
                },
                CutSegment {
                    start: Point::new(1.0, 0.0),
                    end: Point::new(1.0, 1.0),
                    is_closed: false,
                    layer: 0,
                },
            ],
            layer: 0,
            closed: false,
        };
        assert!((path.total_length() - 2.0).abs() < 1e-10);
    }

    #[test]
    fn path_start_end_points() {
        let path = CutPath {
            segments: vec![CutSegment {
                start: Point::new(5.0, 6.0),
                end: Point::new(7.0, 8.0),
                is_closed: false,
                layer: 0,
            }],
            layer: 0,
            closed: false,
        };
        assert_eq!(path.start_point(), Some(Point::new(5.0, 6.0)));
        assert_eq!(path.end_point(), Some(Point::new(7.0, 8.0)));
    }

    #[test]
    fn empty_path_start_end() {
        let path = CutPath {
            segments: vec![],
            layer: 0,
            closed: false,
        };
        assert_eq!(path.start_point(), None);
        assert_eq!(path.end_point(), None);
    }

    #[test]
    fn error_display() {
        let e = OptError::DegeneratePath("empty".into());
        assert_eq!(format!("{e}"), "Degenerate path: empty");
        let e = OptError::InvalidParameter("bad".into());
        assert_eq!(format!("{e}"), "Invalid parameter: bad");
    }

    #[test]
    fn error_is_std_error() {
        let e: Box<dyn std::error::Error> =
            Box::new(OptError::DegeneratePath("test".into()));
        assert!(e.to_string().contains("Degenerate path"));
        let e2: Box<dyn std::error::Error> =
            Box::new(OptError::InvalidParameter("neg".into()));
        assert!(e2.to_string().contains("Invalid parameter"));
    }
}
