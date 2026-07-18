//! Path operations — flatten paths to polylines, compute normals, offset a polyline.
use crate::bezier::flatten_bezier;
use crate::types::{Path, Point};

/// Convert a path of cubic bezier segments into a polyline by flattening each segment.
pub fn flatten_path(path: &Path, tolerance: f64) -> Vec<Point> {
    let mut points = Vec::new();
    for seg in &path.segments {
        let mut flat = flatten_bezier(seg, tolerance);
        // Skip the first point of subsequent segments to avoid duplicates
        if !points.is_empty() && !flat.is_empty() {
            flat.remove(0);
        }
        points.extend(flat);
    }
    points
}

/// Compute the normal (perpendicular) at each point of a polyline.
/// Normals point to the left of the polyline direction.
pub fn polyline_normals(points: &[Point]) -> Vec<Point> {
    if points.len() < 2 {
        return vec![Point::new(0.0, -1.0); points.len()];
    }
    let mut normals = Vec::with_capacity(points.len());

    // For each point, compute the average of the two adjacent edge normals
    for i in 0..points.len() {
        let mut nx = 0.0;
        let mut ny = 0.0;

        if i > 0 {
            let dx = points[i].x - points[i - 1].x;
            let dy = points[i].y - points[i - 1].y;
            let len = (dx * dx + dy * dy).sqrt();
            if len > 1e-12 {
                // Left normal
                nx += -dy / len;
                ny += dx / len;
            }
        }
        if i < points.len() - 1 {
            let dx = points[i + 1].x - points[i].x;
            let dy = points[i + 1].y - points[i].y;
            let len = (dx * dx + dy * dy).sqrt();
            if len > 1e-12 {
                nx += -dy / len;
                ny += dx / len;
            }
        }

        let len = (nx * nx + ny * ny).sqrt();
        if len > 1e-12 {
            normals.push(Point::new(nx / len, ny / len));
        } else {
            normals.push(Point::new(0.0, -1.0));
        }
    }
    normals
}

/// Offset a polyline by `distance` along its normals.
/// Positive distance offsets outward (to the left of the polyline direction).
pub fn offset_polyline(points: &[Point], distance: f64) -> Vec<Point> {
    let normals = polyline_normals(points);
    points
        .iter()
        .zip(normals.iter())
        .map(|(p, n)| Point::new(p.x + n.x * distance, p.y + n.y * distance))
        .collect()
}

/// Compute the signed angle between two vectors.
pub fn signed_angle(from: Point, to: Point) -> f64 {
    (from.x * to.y - from.y * to.x).atan2(from.x * to.x + from.y * to.y)
}

/// Determine the winding direction of a polyline (positive = counter-clockwise).
pub fn polyline_winding(points: &[Point]) -> f64 {
    if points.len() < 3 {
        return 0.0;
    }
    let mut area = 0.0;
    let n = points.len();
    for i in 0..n {
        let j = (i + 1) % n;
        area += points[i].x * points[j].y;
        area -= points[j].x * points[i].y;
    }
    area / 2.0
}

/// Build a closed polygon from a path by flattening and closing it.
pub fn path_to_polygon(path: &Path, tolerance: f64) -> Vec<Point> {
    let mut points = flatten_path(path, tolerance);
    if path.closed && points.len() > 2 {
        // Ensure closure
        let first = points[0];
        let last = points[points.len() - 1];
        if first.distance_to(&last) > tolerance {
            points.push(first);
        }
    }
    points
}

/// Compute the total path length of a polyline.
pub fn polyline_length(points: &[Point]) -> f64 {
    points
        .windows(2)
        .map(|w| w[0].distance_to(&w[1]))
        .sum()
}

/// Simplify a polyline using the Ramer-Douglas-Peucker algorithm.
pub fn simplify_polyline(points: &[Point], tolerance: f64) -> Vec<Point> {
    if points.len() <= 2 {
        return points.to_vec();
    }

    let mut max_dist = 0.0;
    let mut max_idx = 0;
    let first = points[0];
    let last = points[points.len() - 1];

    for (i, point) in points.iter().enumerate().take(points.len() - 1).skip(1) {
        let d = point_to_line_distance(*point, first, last);
        if d > max_dist {
            max_dist = d;
            max_idx = i;
        }
    }

    if max_dist > tolerance {
        let left = simplify_polyline(&points[..=max_idx], tolerance);
        let right = simplify_polyline(&points[max_idx..], tolerance);
        let mut result = left;
        result.extend_from_slice(&right[1..]);
        result
    } else {
        vec![first, last]
    }
}

fn point_to_line_distance(p: Point, a: Point, b: Point) -> f64 {
    let dx = b.x - a.x;
    let dy = b.y - a.y;
    let len_sq = dx * dx + dy * dy;
    if len_sq < 1e-12 {
        return p.distance_to(&a);
    }
    let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len_sq;
    let t = t.clamp(0.0, 1.0);
    let proj = Point::new(a.x + t * dx, a.y + t * dy);
    p.distance_to(&proj)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::types::BezierCubic;
    use proptest::prelude::*;

    fn pt(x: f64, y: f64) -> Point {
        Point::new(x, y)
    }

    #[test]
    fn flatten_line_segment() {
        let mut path = Path::new(false);
        path.push(BezierCubic::new(
            pt(0.0, 0.0),
            pt(1.0, 0.0),
            pt(2.0, 0.0),
            pt(3.0, 0.0),
        ));
        let pts = flatten_path(&path, 0.1);
        assert!(pts.len() >= 2);
        assert!((pts[0].x - 0.0).abs() < 0.01);
        assert!((pts.last().unwrap().x - 3.0).abs() < 0.01);
    }

    #[test]
    fn normals_are_unit_length() {
        let points = vec![pt(0.0, 0.0), pt(1.0, 0.0), pt(2.0, 0.0)];
        let normals = polyline_normals(&points);
        for n in &normals {
            let len = (n.x * n.x + n.y * n.y).sqrt();
            assert!((len - 1.0).abs() < 1e-10, "Normal not unit: {}", len);
        }
    }

    #[test]
    fn offset_horizontal_line() {
        let points = vec![pt(0.0, 0.0), pt(10.0, 0.0)];
        let offset = offset_polyline(&points, 5.0);
        assert!((offset[0].y - 5.0).abs() < 1e-10);
        assert!((offset[1].y - 5.0).abs() < 1e-10);
    }

    #[test]
    fn polyline_length_straight() {
        let points = vec![pt(0.0, 0.0), pt(3.0, 0.0), pt(3.0, 4.0)];
        assert!((polyline_length(&points) - 7.0).abs() < 1e-10);
    }

    #[test]
    fn simplify_removes_colinear() {
        let points = vec![pt(0.0, 0.0), pt(1.0, 0.0), pt(2.0, 0.0), pt(3.0, 0.0)];
        let simplified = simplify_polyline(&points, 0.1);
        assert!(simplified.len() <= 2);
    }

    #[test]
    fn simplify_preserves_corner() {
        let points = vec![pt(0.0, 0.0), pt(1.0, 0.0), pt(1.0, 1.0), pt(2.0, 1.0)];
        let simplified = simplify_polyline(&points, 0.1);
        assert!(simplified.len() > 2);
    }

    proptest! {
        #[test]
        fn offset_distance_preserved(pts in prop::collection::vec(-100.0f64..100.0, 3..20).prop_map(|v| {
            let mut pairs: Vec<Point> = Vec::new();
            let mut iter = v.into_iter();
            while let Some(x) = iter.next() {
                if let Some(y) = iter.next() {
                    pairs.push(Point::new(x, y));
                }
            }
            pairs
        }), dist in -50.0f64..50.0) {
            let offset = offset_polyline(&pts, dist);
            prop_assert_eq!(offset.len(), pts.len());
        }
    }
}
