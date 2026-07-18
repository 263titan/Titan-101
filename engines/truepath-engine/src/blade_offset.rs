use crate::types::{CutPath, CutSegment, Point};

/// Compute the unit normal (perpendicular) to the direction from `start` to `end`.
///
/// Returns `(nx, ny)` as a unit vector pointing to the left of travel.
#[must_use]
pub fn segment_normal(start: &Point, end: &Point) -> (f64, f64) {
    let dx = end.x - start.x;
    let dy = end.y - start.y;
    let len = dx.hypot(dy);
    if len < 1e-12 {
        // Degenerate segment — default to upward normal
        return (0.0, 1.0);
    }
    // Left-hand normal: (-dy, dx) normalised
    (-dy / len, dx / len)
}

/// Move point `p` along the given normal vector by `dist` mm.
#[must_use]
pub fn offset_point(p: &Point, normal: (f64, f64), dist: f64) -> Point {
    Point {
        x: p.x + normal.0 * dist,
        y: p.y + normal.1 * dist,
    }
}

/// Apply blade offset compensation to a cut path.
///
/// For closed paths the offset is applied inward. For open paths the offset
/// is applied to the left side of travel. This is the core algorithm that
/// makes cuts accurate — without blade offset, cuts are offset by the blade
/// radius.
#[must_use]
pub fn apply_blade_offset(path: &CutPath, offset_mm: f64) -> CutPath {
    if path.segments.is_empty() || offset_mm.abs() < 1e-12 {
        return path.clone();
    }

    let sign = if path.closed { -1.0 } else { 1.0 };
    let effective_offset = offset_mm * sign;

    let mut result_segments: Vec<CutSegment> = Vec::with_capacity(path.segments.len());

    for seg in &path.segments {
        let normal = segment_normal(&seg.start, &seg.end);
        let new_start = offset_point(&seg.start, normal, effective_offset);
        let new_end = offset_point(&seg.end, normal, effective_offset);
        result_segments.push(CutSegment {
            start: new_start,
            end: new_end,
            is_closed: seg.is_closed,
            layer: seg.layer,
        });
    }

    // For closed paths, rejoin the path: adjust segment endpoints to maintain
    // continuity by averaging shared vertices
    if path.closed && result_segments.len() > 1 {
        for i in 0..result_segments.len() {
            let next = (i + 1) % result_segments.len();
            // Average the shared point between consecutive segments
            let avg_x =
                (result_segments[i].end.x + result_segments[next].start.x) * 0.5;
            let avg_y =
                (result_segments[i].end.y + result_segments[next].start.y) * 0.5;
            let avg = Point::new(avg_x, avg_y);
            result_segments[i].end = avg;
            result_segments[next].start = avg;
        }
    }

    CutPath {
        segments: result_segments,
        layer: path.layer,
        closed: path.closed,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn seg(x1: f64, y1: f64, x2: f64, y2: f64) -> CutSegment {
        CutSegment {
            start: Point::new(x1, y1),
            end: Point::new(x2, y2),
            is_closed: false,
            layer: 0,
        }
    }

    #[test]
    fn normal_of_horizontal() {
        let (nx, ny) = segment_normal(&Point::new(0.0, 0.0), &Point::new(1.0, 0.0));
        assert!((nx - 0.0).abs() < 1e-10);
        assert!((ny - 1.0).abs() < 1e-10);
    }

    #[test]
    fn normal_of_vertical() {
        let (nx, ny) = segment_normal(&Point::new(0.0, 0.0), &Point::new(0.0, 1.0));
        assert!((nx - (-1.0)).abs() < 1e-10);
        assert!((ny - 0.0).abs() < 1e-10);
    }

    #[test]
    fn normal_of_degenerate() {
        let (nx, ny) = segment_normal(&Point::new(1.0, 1.0), &Point::new(1.0, 1.0));
        assert!((nx).abs() < 1e-10);
        assert!((ny - 1.0).abs() < 1e-10);
    }

    #[test]
    fn offset_point_moves_correctly() {
        let p = Point::new(0.0, 0.0);
        let moved = offset_point(&p, (0.0, 1.0), 5.0);
        assert!((moved.x).abs() < 1e-10);
        assert!((moved.y - 5.0).abs() < 1e-10);
    }

    #[test]
    fn blade_offset_open_path() {
        let path = CutPath {
            segments: vec![seg(0.0, 0.0, 10.0, 0.0)],
            layer: 0,
            closed: false,
        };
        let offset = apply_blade_offset(&path, 0.25);
        // Open path: left of travel = upward
        assert!((offset.segments[0].start.y - 0.25).abs() < 1e-10);
        assert!((offset.segments[0].end.y - 0.25).abs() < 1e-10);
    }

    #[test]
    fn blade_offset_closed_path() {
        let path = CutPath {
            segments: vec![
                seg(0.0, 0.0, 10.0, 0.0),
                seg(10.0, 0.0, 10.0, 10.0),
                seg(10.0, 10.0, 0.0, 10.0),
                seg(0.0, 10.0, 0.0, 0.0),
            ],
            layer: 0,
            closed: true,
        };
        let offset = apply_blade_offset(&path, 0.25);
        // Closed path: offset inward (negative sign)
        // Bottom segment should move downward
        assert!(offset.segments[0].start.y < 0.0);
    }

    #[test]
    fn blade_offset_zero_returns_clone() {
        let path = CutPath {
            segments: vec![seg(0.0, 0.0, 1.0, 0.0)],
            layer: 0,
            closed: false,
        };
        let offset = apply_blade_offset(&path, 0.0);
        assert_eq!(offset.segments.len(), 1);
    }
}
