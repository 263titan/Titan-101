use crate::types::Point;

#[must_use]
pub fn distort_point(point: Point, k1: f64, k2: f64, cx: f64, cy: f64) -> Point {
    let nx = point.x - cx;
    let ny = point.y - cy;
    let r2 = nx * nx + ny * ny;
    let r4 = r2 * r2;
    let factor = 1.0 + k1 * r2 + k2 * r4;
    Point::new(nx * factor + cx, ny * factor + cy)
}

#[must_use]
pub fn undistort_point(point: Point, k1: f64, k2: f64, cx: f64, cy: f64) -> Point {
    let nx = point.x - cx;
    let ny = point.y - cy;
    let mut r2_est = nx * nx + ny * ny;
    for _ in 0..8 {
        let r4 = r2_est * r2_est;
        let factor = 1.0 + k1 * r2_est + k2 * r4;
        if factor.abs() < 1e-14 {
            break;
        }
        let r2_new = (nx * nx + ny * ny) / (factor * factor);
        if (r2_new - r2_est).abs() < 1e-14 {
            r2_est = r2_new;
            break;
        }
        r2_est = r2_new;
    }
    let factor = 1.0 + k1 * r2_est + k2 * r2_est * r2_est;
    Point::new(nx / factor + cx, ny / factor + cy)
}

pub fn estimate_radial_distortion(
    image_points: &[Point],
    ideal_points: &[Point],
) -> Option<(f64, f64)> {
    if image_points.len() != ideal_points.len() || image_points.len() < 3 {
        return None;
    }
    let n = image_points.len();
    let mut a = vec![[0.0f64; 2]; n];
    let mut b = vec![0.0f64; n];
    for i in 0..n {
        let (ix, iy) = (image_points[i].x, image_points[i].y);
        let (ox, oy) = (ideal_points[i].x, ideal_points[i].y);
        let dx = ix - ox;
        let dy = iy - oy;
        let r2 = ix * ix + iy * iy;
        let r4 = r2 * r2;
        a[i][0] = r2 * r2 + r4 * r4;
        a[i][1] = r2 * r4 + r4 * r2;
        b[i] = dx * dx + dy * dy;
    }
    let (k1, k2) = solve_least_squares_2x2(&a, &b)?;
    Some((k1, k2))
}

fn solve_least_squares_2x2(a: &[[f64; 2]], b: &[f64]) -> Option<(f64, f64)> {
    let n = a.len();
    let mut ata00 = 0.0f64;
    let mut ata01 = 0.0f64;
    let mut ata11 = 0.0f64;
    let mut atb0 = 0.0f64;
    let mut atb1 = 0.0f64;
    for i in 0..n {
        ata00 += a[i][0] * a[i][0];
        ata01 += a[i][0] * a[i][1];
        ata11 += a[i][1] * a[i][1];
        atb0 += a[i][0] * b[i];
        atb1 += a[i][1] * b[i];
    }
    let det = ata00 * ata11 - ata01 * ata01;
    if det.abs() < 1e-14 {
        return None;
    }
    Some((
        (ata11 * atb0 - ata01 * atb1) / det,
        (ata00 * atb1 - ata01 * atb0) / det,
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn undistort_zero_distortion() {
        let p = Point::new(100.0, 200.0);
        let q = undistort_point(p, 0.0, 0.0, 150.0, 150.0);
        assert!((q.x - p.x).abs() < 1e-10 && (q.y - p.y).abs() < 1e-10);
    }

    #[test]
    fn distort_and_undistort_roundtrip() {
        let p = Point::new(200.0, 180.0);
        let (k1, k2, cx, cy) = (0.00001, 0.0, 150.0, 150.0);
        let distorted = distort_point(p, k1, k2, cx, cy);
        let restored = undistort_point(distorted, k1, k2, cx, cy);
        assert!(
            restored.distance_to(p) < 0.01,
            "roundtrip error: {}",
            restored.distance_to(p)
        );
    }

    #[test]
    fn undistort_at_center_unchanged() {
        let p = Point::new(100.0, 100.0);
        let q = undistort_point(p, 0.5, 0.5, 100.0, 100.0);
        assert!((q.x - p.x).abs() < 1e-10 && (q.y - p.y).abs() < 1e-10);
    }

    #[test]
    fn estimate_distortion_identity() {
        let pts: Vec<Point> = vec![
            Point::new(100.0, 100.0),
            Point::new(200.0, 100.0),
            Point::new(100.0, 200.0),
            Point::new(200.0, 200.0),
        ];
        let result = estimate_radial_distortion(&pts, &pts);
        assert!(result.is_some());
        let (k1, k2) = result.unwrap();
        assert!(
            k1.abs() < 1e-6 && k2.abs() < 1e-6,
            "identity should give near-zero k1={k1}, k2={k2}"
        );
    }

    #[test]
    fn estimate_needs_enough_points() {
        let pts = vec![Point::new(0.0, 0.0), Point::new(1.0, 0.0)];
        let result = estimate_radial_distortion(&pts, &pts);
        assert!(result.is_none());
    }
}
