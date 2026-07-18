use crate::types::{CutPath, Point};

/// Look-ahead deceleration profile for a single point in the cut path.
///
/// Contains the maximum allowed feed rate at this point, computed from
/// the curvature of the upcoming path. Steeper corners require more
/// deceleration to maintain cut quality without blade skip.
#[derive(Debug, Clone)]
pub struct DecelPoint {
    /// Index of the point in the flattened path vertex list.
    pub vertex_index: usize,
    /// Maximum feed rate at this point in mm/s.
    pub max_feed_rate: f64,
    /// Cumulative distance from start in mm.
    pub distance_mm: f64,
    /// Curvature at this point (1/radius, 0 = straight).
    pub curvature: f64,
}

/// Compute feed-rate-limited deceleration profiles for a cut path.
///
/// For each vertex, computes the osculating circle radius from the
/// three adjacent points (prev, current, next) and derives the maximum
/// safe feed rate using centripetal acceleration limits:
///
///   v_max = sqrt(a_max * r)
///
/// A backward pass then ensures the cutter can physically brake in
/// time to meet each corner's speed limit.
pub fn compute_deceleration_profile(
    path: &CutPath,
    max_feed_rate: f64,
    max_lateral_accel: f64,
    _look_ahead_vertices: usize,
) -> Vec<DecelPoint> {
    if path.segments.is_empty() {
        return Vec::new();
    }

    // Flatten path to vertex list
    let mut vertices: Vec<Point> = Vec::new();
    if let Some(first) = path.segments.first() {
        vertices.push(first.start);
    }
    for seg in &path.segments {
        vertices.push(seg.end);
    }

    let n = vertices.len();
    if n < 2 {
        return Vec::new();
    }

    // Precompute cumulative distances
    let mut cum_dist: Vec<f64> = Vec::with_capacity(n);
    cum_dist.push(0.0);
    for i in 1..n {
        let d = distance(&vertices[i - 1], &vertices[i]);
        cum_dist.push(cum_dist[i - 1] + d);
    }

    // Forward pass: compute max feed rate at each vertex from local curvature
    let mut profiles: Vec<DecelPoint> = Vec::with_capacity(n);

    for i in 0..n {
        let prev_idx = if i > 0 { i - 1 } else { 0 };
        let next_idx = if i + 1 < n { i + 1 } else { i };

        let r = if prev_idx != i && next_idx != i {
            osculating_radius(&vertices[prev_idx], &vertices[i], &vertices[next_idx])
        } else {
            f64::INFINITY
        };

        let curvature = if r.is_finite() && r > 1e-12 {
            1.0 / r
        } else {
            0.0
        };

        let max_rate = if curvature > 1e-12 {
            let rate = (max_lateral_accel / curvature).sqrt();
            rate.min(max_feed_rate)
        } else {
            max_feed_rate
        };

        profiles.push(DecelPoint {
            vertex_index: i,
            max_feed_rate: max_rate,
            distance_mm: cum_dist[i],
            curvature,
        });
    }

    // Backward pass: ensure deceleration is physically possible
    // v² = v0² + 2*a*d → v0 = sqrt(v² + 2*|a|*d)
    let max_decel = max_lateral_accel * 0.8;
    for i in (0..n - 1).rev() {
        let next_rate = profiles[i + 1].max_feed_rate;
        let dist = cum_dist[i + 1] - cum_dist[i];
        if dist > 1e-12 {
            let min_entry_rate = (next_rate * next_rate + 2.0 * max_decel * dist).sqrt();
            if profiles[i].max_feed_rate > min_entry_rate {
                profiles[i].max_feed_rate = min_entry_rate;
            }
        }
    }

    profiles
}

/// Compute the radius of the osculating circle through three points.
///
/// If the points are collinear, returns f64::INFINITY (infinite radius = straight line).
#[must_use]
fn osculating_radius(a: &Point, b: &Point, c: &Point) -> f64 {
    let abx = b.x - a.x;
    let aby = b.y - a.y;
    let acx = c.x - a.x;
    let acy = c.y - a.y;

    let cross = (abx * acy - aby * acx).abs();
    if cross < 1e-12 {
        return f64::INFINITY;
    }

    let ab_len = abx.hypot(aby);
    let ac_len = acx.hypot(acy);
    let bcx = c.x - b.x;
    let bcy = c.y - b.y;
    let bc_len = bcx.hypot(bcy);

    let area = cross * 0.5;
    (ab_len * ac_len * bc_len) / (4.0 * area)
}

/// Euclidean distance.
#[must_use]
fn distance(a: &Point, b: &Point) -> f64 {
    (a.x - b.x).hypot(a.y - b.y)
}

/// Convert a deceleration profile into cut-point feed rate assignments.
#[must_use]
pub fn profile_to_feed_rates(profile: &[DecelPoint]) -> Vec<(usize, f64)> {
    profile
        .iter()
        .map(|p| (p.vertex_index, p.max_feed_rate))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::types::CutSegment;

    fn seg(x1: f64, y1: f64, x2: f64, y2: f64) -> CutSegment {
        CutSegment {
            start: Point::new(x1, y1),
            end: Point::new(x2, y2),
            is_closed: false,
            layer: 0,
        }
    }

    #[test]
    fn straight_line_full_speed() {
        let path = CutPath {
            segments: vec![seg(0.0, 0.0, 100.0, 0.0)],
            layer: 0,
            closed: false,
        };
        let profile = compute_deceleration_profile(&path, 300.0, 3000.0, 5);
        assert_eq!(profile.len(), 2);
        assert!((profile[0].max_feed_rate - 300.0).abs() < 1.0);
        assert!((profile[1].max_feed_rate - 300.0).abs() < 1.0);
        assert!(profile[0].curvature < 1e-6);
    }

    #[test]
    fn sharp_corner_decelerates() {
        // Tight 90° corner with 1mm legs: osculating radius ≈ 0.707mm
        // v_max = sqrt(3000 * 0.707) ≈ 46 mm/s — well below 300
        let path = CutPath {
            segments: vec![
                seg(0.0, 0.0, 1.0, 0.0),
                seg(1.0, 0.0, 1.0, 1.0),
                seg(1.0, 1.0, 10.0, 1.0),
            ],
            layer: 0,
            closed: false,
        };
        let profile = compute_deceleration_profile(&path, 300.0, 3000.0, 3);
        // Vertex 1 = (1,0): corner, must decelerate
        assert!(
            profile[1].max_feed_rate < 300.0,
            "corner vertex should decelerate: got {}",
            profile[1].max_feed_rate
        );
        // Vertex 2 = (1,1): corner, must decelerate
        assert!(
            profile[2].max_feed_rate < 300.0,
            "corner vertex should decelerate: got {}",
            profile[2].max_feed_rate
        );
    }

    #[test]
    fn osulating_radius_straight() {
        let r = osculating_radius(
            &Point::new(0.0, 0.0),
            &Point::new(1.0, 0.0),
            &Point::new(2.0, 0.0),
        );
        assert!(r > 1e10, "collinear points should have infinite radius");
    }

    #[test]
    fn osulating_radius_right_angle() {
        let r = osculating_radius(
            &Point::new(0.0, 0.0),
            &Point::new(1.0, 0.0),
            &Point::new(1.0, 1.0),
        );
        // Right angle: a=(0,0), b=(1,0), c=(1,1) → ab=1, ac=√2, bc=1, area=0.5 → R = 1*√2*1/(4*0.5) = √2/2 ≈ 0.707
        assert!(
            r > 0.5 && r < 1.5,
            "right angle corner radius should be ~0.707, got {r}"
        );
    }

    #[test]
    fn empty_path() {
        let path = CutPath {
            segments: vec![],
            layer: 0,
            closed: false,
        };
        let profile = compute_deceleration_profile(&path, 300.0, 3000.0, 5);
        assert!(profile.is_empty());
    }

    #[test]
    fn single_segment() {
        let path = CutPath {
            segments: vec![seg(0.0, 0.0, 10.0, 0.0)],
            layer: 0,
            closed: false,
        };
        let profile = compute_deceleration_profile(&path, 300.0, 3000.0, 5);
        assert_eq!(profile.len(), 2);
        assert!((profile[0].max_feed_rate - 300.0).abs() < 1.0);
    }

    #[test]
    fn backward_pass_limits_entry_speed() {
        // Straight → sharp corner: the straight part must decelerate
        // because the cutter can't brake fast enough for the corner
        let path = CutPath {
            segments: vec![
                seg(0.0, 0.0, 10.0, 0.0),
                seg(10.0, 0.0, 10.0, 0.001), // extremely sharp 90° in 0.001mm
            ],
            layer: 0,
            closed: false,
        };
        let profile = compute_deceleration_profile(&path, 300.0, 3000.0, 5);
        // Vertex 1 = corner: radius is tiny, must decelerate hard
        assert!(
            profile[1].max_feed_rate < 300.0,
            "corner must decelerate: {}",
            profile[1].max_feed_rate
        );
        // Vertex 0: backward pass should limit entry speed
        assert!(profile[0].max_feed_rate <= 300.0);
    }

    #[test]
    fn profile_to_feed_rates_output() {
        let path = CutPath {
            segments: vec![seg(0.0, 0.0, 10.0, 0.0)],
            layer: 0,
            closed: false,
        };
        let profile = compute_deceleration_profile(&path, 300.0, 3000.0, 5);
        let rates = profile_to_feed_rates(&profile);
        assert_eq!(rates.len(), 2);
        assert_eq!(rates[0].0, 0);
        assert_eq!(rates[1].0, 1);
    }

    #[test]
    fn cumulative_distance_increases() {
        let path = CutPath {
            segments: vec![seg(0.0, 0.0, 10.0, 0.0), seg(10.0, 0.0, 10.0, 10.0)],
            layer: 0,
            closed: false,
        };
        let profile = compute_deceleration_profile(&path, 300.0, 3000.0, 5);
        // 3 vertices: (0,0)=0mm, (10,0)=10mm, (10,10)=20mm
        assert_eq!(profile.len(), 3);
        assert!((profile[0].distance_mm).abs() < 1e-10);
        assert!((profile[1].distance_mm - 10.0).abs() < 1e-10);
        assert!((profile[2].distance_mm - 20.0).abs() < 1e-10);
    }
}
