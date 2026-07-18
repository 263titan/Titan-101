//! Bezier curve utilities — flattening, arc-length parameterisation, nearest point.
use crate::types::{BezierCubic, Point};

/// Flatten a cubic bezier into a polyline using recursive subdivision.
/// tolerance: max distance (in user units) between curve and line segment.
pub fn flatten_bezier(curve: &BezierCubic, tolerance: f64) -> Vec<Point> {
    let mut points = vec![curve.p0];
    flatten_recursive(curve, tolerance, &mut points);
    points
}

fn flatten_recursive(b: &BezierCubic, tol: f64, out: &mut Vec<Point>) {
    // Flatness check: sum of distances of control points from chord
    let chord = b.p3 - b.p0;
    let chord_len = (chord.x * chord.x + chord.y * chord.y).sqrt();
    if chord_len < 1e-12 {
        out.push(b.p3);
        return;
    }
    let d1 = ((b.p1 - b.p0).cross(&chord)).abs() / chord_len;
    let d2 = ((b.p2 - b.p0).cross(&chord)).abs() / chord_len;
    if d1 + d2 <= tol {
        out.push(b.p3);
        return;
    }
    let (left, right) = b.split(0.5);
    flatten_recursive(&left, tol, out);
    flatten_recursive(&right, tol, out);
}

/// Estimate the point on the curve closest to `target` using Newton-Raphson + sampling.
pub fn nearest_point_on_bezier(curve: &BezierCubic, target: Point) -> (Point, f64) {
    let n_samples = 64;
    let mut best_t = 0.0_f64;
    let mut best_dist = f64::INFINITY;

    for i in 0..=n_samples {
        let t = i as f64 / n_samples as f64;
        let p = curve.eval(t);
        let d = p.distance_to(&target);
        if d < best_dist {
            best_dist = d;
            best_t = t;
        }
    }

    // Refine with Newton-Raphson (max 8 iterations)
    let mut t = best_t;
    for _ in 0..8 {
        let p = curve.eval(t);
        let dt = curve.tangent(t);
        let diff = p - target;
        let numer = diff.dot(&dt);
        let denom = dt.dot(&dt);
        if denom < 1e-12 {
            break;
        }
        let step = numer / denom;
        t = (t - step).clamp(0.0, 1.0);
        if step.abs() < 1e-8 {
            break;
        }
    }

    (curve.eval(t), t)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn flatten_line() {
        let b = BezierCubic::new(
            Point::new(0.0, 0.0),
            Point::new(1.0, 0.0),
            Point::new(2.0, 0.0),
            Point::new(3.0, 0.0),
        );
        let pts = flatten_bezier(&b, 0.01);
        assert!(pts.len() >= 2);
        assert!((pts.last().unwrap().x - 3.0).abs() < 0.01);
    }
    #[test]
    fn flatten_reduces_error() {
        let b = BezierCubic::new(
            Point::new(0.0, 0.0),
            Point::new(0.0, 100.0),
            Point::new(100.0, 100.0),
            Point::new(100.0, 0.0),
        );
        let coarse = flatten_bezier(&b, 1.0);
        let fine = flatten_bezier(&b, 0.01);
        assert!(fine.len() > coarse.len());
    }
    #[test]
    fn nearest_point_endpoints() {
        let b = BezierCubic::new(
            Point::new(0.0, 0.0),
            Point::new(1.0, 1.0),
            Point::new(2.0, 1.0),
            Point::new(3.0, 0.0),
        );
        let (_, t) = nearest_point_on_bezier(&b, Point::new(-1.0, 0.0));
        assert!(t < 0.1, "Should be near start, t={}", t);
        let (_, t2) = nearest_point_on_bezier(&b, Point::new(4.0, 0.0));
        assert!(t2 > 0.9, "Should be near end, t={}", t2);
    }
}
