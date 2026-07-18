//! Line segment intersection and segment-polygon containment.
use crate::types::Point;

/// A 2D line segment.
#[derive(Debug, Clone, Copy)]
pub struct Segment2 {
    pub start: Point,
    pub end: Point,
}

impl Segment2 {
    pub fn new(start: Point, end: Point) -> Self {
        Self { start, end }
    }

    pub fn length(&self) -> f64 {
        self.start.distance_to(&self.end)
    }

    pub fn direction(&self) -> Point {
        (self.end - self.start).normalise()
    }

    /// Signed area of the triangle formed by this segment's start, end, and point `p`.
    /// Positive if `p` is to the left of the directed segment.
    pub fn orientation(&self, p: Point) -> f64 {
        (self.end.x - self.start.x) * (p.y - self.start.y)
            - (self.end.y - self.start.y) * (p.x - self.start.x)
    }

    /// Check if point `p` lies on this segment (within epsilon).
    pub fn contains_point(&self, p: Point, eps: f64) -> bool {
        let cross = (p.x - self.start.x) * (self.end.y - self.start.y)
            - (p.y - self.start.y) * (self.end.x - self.start.x);
        if cross.abs() > eps {
            return false;
        }
        let dot = (p.x - self.start.x) * (self.end.x - self.start.x)
            + (p.y - self.start.y) * (self.end.y - self.start.y);
        if dot < -eps {
            return false;
        }
        let sq_len = (self.end.x - self.start.x).powi(2) + (self.end.y - self.start.y).powi(2);
        dot <= sq_len + eps
    }
}

/// Intersection result for two segments.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum SegmentIntersection {
    None,
    /// Segments intersect at a single point.
    Point {
        point: Point,
    },
    /// Segments are collinear and overlap. Returns the two endpoints of the overlapping region.
    Collinear {
        start: Point,
        end: Point,
    },
}

/// Compute the intersection of two line segments using the Shamos-Hoey method.
pub fn segment_intersection(a: Segment2, b: Segment2) -> SegmentIntersection {
    let d1 = a.end - a.start;
    let d2 = b.end - b.start;
    let cross = d1.cross(&d2);

    let denom = cross;
    let abs_eps = 1e-10;

    if denom.abs() < abs_eps {
        // Parallel or collinear
        let o1 = a.orientation(b.start);
        let o2 = a.orientation(b.end);
        if o1.abs() < abs_eps && o2.abs() < abs_eps {
            // Collinear — check overlap
            return collinear_overlap(a, b);
        }
        return SegmentIntersection::None;
    }

    let r = ((b.start.x - a.start.x) * d2.y - (b.start.y - a.start.y) * d2.x) / denom;
    let s = ((b.start.x - a.start.x) * d1.y - (b.start.y - a.start.y) * d1.x) / denom;

    if (0.0..=1.0).contains(&r) && (0.0..=1.0).contains(&s) {
        let point = Point::new(a.start.x + r * d1.x, a.start.y + r * d1.y);
        SegmentIntersection::Point { point }
    } else {
        SegmentIntersection::None
    }
}

fn collinear_overlap(a: Segment2, b: Segment2) -> SegmentIntersection {
    let (a_min, a_max) = along_axis(a);
    let (b_min, b_max) = along_axis(b);
    let lo = a_min.max(b_min);
    let hi = a_max.min(b_max);
    if lo > hi {
        SegmentIntersection::None
    } else {
        let d = a.end - a.start;
        let t_lo = lo;
        let t_hi = hi;
        SegmentIntersection::Collinear {
            start: Point::new(a.start.x + t_lo * d.x, a.start.y + t_lo * d.y),
            end: Point::new(a.start.x + t_hi * d.x, a.start.y + t_hi * d.y),
        }
    }
}

fn along_axis(seg: Segment2) -> (f64, f64) {
    let dx = (seg.end.x - seg.start.x).abs();
    let dy = (seg.end.y - seg.start.y).abs();
    if dx > dy {
        let (lo, hi) = if seg.start.x <= seg.end.x {
            (seg.start.x, seg.end.x)
        } else {
            (seg.end.x, seg.start.x)
        };
        let d = seg.end.x - seg.start.x;
        if d.abs() < 1e-12 {
            return (0.0, 0.0);
        }
        let t0 = (lo - seg.start.x) / d;
        let t1 = (hi - seg.start.x) / d;
        (t0.min(t1), t0.max(t1))
    } else {
        let (lo, hi) = if seg.start.y <= seg.end.y {
            (seg.start.y, seg.end.y)
        } else {
            (seg.end.y, seg.start.y)
        };
        let d = seg.end.y - seg.start.y;
        if d.abs() < 1e-12 {
            return (0.0, 0.0);
        }
        let t0 = (lo - seg.start.y) / d;
        let t1 = (hi - seg.start.y) / d;
        (t0.min(t1), t0.max(t1))
    }
}

/// Point-in-polygon test using the ray casting algorithm.
/// Returns true if `p` is strictly inside `polygon`.
pub fn point_in_polygon(p: Point, polygon: &[Point]) -> bool {
    let n = polygon.len();
    if n < 3 {
        return false;
    }
    let mut inside = false;
    let mut j = n - 1;
    for i in 0..n {
        let pi = polygon[i];
        let pj = polygon[j];
        if ((pi.y > p.y) != (pj.y > p.y))
            && (p.x < (pj.x - pi.x) * (p.y - pi.y) / (pj.y - pi.y) + pi.x)
        {
            inside = !inside;
        }
        j = i;
    }
    inside
}

/// Determine if a point is on the boundary of a polygon (within epsilon).
pub fn point_on_polygon_boundary(p: Point, polygon: &[Point], eps: f64) -> bool {
    let n = polygon.len();
    for i in 0..n {
        let seg = Segment2::new(polygon[i], polygon[(i + 1) % n]);
        if seg.contains_point(p, eps) {
            return true;
        }
    }
    false
}

/// Polygon area using the shoelace formula. Positive for counter-clockwise winding.
pub fn polygon_area(polygon: &[Point]) -> f64 {
    let n = polygon.len();
    if n < 3 {
        return 0.0;
    }
    let mut area = 0.0;
    for i in 0..n {
        let j = (i + 1) % n;
        area += polygon[i].x * polygon[j].y;
        area -= polygon[j].x * polygon[i].y;
    }
    area / 2.0
}

/// Polygon centroid.
pub fn polygon_centroid(polygon: &[Point]) -> Point {
    let n = polygon.len();
    if n == 0 {
        return Point::zero();
    }
    let mut cx = 0.0;
    let mut cy = 0.0;
    let signed_area = polygon_area(polygon);
    let factor = if signed_area.abs() < 1e-12 {
        1.0 / n as f64
    } else {
        1.0 / (6.0 * signed_area)
    };

    for i in 0..n {
        let j = (i + 1) % n;
        let cross = polygon[i].x * polygon[j].y - polygon[j].x * polygon[i].y;
        cx += (polygon[i].x + polygon[j].x) * cross;
        cy += (polygon[i].y + polygon[j].y) * cross;
    }

    if signed_area.abs() < 1e-12 {
        // Degenerate: just average vertices
        for p in polygon {
            cx += p.x;
            cy += p.y;
        }
        Point::new(cx / n as f64, cy / n as f64)
    } else {
        Point::new(cx * factor, cy * factor)
    }
}

/// Compute the convex hull of a set of points using the Andrew's monotone chain algorithm.
pub fn convex_hull(points: &[Point]) -> Vec<Point> {
    let mut pts: Vec<Point> = points.to_vec();
    if pts.len() <= 2 {
        return pts;
    }
    pts.sort_by(|a, b| {
        a.x.partial_cmp(&b.x)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| a.y.partial_cmp(&b.y).unwrap_or(std::cmp::Ordering::Equal))
    });

    let mut hull: Vec<Point> = Vec::with_capacity(2 * pts.len());
    // Lower hull
    for &p in &pts {
        while hull.len() >= 2 {
            let a = hull[hull.len() - 2];
            let b = hull[hull.len() - 1];
            if (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) <= 0.0 {
                hull.pop();
            } else {
                break;
            }
        }
        hull.push(p);
    }
    // Upper hull
    let lower_len = hull.len() + 1;
    for p in pts.iter().rev() {
        while hull.len() >= lower_len {
            let a = hull[hull.len() - 2];
            let b = hull[hull.len() - 1];
            if (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) <= 0.0 {
                hull.pop();
            } else {
                break;
            }
        }
        hull.push(*p);
    }
    hull.pop(); // Remove duplicate start point
    hull
}

/// Distance from a point to a line segment.
pub fn point_to_segment_distance(p: Point, seg: Segment2) -> f64 {
    let d = seg.end - seg.start;
    let len_sq = d.x * d.x + d.y * d.y;
    if len_sq < 1e-12 {
        return p.distance_to(&seg.start);
    }
    let mut t = ((p.x - seg.start.x) * d.x + (p.y - seg.start.y) * d.y) / len_sq;
    t = t.clamp(0.0, 1.0);
    let proj = Point::new(seg.start.x + t * d.x, seg.start.y + t * d.y);
    p.distance_to(&proj)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pt(x: f64, y: f64) -> Point {
        Point::new(x, y)
    }

    #[test]
    fn segment_cross_intersection() {
        let a = Segment2::new(pt(0.0, 0.0), pt(2.0, 2.0));
        let b = Segment2::new(pt(2.0, 0.0), pt(0.0, 2.0));
        match segment_intersection(a, b) {
            SegmentIntersection::Point { point } => {
                assert!((point.x - 1.0).abs() < 1e-10);
                assert!((point.y - 1.0).abs() < 1e-10);
            }
            _ => panic!("Expected point intersection"),
        }
    }

    #[test]
    fn segment_no_intersection() {
        let a = Segment2::new(pt(0.0, 0.0), pt(1.0, 1.0));
        let b = Segment2::new(pt(2.0, 0.0), pt(3.0, 1.0));
        assert_eq!(segment_intersection(a, b), SegmentIntersection::None);
    }

    #[test]
    fn segment_t_intersection() {
        let a = Segment2::new(pt(0.0, 0.0), pt(2.0, 0.0));
        let b = Segment2::new(pt(1.0, -1.0), pt(1.0, 1.0));
        match segment_intersection(a, b) {
            SegmentIntersection::Point { point } => {
                assert!((point.x - 1.0).abs() < 1e-10);
                assert!((point.y - 0.0).abs() < 1e-10);
            }
            _ => panic!("Expected point intersection"),
        }
    }

    #[test]
    fn segment_parallel_no_intersect() {
        let a = Segment2::new(pt(0.0, 0.0), pt(1.0, 0.0));
        let b = Segment2::new(pt(0.0, 1.0), pt(1.0, 1.0));
        assert_eq!(segment_intersection(a, b), SegmentIntersection::None);
    }

    #[test]
    fn point_in_polygon_inside() {
        let square = vec![pt(0.0, 0.0), pt(4.0, 0.0), pt(4.0, 4.0), pt(0.0, 4.0)];
        assert!(point_in_polygon(pt(2.0, 2.0), &square));
    }

    #[test]
    fn point_in_polygon_outside() {
        let square = vec![pt(0.0, 0.0), pt(4.0, 0.0), pt(4.0, 4.0), pt(0.0, 4.0)];
        assert!(!point_in_polygon(pt(5.0, 5.0), &square));
    }

    #[test]
    fn point_in_polygon_triangle() {
        let tri = vec![pt(0.0, 0.0), pt(4.0, 0.0), pt(2.0, 4.0)];
        assert!(point_in_polygon(pt(2.0, 1.0), &tri));
        assert!(!point_in_polygon(pt(0.0, 3.0), &tri));
    }

    #[test]
    fn polygon_area_square() {
        let square = vec![pt(0.0, 0.0), pt(4.0, 0.0), pt(4.0, 4.0), pt(0.0, 4.0)];
        assert!((polygon_area(&square) - 16.0).abs() < 1e-10);
    }

    #[test]
    fn polygon_area_triangle() {
        let tri = vec![pt(0.0, 0.0), pt(4.0, 0.0), pt(2.0, 4.0)];
        assert!((polygon_area(&tri) - 8.0).abs() < 1e-10);
    }

    #[test]
    fn convex_hull_triangle() {
        let pts = vec![pt(0.0, 0.0), pt(2.0, 0.0), pt(1.0, 1.0), pt(1.0, 0.5)];
        let hull = convex_hull(&pts);
        assert_eq!(hull.len(), 3);
    }

    #[test]
    fn convex_hull_square() {
        let pts = vec![
            pt(0.0, 0.0),
            pt(2.0, 0.0),
            pt(2.0, 2.0),
            pt(0.0, 2.0),
            pt(1.0, 1.0),
        ];
        let hull = convex_hull(&pts);
        assert_eq!(hull.len(), 4);
    }

    #[test]
    fn point_to_segment_distance_on_line() {
        let seg = Segment2::new(pt(0.0, 0.0), pt(4.0, 0.0));
        assert!((point_to_segment_distance(pt(2.0, 3.0), seg) - 3.0).abs() < 1e-10);
    }

    #[test]
    fn point_to_segment_distance_end() {
        let seg = Segment2::new(pt(0.0, 0.0), pt(4.0, 0.0));
        assert!((point_to_segment_distance(pt(-2.0, 3.0), seg) - (13.0_f64).sqrt()).abs() < 1e-6);
    }

    #[test]
    fn point_on_boundary() {
        let square = vec![pt(0.0, 0.0), pt(4.0, 0.0), pt(4.0, 4.0), pt(0.0, 4.0)];
        assert!(point_on_polygon_boundary(pt(2.0, 0.0), &square, 1e-10));
        assert!(!point_on_polygon_boundary(pt(2.0, 2.0), &square, 1e-10));
    }

    #[test]
    fn centroid_square() {
        let square = vec![pt(0.0, 0.0), pt(4.0, 0.0), pt(4.0, 4.0), pt(0.0, 4.0)];
        let c = polygon_centroid(&square);
        assert!((c.x - 2.0).abs() < 1e-10);
        assert!((c.y - 2.0).abs() < 1e-10);
    }

    #[test]
    fn segment_contains_point_on() {
        let seg = Segment2::new(pt(0.0, 0.0), pt(4.0, 0.0));
        assert!(seg.contains_point(pt(2.0, 0.0), 1e-10));
        assert!(!seg.contains_point(pt(2.0, 1.0), 1e-10));
    }
}
