use crate::types::{CutPath, CutSegment};

/// Remove zero-length segments and deduplicate consecutive identical points.
///
/// Modifies the segment list in place.
#[must_use]
pub fn deduplicate_points(segments: &mut Vec<CutSegment>) -> Vec<CutSegment> {
    let mut result: Vec<CutSegment> = Vec::with_capacity(segments.len());
    for seg in segments.drain(..) {
        if seg.start == seg.end {
            continue;
        }
        if let Some(last) = result.last() {
            if last.end == seg.start {
                // consecutive duplicate start — ok, normal chain
            }
        }
        result.push(seg);
    }
    result
}

/// Close paths where the start and end points are within `tolerance` mm.
///
/// Returns a new `CutPath` with `closed = true` if it was closed.
#[must_use]
pub fn close_open_paths(path: &CutPath, tolerance: f64) -> CutPath {
    if path.closed || path.segments.is_empty() {
        return path.clone();
    }
    let start = path.segments.first().expect("non-empty").start;
    let end = path.segments.last().expect("non-empty").end;
    let dist = (start.x - end.x).hypot(start.y - end.y);
    if dist <= tolerance {
        let mut closed = path.clone();
        closed.closed = true;
        // Update the last segment to end exactly at start for perfect closure
        if let Some(last) = closed.segments.last_mut() {
            last.end = start;
            last.is_closed = true;
        }
        closed
    } else {
        path.clone()
    }
}

/// Normalise a list of cut paths: remove degenerate segments, deduplicate points,
/// and close near-open paths.
pub fn normalize_paths(paths: &mut Vec<CutPath>) {
    for path in paths.iter_mut() {
        // Close near-open paths
        if !path.closed {
            *path = close_open_paths(path, 0.01);
        }
        // Deduplicate points
        path.segments = deduplicate_points(&mut path.segments);
    }
    // Remove any paths that became empty after deduplication
    paths.retain(|p| !p.segments.is_empty());
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::types::Point;

    fn seg(x1: f64, y1: f64, x2: f64, y2: f64) -> CutSegment {
        CutSegment {
            start: Point::new(x1, y1),
            end: Point::new(x2, y2),
            is_closed: false,
            layer: 0,
        }
    }

    #[test]
    fn dedup_removes_zero_length() {
        let mut segs = vec![seg(0.0, 0.0, 1.0, 0.0), seg(1.0, 0.0, 1.0, 0.0)];
        let result = deduplicate_points(&mut segs);
        assert_eq!(result.len(), 1);
        assert_eq!(result[0].start, Point::new(0.0, 0.0));
        assert_eq!(result[0].end, Point::new(1.0, 0.0));
    }

    #[test]
    fn dedup_keeps_valid_segments() {
        let mut segs = vec![seg(0.0, 0.0, 1.0, 0.0), seg(1.0, 0.0, 2.0, 0.0)];
        let result = deduplicate_points(&mut segs);
        assert_eq!(result.len(), 2);
    }

    #[test]
    fn dedup_all_zero_length() {
        let mut segs = vec![seg(1.0, 1.0, 1.0, 1.0), seg(2.0, 2.0, 2.0, 2.0)];
        let result = deduplicate_points(&mut segs);
        assert!(result.is_empty());
    }

    #[test]
    fn close_path_within_tolerance() {
        let path = CutPath {
            segments: vec![seg(0.0, 0.0, 5.0, 0.0), seg(5.0, 0.0, 0.0, 0.005)],
            layer: 0,
            closed: false,
        };
        let closed = close_open_paths(&path, 0.01);
        assert!(closed.closed);
        assert!(
            closed
                .segments
                .last()
                .unwrap()
                .end
                .almost_eq(Point::new(0.0, 0.0))
        );
    }

    #[test]
    fn close_path_beyond_tolerance() {
        let path = CutPath {
            segments: vec![seg(0.0, 0.0, 5.0, 0.0), seg(5.0, 0.0, 0.0, 1.0)],
            layer: 0,
            closed: false,
        };
        let result = close_open_paths(&path, 0.01);
        assert!(!result.closed);
    }

    #[test]
    fn normalize_removes_empty_paths() {
        let mut paths = vec![
            CutPath {
                segments: vec![],
                layer: 0,
                closed: false,
            },
            CutPath {
                segments: vec![seg(0.0, 0.0, 1.0, 1.0)],
                layer: 0,
                closed: false,
            },
        ];
        normalize_paths(&mut paths);
        assert_eq!(paths.len(), 1);
    }

    #[test]
    fn normalize_closes_near_open() {
        let mut paths = vec![CutPath {
            segments: vec![seg(0.0, 0.0, 5.0, 0.0), seg(5.0, 0.0, 0.003, 0.0)],
            layer: 0,
            closed: false,
        }];
        normalize_paths(&mut paths);
        assert!(paths[0].closed);
    }

    impl Point {
        fn almost_eq(self, other: Point) -> bool {
            (self.x - other.x).abs() < 1e-10 && (self.y - other.y).abs() < 1e-10
        }
    }
}
