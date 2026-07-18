use crate::types::CutPath;

/// Inject overcut into a closed cut path.
///
/// Extends the final segment past the start point by `overcut_mm` to ensure
/// complete cut-through. Only applies to closed paths — open paths are
/// returned unchanged.
pub fn inject_overcut(path: &mut CutPath, overcut_mm: f64) {
    if !path.closed || path.segments.is_empty() || overcut_mm <= 0.0 {
        return;
    }

    if let Some(last) = path.segments.last_mut() {
        let dx = last.end.x - last.start.x;
        let dy = last.end.y - last.start.y;
        let len = dx.hypot(dy);
        if len < 1e-12 {
            return;
        }
        // Extend end point by overcut_mm along the direction of travel
        let nx = dx / len;
        let ny = dy / len;
        last.end.x += nx * overcut_mm;
        last.end.y += ny * overcut_mm;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::types::{CutSegment, Point};

    fn seg(x1: f64, y1: f64, x2: f64, y2: f64) -> CutSegment {
        CutSegment {
            start: Point::new(x1, y1),
            end: Point::new(x2, y2),
            is_closed: false,
            layer: 0,
        }
    }

    #[test]
    fn overcut_closed_path() {
        let mut path = CutPath {
            segments: vec![
                seg(0.0, 0.0, 10.0, 0.0),
                seg(10.0, 0.0, 10.0, 10.0),
                seg(10.0, 10.0, 0.0, 10.0),
                seg(0.0, 10.0, 0.0, 0.0),
            ],
            layer: 0,
            closed: true,
        };
        inject_overcut(&mut path, 0.5);
        let last = path.segments.last().unwrap();
        // Last segment end should be extended past start (0,0) in upward direction
        // Direction is (0, -10), normalised (0, -1), extend by 0.5 => (0, -0.5)
        assert!((last.end.x).abs() < 1e-10);
        assert!((last.end.y - (-0.5)).abs() < 1e-10);
    }

    #[test]
    fn overcut_open_path_noop() {
        let mut path = CutPath {
            segments: vec![seg(0.0, 0.0, 10.0, 0.0)],
            layer: 0,
            closed: false,
        };
        inject_overcut(&mut path, 0.5);
        let last = path.segments.last().unwrap();
        assert!((last.end.x - 10.0).abs() < 1e-10);
    }

    #[test]
    fn overcut_zero_noop() {
        let mut path = CutPath {
            segments: vec![seg(0.0, 0.0, 10.0, 0.0)],
            layer: 0,
            closed: true,
        };
        inject_overcut(&mut path, 0.0);
        let last = path.segments.last().unwrap();
        assert!((last.end.x - 10.0).abs() < 1e-10);
    }

    #[test]
    fn overcut_empty_path() {
        let mut path = CutPath {
            segments: vec![],
            layer: 0,
            closed: true,
        };
        inject_overcut(&mut path, 1.0);
        assert!(path.segments.is_empty());
    }
}
