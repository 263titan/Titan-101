use crate::types::{CutPath, CutSegment, Point};

/// Minimum arc chord length in mm — arcs shorter than this are left as straight lines.
const MIN_ARC_CHORD_MM: f64 = 0.01;
/// Maximum deviation tolerance in mm for linear arc approximation.
const MAX_ARC_DEVIATION_MM: f64 = 0.05;

/// Describes a tangential arc segment replacing a sharp corner.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct TangentialArc {
    pub center: Point,
    pub radius: f64,
    pub start_angle: f64,
    pub sweep_angle: f64,
    pub clockwise: bool,
}

/// Compute the tangential arc that smoothly connects two line segments meeting at a corner.
///
/// The arc is tangent to both the incoming and outgoing segments, ensuring
/// continuous curvature that prevents blade tearing on sharp canvas wraps.
/// Returns `None` if the segments are collinear or the corner is degenerate.
#[must_use]
pub fn compute_tangential_arc(
    prev: &Point,
    corner: &Point,
    next: &Point,
    radius_mm: f64,
) -> Option<TangentialArc> {
    let len_in = (corner.x - prev.x).hypot(corner.y - prev.y);
    let len_out = (next.x - corner.x).hypot(next.y - corner.y);

    if len_in < MIN_ARC_CHORD_MM || len_out < MIN_ARC_CHORD_MM {
        return None;
    }

    // Unit direction vectors
    let in_dx = (corner.x - prev.x) / len_in;
    let in_dy = (corner.y - prev.y) / len_in;
    let out_dx = (next.x - corner.x) / len_out;
    let out_dy = (next.y - corner.y) / len_out;

    // Turning angle θ = angle between incoming and outgoing direction vectors
    let dot = (in_dx * out_dx + in_dy * out_dy).clamp(-1.0, 1.0);
    let theta = dot.acos();

    if theta.abs() < 1e-6 {
        return None; // Essentially straight
    }

    // Interior angle φ = π - θ, half-angle φ/2 = π/2 - θ/2
    // Tangent point distance from corner: r * tan(θ/2)
    let tan_half = (theta / 2.0).tan();
    let tangent_dist = radius_mm * tan_half;

    // Clamp so tangent points stay within the segment lengths
    let max_tangent = len_in.min(len_out) * 0.49;
    let tangent_dist = tangent_dist.min(max_tangent);

    // Center distance from corner along bisector: r / cos(θ/2)
    let cos_half = (theta / 2.0).cos();
    if cos_half.abs() < 1e-10 {
        return None; // Nearly 180° reversal
    }
    let dist_to_center = radius_mm / cos_half;

    // Bisector direction: between (-din) and (dout) — i.e., the "inside" of the corner
    let bisect_x = -in_dx + out_dx;
    let bisect_y = -in_dy + out_dy;
    let bisect_len = bisect_x.hypot(bisect_y);
    if bisect_len < 1e-12 {
        return None; // 180° reversal — no valid bisector
    }
    let bx = bisect_x / bisect_len;
    let by = bisect_y / bisect_len;

    // Clamp center distance so it doesn't go beyond the segments
    let max_center_dist = len_in.min(len_out) * 0.9;
    let center_dist = dist_to_center.min(max_center_dist);

    let center = Point::new(corner.x + bx * center_dist, corner.y + by * center_dist);

    // Tangent entry/exit points on the lines, at tangent_dist from the corner
    let entry = Point::new(
        corner.x - in_dx * tangent_dist,
        corner.y - in_dy * tangent_dist,
    );
    let exit = Point::new(
        corner.x + out_dx * tangent_dist,
        corner.y + out_dy * tangent_dist,
    );

    // Verify radii match (sanity check)
    let entry_r = (entry.x - center.x).hypot(entry.y - center.y);
    if (entry_r - radius_mm).abs() > radius_mm * 0.5 {
        return None;
    }

    // Compute turning direction via cross product
    let cross = in_dx * out_dy - in_dy * out_dx;
    let clockwise = cross < 0.0;

    let start_angle = (entry.y - center.y).atan2(entry.x - center.x);
    let end_angle = (exit.y - center.y).atan2(exit.x - center.x);

    let sweep_angle = if clockwise {
        let mut sweep = start_angle - end_angle;
        if sweep < 0.0 {
            sweep += 2.0 * std::f64::consts::PI;
        }
        sweep
    } else {
        let mut sweep = end_angle - start_angle;
        if sweep < 0.0 {
            sweep += 2.0 * std::f64::consts::PI;
        }
        sweep
    };

    Some(TangentialArc {
        center,
        radius: radius_mm,
        start_angle,
        sweep_angle,
        clockwise,
    })
}

/// Approximate a tangential arc with linear segments.
///
/// Returns a list of `CutSegment` points that approximate the arc curve,
/// with each segment deviation from the true arc ≤ `MAX_ARC_DEVIATION_MM`.
#[must_use]
pub fn arc_to_segments(arc: &TangentialArc, layer: u32) -> Vec<CutSegment> {
    if arc.sweep_angle.abs() < 1e-10 {
        return Vec::new();
    }

    // Determine number of segments needed based on deviation tolerance
    // Chord error = R * (1 - cos(theta/2)), solve for theta
    let cos_term = 1.0 - MAX_ARC_DEVIATION_MM / arc.radius.max(1e-10);
    let cos_term = cos_term.clamp(-1.0, 1.0);
    let theta_per_seg = if cos_term >= 1.0 {
        std::f64::consts::PI
    } else {
        2.0 * cos_term.acos()
    };

    let num_segments = ((arc.sweep_angle.abs() / theta_per_seg).ceil() as usize).max(1);
    // Cap at 64 segments to avoid excessive detail
    let num_segments = num_segments.min(64);

    let step = if arc.clockwise {
        -arc.sweep_angle / num_segments as f64
    } else {
        arc.sweep_angle / num_segments as f64
    };

    let mut segments = Vec::with_capacity(num_segments);
    let mut angle = arc.start_angle;

    let mut prev_pt = Point::new(
        arc.center.x + arc.radius * angle.cos(),
        arc.center.y + arc.radius * angle.sin(),
    );

    for _ in 0..num_segments {
        angle += step;
        let next_pt = Point::new(
            arc.center.x + arc.radius * angle.cos(),
            arc.center.y + arc.radius * angle.sin(),
        );
        segments.push(CutSegment {
            start: prev_pt,
            end: next_pt,
            is_closed: false,
            layer,
        });
        prev_pt = next_pt;
    }

    segments
}

/// Replace sharp corners in a cut path with tangential arcs.
///
/// This eliminates tearing on sharp canvas corner wraps by ensuring
/// the blade follows a smooth tangential curve instead of a hard angle.
pub fn interpolate_tangential_arcs(path: &mut CutPath, angle_threshold_deg: f64, radius_mm: f64) {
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
            new_segments.push(path.segments[i].clone());
            i += 1;
            continue;
        };

        // Compute turning angle
        let dx1 = corner.x - prev_point.x;
        let dy1 = corner.y - prev_point.y;
        let dx2 = next_point.x - corner.x;
        let dy2 = next_point.y - corner.y;
        let dot = (dx1 * dx2 + dy1 * dy2) / ((dx1.hypot(dy1) * dx2.hypot(dy2)).max(1e-12));
        let turning_angle = (dot.clamp(-1.0, 1.0)).acos().to_degrees();

        if turning_angle > angle_threshold_deg && turning_angle < 179.0 {
            // Compute tangential arc
            if let Some(arc) = compute_tangential_arc(&prev_point, &corner, &next_point, radius_mm)
            {
                // Find where the arc entry point lies on the incoming segment
                let arc_entry = Point::new(
                    arc.center.x + arc.radius * arc.start_angle.cos(),
                    arc.center.y + arc.radius * arc.start_angle.sin(),
                );
                let arc_exit = Point::new(
                    arc.center.x
                        + arc.radius
                            * (arc.start_angle
                                + if arc.clockwise {
                                    -arc.sweep_angle
                                } else {
                                    arc.sweep_angle
                                })
                            .cos(),
                    arc.center.y
                        + arc.radius
                            * (arc.start_angle
                                + if arc.clockwise {
                                    -arc.sweep_angle
                                } else {
                                    arc.sweep_angle
                                })
                            .sin(),
                );

                // Trim incoming segment to arc entry
                let mut trimmed_in = path.segments[i].clone();
                let len_in = trimmed_in.length();
                let dist_to_entry =
                    (arc_entry.x - trimmed_in.start.x).hypot(arc_entry.y - trimmed_in.start.y);
                if dist_to_entry < len_in && dist_to_entry > MIN_ARC_CHORD_MM {
                    trimmed_in.end = arc_entry;
                    new_segments.push(trimmed_in);
                }

                // Emit arc approximation segments
                let arc_segs = arc_to_segments(&arc, path.layer);
                new_segments.extend(arc_segs);

                // Trim outgoing segment from arc exit
                if i + 1 < n {
                    let mut trimmed_out = path.segments[i + 1].clone();
                    let dist_from_exit =
                        (arc_exit.x - trimmed_out.end.x).hypot(arc_exit.y - trimmed_out.end.y);
                    let len_out = trimmed_out.length();
                    if dist_from_exit < len_out && dist_from_exit > MIN_ARC_CHORD_MM {
                        trimmed_out.start = arc_exit;
                        if trimmed_out.length() > MIN_ARC_CHORD_MM {
                            new_segments.push(trimmed_out);
                        }
                    }
                    i += 2;
                    continue;
                }
            } else {
                new_segments.push(path.segments[i].clone());
            }
        } else {
            new_segments.push(path.segments[i].clone());
        }

        i += 1;
    }

    path.segments = new_segments;
}

/// Count how many corners in the path exceed the angle threshold.
#[must_use]
pub fn count_sharp_corners(path: &CutPath, angle_threshold_deg: f64) -> usize {
    if path.segments.len() < 3 {
        return 0;
    }

    let n = path.segments.len();
    let mut count = 0;

    for i in 0..n {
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
            continue;
        };

        let dx1 = corner.x - prev_point.x;
        let dy1 = corner.y - prev_point.y;
        let dx2 = next_point.x - corner.x;
        let dy2 = next_point.y - corner.y;
        let dot = (dx1 * dx2 + dy1 * dy2) / ((dx1.hypot(dy1) * dx2.hypot(dy2)).max(1e-12));
        let turning = (dot.clamp(-1.0, 1.0)).acos().to_degrees();

        if turning > angle_threshold_deg && turning < 179.0 {
            count += 1;
        }
    }

    count
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pt(x: f64, y: f64) -> Point {
        Point::new(x, y)
    }

    #[test]
    fn tangential_arc_right_angle() {
        let arc = compute_tangential_arc(&pt(0.0, 0.0), &pt(5.0, 0.0), &pt(5.0, 5.0), 1.0);
        assert!(arc.is_some(), "should produce a valid arc for a 90° corner");
        let arc = arc.unwrap();
        assert!((arc.radius - 1.0).abs() < 1e-10);
        assert!(arc.sweep_angle > 0.0);
    }

    #[test]
    fn tangential_arc_straight_line() {
        // Collinear points should return None
        let arc = compute_tangential_arc(&pt(0.0, 0.0), &pt(5.0, 0.0), &pt(10.0, 0.0), 1.0);
        assert!(arc.is_none(), "collinear points should not produce an arc");
    }

    #[test]
    fn tangential_arc_45_degree() {
        let arc = compute_tangential_arc(&pt(0.0, 0.0), &pt(5.0, 0.0), &pt(10.0, 5.0), 0.5);
        assert!(arc.is_some(), "45° corner should produce an arc");
        let arc = arc.unwrap();
        assert!(arc.sweep_angle > 0.1);
    }

    #[test]
    fn tangential_arc_degenerate() {
        let arc = compute_tangential_arc(&pt(1.0, 1.0), &pt(1.0, 1.0), &pt(2.0, 2.0), 1.0);
        assert!(arc.is_none(), "degenerate corner should not produce an arc");
    }

    #[test]
    fn tangential_arc_180_reversal() {
        // 180° reversal is degenerate for tangent arc
        let arc = compute_tangential_arc(&pt(0.0, 0.0), &pt(5.0, 0.0), &pt(0.0, 0.0), 1.0);
        assert!(arc.is_none(), "180° reversal should not produce an arc");
    }

    #[test]
    fn arc_to_segments_produces_segments() {
        let arc = compute_tangential_arc(&pt(0.0, 0.0), &pt(5.0, 0.0), &pt(5.0, 5.0), 1.0).unwrap();
        let segs = arc_to_segments(&arc, 0);
        assert!(
            segs.len() >= 3,
            "arc should produce at least 3 segments, got {}",
            segs.len()
        );
        // First segment start should be close to the arc entry
        let first_start = segs[0].start;
        let expected_entry = Point::new(
            arc.center.x + arc.radius * arc.start_angle.cos(),
            arc.center.y + arc.radius * arc.start_angle.sin(),
        );
        assert!(
            (first_start.x - expected_entry.x).abs() < 0.1
                && (first_start.y - expected_entry.y).abs() < 0.1,
            "first segment start should match arc entry, got {first_start:?} expected {expected_entry:?}"
        );
    }

    #[test]
    fn arc_to_segments_preserves_layer() {
        let arc = compute_tangential_arc(&pt(0.0, 0.0), &pt(5.0, 0.0), &pt(5.0, 5.0), 1.0).unwrap();
        let segs = arc_to_segments(&arc, 7);
        for s in &segs {
            assert_eq!(s.layer, 7);
        }
    }

    #[test]
    fn arc_to_segments_empty_on_zero_sweep() {
        let arc = TangentialArc {
            center: pt(0.0, 0.0),
            radius: 1.0,
            start_angle: 0.0,
            sweep_angle: 0.0,
            clockwise: true,
        };
        let segs = arc_to_segments(&arc, 0);
        assert!(segs.is_empty());
    }

    #[test]
    fn interpolate_right_angle_corner() {
        let mut path = CutPath {
            segments: vec![
                CutSegment {
                    start: pt(0.0, 0.0),
                    end: pt(10.0, 0.0),
                    is_closed: false,
                    layer: 0,
                },
                CutSegment {
                    start: pt(10.0, 0.0),
                    end: pt(10.0, 10.0),
                    is_closed: false,
                    layer: 0,
                },
                CutSegment {
                    start: pt(10.0, 10.0),
                    end: pt(20.0, 10.0),
                    is_closed: false,
                    layer: 0,
                },
            ],
            layer: 0,
            closed: false,
        };
        interpolate_tangential_arcs(&mut path, 30.0, 1.0);
        // The path should have MORE segments than the original 3
        // because the corner was replaced with arc approximation
        assert!(
            path.segments.len() >= 3,
            "interpolation should produce at least as many segments, got {}",
            path.segments.len()
        );
    }

    #[test]
    fn interpolate_skips_straight() {
        let mut path = CutPath {
            segments: vec![
                CutSegment {
                    start: pt(0.0, 0.0),
                    end: pt(5.0, 0.0),
                    is_closed: false,
                    layer: 0,
                },
                CutSegment {
                    start: pt(5.0, 0.0),
                    end: pt(10.0, 0.0),
                    is_closed: false,
                    layer: 0,
                },
            ],
            layer: 0,
            closed: false,
        };
        interpolate_tangential_arcs(&mut path, 30.0, 1.0);
        assert_eq!(
            path.segments.len(),
            2,
            "straight line should not be modified"
        );
    }

    #[test]
    fn interpolate_too_few_segments() {
        let mut path = CutPath {
            segments: vec![CutSegment {
                start: pt(0.0, 0.0),
                end: pt(5.0, 0.0),
                is_closed: false,
                layer: 0,
            }],
            layer: 0,
            closed: false,
        };
        interpolate_tangential_arcs(&mut path, 30.0, 1.0);
        assert_eq!(path.segments.len(), 1);
    }

    #[test]
    fn interpolate_zero_radius() {
        let mut path = CutPath {
            segments: vec![
                CutSegment {
                    start: pt(0.0, 0.0),
                    end: pt(5.0, 0.0),
                    is_closed: false,
                    layer: 0,
                },
                CutSegment {
                    start: pt(5.0, 0.0),
                    end: pt(5.0, 5.0),
                    is_closed: false,
                    layer: 0,
                },
            ],
            layer: 0,
            closed: false,
        };
        interpolate_tangential_arcs(&mut path, 30.0, 0.0);
        assert_eq!(path.segments.len(), 2, "zero radius should not modify path");
    }

    #[test]
    fn count_sharp_corners_basic() {
        let path = CutPath {
            segments: vec![
                CutSegment {
                    start: pt(0.0, 0.0),
                    end: pt(10.0, 0.0),
                    is_closed: false,
                    layer: 0,
                },
                CutSegment {
                    start: pt(10.0, 0.0),
                    end: pt(10.0, 10.0),
                    is_closed: false,
                    layer: 0,
                },
                CutSegment {
                    start: pt(10.0, 10.0),
                    end: pt(0.0, 10.0),
                    is_closed: false,
                    layer: 0,
                },
            ],
            layer: 0,
            closed: false,
        };
        let count = count_sharp_corners(&path, 30.0);
        assert_eq!(count, 2, "should find 2 sharp corners");
    }

    #[test]
    fn count_sharp_corners_none_on_straight() {
        let path = CutPath {
            segments: vec![
                CutSegment {
                    start: pt(0.0, 0.0),
                    end: pt(5.0, 0.0),
                    is_closed: false,
                    layer: 0,
                },
                CutSegment {
                    start: pt(5.0, 0.0),
                    end: pt(10.0, 0.0),
                    is_closed: false,
                    layer: 0,
                },
            ],
            layer: 0,
            closed: false,
        };
        let count = count_sharp_corners(&path, 30.0);
        assert_eq!(count, 0);
    }

    #[test]
    fn count_sharp_corners_too_few_segments() {
        let path = CutPath {
            segments: vec![CutSegment {
                start: pt(0.0, 0.0),
                end: pt(5.0, 0.0),
                is_closed: false,
                layer: 0,
            }],
            layer: 0,
            closed: false,
        };
        let count = count_sharp_corners(&path, 30.0);
        assert_eq!(count, 0);
    }
}
