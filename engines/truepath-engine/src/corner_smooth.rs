use crate::types::{CutPath, CutSegment, Point};

/// Compute the angle in degrees between two segments meeting at `corner`.
///
/// The angle is measured as the turning angle (180 = straight, 0 = sharp reversal).
#[must_use]
pub fn corner_angle(prev: &Point, corner: &Point, next: &Point) -> f64 {
    let dx1 = corner.x - prev.x;
    let dy1 = corner.y - prev.y;
    let dx2 = next.x - corner.x;
    let dy2 = next.y - corner.y;

    let dot = dx1 * dx2 + dy1 * dy2;
    let cross = dx1 * dy2 - dy1 * dx2;
    let angle = cross.atan2(dot).to_degrees();
    angle.abs()
}

/// Generate arc segments approximating a smooth curve at a corner.
///
/// The arc is centred on the corner with the given `radius`, smoothly
/// transitioning from the incoming to outgoing direction.
#[must_use]
pub fn smooth_corner_arc(
    prev: &Point,
    corner: &Point,
    next: &Point,
    radius: f64,
) -> Vec<CutSegment> {
    let mut result = Vec::new();

    let len_in = (corner.x - prev.x).hypot(corner.y - prev.y);
    let len_out = (next.x - corner.x).hypot(next.y - corner.y);
    if len_in < 1e-12 || len_out < 1e-12 {
        return result;
    }

    // Direction vectors (unit)
    let in_dx = (corner.x - prev.x) / len_in;
    let in_dy = (corner.y - prev.y) / len_in;
    let out_dx = (next.x - corner.x) / len_out;
    let out_dy = (next.y - corner.y) / len_out;

    let r = radius.min(len_in * 0.49).min(len_out * 0.49);

    // Entry point: move back from corner along incoming direction
    let entry = Point::new(corner.x - in_dx * r, corner.y - in_dy * r);
    // Exit point: move forward from corner along outgoing direction
    let exit = Point::new(corner.x + out_dx * r, corner.y + out_dy * r);

    // Approximate the arc with 3 intermediate points using quadratic interpolation
    let steps = 4;
    let mut prev_pt = entry;
    for i in 1..=steps {
        let t = f64::from(i) / f64::from(steps);
        // Quadratic bezier: (1-t)^2 * entry + 2*(1-t)*t * corner + t^2 * exit
        let one_t = 1.0 - t;
        let px = one_t * one_t * entry.x + 2.0 * one_t * t * corner.x + t * t * exit.x;
        let py = one_t * one_t * entry.y + 2.0 * one_t * t * corner.y + t * t * exit.y;
        let next_pt = Point::new(px, py);
        result.push(CutSegment {
            start: prev_pt,
            end: next_pt,
            is_closed: false,
            layer: 0,
        });
        prev_pt = next_pt;
    }

    result
}

/// Smooth corners in a cut path where the turning angle exceeds `angle_threshold_deg`.
///
/// Sharp corners are replaced with small arcs of the given `radius_mm`.
pub fn smooth_corners(path: &mut CutPath, angle_threshold_deg: f64, radius_mm: f64) {
    if path.segments.len() < 3 || radius_mm < 1e-6 || angle_threshold_deg <= 0.0 {
        return;
    }

    let n = path.segments.len();
    let mut new_segments: Vec<CutSegment> = Vec::with_capacity(path.segments.len() * 2);
    let mut i = 0;

    while i < n {
        let prev_point = if i > 0 {
            path.segments[i - 1].start
        } else {
            path.segments[i].start
        };
        let corner = path.segments[i].end;

        let next_point = if i + 1 < n {
            path.segments[i + 1].end
        } else if path.closed && !path.segments.is_empty() {
            path.segments[0].end
        } else {
            // Last segment of open path — push as-is
            new_segments.push(path.segments[i].clone());
            i += 1;
            continue;
        };

        let angle = corner_angle(&prev_point, &corner, &next_point);

        if angle > angle_threshold_deg && angle < 179.0 {
            // Emit the incoming segment (trimmed)
            let arc = smooth_corner_arc(&prev_point, &corner, &next_point, radius_mm);
            if arc.is_empty() {
                new_segments.push(path.segments[i].clone());
            } else {
                // Replace incoming segment end with arc start
                let mut trimmed = path.segments[i].clone();
                if let Some(first_arc) = arc.first() {
                    trimmed.end = first_arc.start;
                }
                if trimmed.length() > 1e-12 {
                    new_segments.push(trimmed);
                }
                new_segments.extend(arc);
            }
        } else {
            new_segments.push(path.segments[i].clone());
        }

        i += 1;
    }

    path.segments = new_segments;
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pt(x: f64, y: f64) -> Point {
        Point::new(x, y)
    }

    fn seg(x1: f64, y1: f64, x2: f64, y2: f64) -> CutSegment {
        CutSegment {
            start: Point::new(x1, y1),
            end: Point::new(x2, y2),
            is_closed: false,
            layer: 0,
        }
    }

    #[test]
    fn angle_straight_line() {
        let angle = corner_angle(&pt(0.0, 0.0), &pt(1.0, 0.0), &pt(2.0, 0.0));
        assert!(
            angle < 1.0,
            "straight line turning angle should be ~0, got {angle}"
        );
    }

    #[test]
    fn angle_right_angle() {
        let angle = corner_angle(&pt(0.0, 0.0), &pt(1.0, 0.0), &pt(1.0, 1.0));
        assert!(
            (angle - 90.0).abs() < 1.0,
            "right angle turning should be ~90, got {angle}"
        );
    }

    #[test]
    fn angle_sharp_reversal() {
        let angle = corner_angle(&pt(0.0, 0.0), &pt(1.0, 0.0), &pt(0.0, 0.0));
        assert!(
            (angle - 180.0).abs() < 1.0,
            "reversal turning angle should be ~180, got {angle}"
        );
    }

    #[test]
    fn smooth_corner_produces_segments() {
        let arc = smooth_corner_arc(&pt(0.0, 0.0), &pt(5.0, 0.0), &pt(5.0, 5.0), 1.0);
        assert!(arc.len() >= 2);
        // First segment should start near entry point
        let first = &arc[0];
        assert!((first.start.x - 4.0).abs() < 0.1);
    }

    #[test]
    fn smooth_corner_degenerate() {
        let arc = smooth_corner_arc(&pt(1.0, 1.0), &pt(1.0, 1.0), &pt(2.0, 2.0), 1.0);
        assert!(arc.is_empty());
    }

    #[test]
    fn smooth_corners_reduces_sharp_angles() {
        let mut path = CutPath {
            segments: vec![
                seg(0.0, 10.0, 10.0, 10.0),
                seg(10.0, 10.0, 10.0, 0.0),
                seg(10.0, 0.0, 20.0, 0.0),
            ],
            layer: 0,
            closed: false,
        };
        smooth_corners(&mut path, 45.0, 1.0);
        // The 90-degree corners should have been smoothed
        assert!(path.segments.len() > 3);
    }

    #[test]
    fn smooth_corners_skips_straight() {
        let mut path = CutPath {
            segments: vec![seg(0.0, 0.0, 5.0, 0.0), seg(5.0, 0.0, 10.0, 0.0)],
            layer: 0,
            closed: false,
        };
        smooth_corners(&mut path, 45.0, 1.0);
        assert_eq!(path.segments.len(), 2);
    }

    #[test]
    fn smooth_corners_too_few_segments() {
        let mut path = CutPath {
            segments: vec![seg(0.0, 0.0, 5.0, 0.0)],
            layer: 0,
            closed: false,
        };
        smooth_corners(&mut path, 45.0, 1.0);
        assert_eq!(path.segments.len(), 1);
    }
}
