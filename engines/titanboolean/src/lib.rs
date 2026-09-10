//! `TitanBoolean` Engine — Boolean polygon operations.
//! Implements the Weiler-Atherton algorithm for polygon clipping.
//! Supports Union, Subtract, Intersect, and XOR operations on arbitrary polygons.

// ---------------------------------------------------------------------------
// Core types
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Point {
    pub x: f64,
    pub y: f64,
}

impl Point {
    pub fn new(x: f64, y: f64) -> Self {
        Self { x, y }
    }
    pub fn zero() -> Self {
        Self { x: 0.0, y: 0.0 }
    }
    pub fn distance_to(&self, other: &Point) -> f64 {
        ((self.x - other.x).powi(2) + (self.y - other.y).powi(2)).sqrt()
    }
    pub fn cross(&self, other: &Point) -> f64 {
        self.x * other.y - self.y * other.x
    }
    pub fn dot(&self, other: &Point) -> f64 {
        self.x * other.x + self.y * other.y
    }
    pub fn lerp(&self, other: &Point, t: f64) -> Point {
        Point {
            x: self.x + (other.x - self.x) * t,
            y: self.y + (other.y - self.y) * t,
        }
    }
    pub fn normalise(&self) -> Point {
        let m = self.magnitude();
        if m < 1e-12 {
            Point::zero()
        } else {
            Point {
                x: self.x / m,
                y: self.y / m,
            }
        }
    }
    pub fn magnitude(&self) -> f64 {
        (self.x * self.x + self.y * self.y).sqrt()
    }
}

impl std::ops::Add for Point {
    type Output = Point;
    fn add(self, rhs: Point) -> Point {
        Point {
            x: self.x + rhs.x,
            y: self.y + rhs.y,
        }
    }
}
impl std::ops::Sub for Point {
    type Output = Point;
    fn sub(self, rhs: Point) -> Point {
        Point {
            x: self.x - rhs.x,
            y: self.y - rhs.y,
        }
    }
}
impl std::ops::Mul<f64> for Point {
    type Output = Point;
    fn mul(self, s: f64) -> Point {
        Point {
            x: self.x * s,
            y: self.y * s,
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct Polygon {
    pub vertices: Vec<Point>,
}

impl Polygon {
    pub fn new(vertices: Vec<Point>) -> Self {
        Self { vertices }
    }

    /// Signed area (positive = counter-clockwise winding).
    pub fn area(&self) -> f64 {
        let n = self.vertices.len();
        if n < 3 {
            return 0.0;
        }
        let mut area = 0.0;
        for i in 0..n {
            let j = (i + 1) % n;
            area += self.vertices[i].x * self.vertices[j].y;
            area -= self.vertices[j].x * self.vertices[i].y;
        }
        area / 2.0
    }

    /// Ensure counter-clockwise winding.
    pub fn ensure_ccw(&mut self) {
        if self.area() < 0.0 {
            self.vertices.reverse();
        }
    }

    /// Ensure clockwise winding.
    pub fn ensure_cw(&mut self) {
        if self.area() > 0.0 {
            self.vertices.reverse();
        }
    }

    /// Number of vertices.
    pub fn len(&self) -> usize {
        self.vertices.len()
    }

    /// Whether the polygon has no vertices.
    pub fn is_empty(&self) -> bool {
        self.vertices.is_empty()
    }

    /// Iterate over edges as (start, end) pairs.
    pub fn edges(&self) -> impl Iterator<Item = (Point, Point)> + '_ {
        let n = self.vertices.len();
        (0..n).map(move |i| (self.vertices[i], self.vertices[(i + 1) % n]))
    }

    /// Point-in-polygon test (ray casting).
    pub fn contains_point(&self, p: Point) -> bool {
        let n = self.vertices.len();
        if n < 3 {
            return false;
        }
        let mut inside = false;
        let mut j = n - 1;
        for i in 0..n {
            let pi = self.vertices[i];
            let pj = self.vertices[j];
            if ((pi.y > p.y) != (pj.y > p.y))
                && (p.x < (pj.x - pi.x) * (p.y - pi.y) / (pj.y - pi.y) + pi.x)
            {
                inside = !inside;
            }
            j = i;
        }
        inside
    }

    /// Bounding box: (min_x, min_y, max_x, max_y).
    pub fn bbox(&self) -> (f64, f64, f64, f64) {
        let mut min_x = f64::INFINITY;
        let mut min_y = f64::INFINITY;
        let mut max_x = f64::NEG_INFINITY;
        let mut max_y = f64::NEG_INFINITY;
        for v in &self.vertices {
            min_x = min_x.min(v.x);
            min_y = min_y.min(v.y);
            max_x = max_x.max(v.x);
            max_y = max_y.max(v.y);
        }
        (min_x, min_y, max_x, max_y)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BooleanOp {
    Union,
    Subtract,
    Intersect,
    Xor,
}

/// Clip `subject` against `clip` using the given boolean operation.
///
/// Returns a list of result polygons. For Union and Subtract the result may
/// contain multiple disjoint polygons.
pub fn boolean_op(subject: &Polygon, clip: &Polygon, op: BooleanOp) -> Vec<Polygon> {
    clip_clipper(subject, clip, op)
}

// ---- Boolean operations (Clipper2 backend) ----

/// Decimal places kept when mapping `f64` coordinates onto the integer grid
/// used internally by the Clipper2 engine.
const BOOLEAN_PRECISION: i32 = 4;

fn polygon_to_paths(polygon: &Polygon) -> clipper2_rust::PathsD {
    if polygon.len() < 3 {
        return Vec::new();
    }
    vec![
        polygon
            .vertices
            .iter()
            .map(|p| clipper2_rust::Point::new(p.x, p.y))
            .collect(),
    ]
}

fn paths_to_polygons(paths: clipper2_rust::PathsD) -> Vec<Polygon> {
    paths
        .into_iter()
        .filter(|path| path.len() >= 3)
        .map(|path| Polygon::new(path.into_iter().map(|p| Point::new(p.x, p.y)).collect()))
        .collect()
}

fn clip_clipper(subject: &Polygon, clip: &Polygon, op: BooleanOp) -> Vec<Polygon> {
    let subjects = polygon_to_paths(subject);
    if subjects.is_empty() {
        return Vec::new();
    }
    let clips = polygon_to_paths(clip);
    let fill = clipper2_rust::FillRule::NonZero;
    let result = match op {
        BooleanOp::Union => clipper2_rust::union_d(&subjects, &clips, fill, BOOLEAN_PRECISION),
        BooleanOp::Subtract => {
            clipper2_rust::difference_d(&subjects, &clips, fill, BOOLEAN_PRECISION)
        }
        BooleanOp::Intersect => {
            clipper2_rust::intersect_d(&subjects, &clips, fill, BOOLEAN_PRECISION)
        }
        BooleanOp::Xor => clipper2_rust::xor_d(&subjects, &clips, fill, BOOLEAN_PRECISION),
    };
    paths_to_polygons(result)
}

// ---------------------------------------------------------------------------
// Minkowski sum (used by offset engine)
// ---------------------------------------------------------------------------

/// Compute the Minkowski sum of two convex polygons.
/// Both must be counter-clockwise wound.
pub fn minkowski_sum(a: &Polygon, b: &Polygon) -> Polygon {
    assert!(
        a.len() >= 3 && b.len() >= 3,
        "Need at least 3 vertices each"
    );
    let mut result = Vec::new();

    // Find bottom-left vertex of each
    let ia = (0..a.len())
        .min_by(|&i, &j| {
            a.vertices[i]
                .y
                .partial_cmp(&a.vertices[j].y)
                .unwrap_or(std::cmp::Ordering::Equal)
                .then_with(|| {
                    a.vertices[i]
                        .x
                        .partial_cmp(&a.vertices[j].x)
                        .unwrap_or(std::cmp::Ordering::Equal)
                })
        })
        .expect("minkowski_sum: polygon A is non-empty (asserted len >= 3)");
    let ib = (0..b.len())
        .min_by(|&i, &j| {
            b.vertices[i]
                .y
                .partial_cmp(&b.vertices[j].y)
                .unwrap_or(std::cmp::Ordering::Equal)
                .then_with(|| {
                    b.vertices[i]
                        .x
                        .partial_cmp(&b.vertices[j].x)
                        .unwrap_or(std::cmp::Ordering::Equal)
                })
        })
        .expect("minkowski_sum: polygon B is non-empty (asserted len >= 3)");

    let mut i = 0;
    let mut j = 0;
    result.push(a.vertices[ia] + b.vertices[ib]);

    let n = a.len();
    let m = b.len();

    while i < n || j < m {
        let ai = a.vertices[(ia + i) % n] + b.vertices[(ib + j) % m];
        let bi = a.vertices[(ia + (i + 1) % n) % n] + b.vertices[(ib + j) % m];
        let ci = a.vertices[(ia + i) % n] + b.vertices[(ib + (j + 1) % m) % m];

        let cross = (bi - ai).cross(&(ci - ai));
        if cross <= 1e-10 || j >= m {
            i += 1;
            if i <= n {
                result.push(bi);
            }
        }
        if cross >= -1e-10 || i >= n {
            j += 1;
            if j <= m {
                result.push(ci);
            }
        }
        if i > n && j > m {
            break;
        }
    }

    result.dedup_by(|a, b| a.distance_to(b) < 1e-8);
    Polygon::new(result)
}

/// Create a circle polygon approximation.
pub fn circle_polygon(center: Point, radius: f64, segments: usize) -> Polygon {
    let vertices: Vec<Point> = (0..segments)
        .map(|i| {
            let angle = (i as f64 / segments as f64) * std::f64::consts::TAU;
            Point::new(
                center.x + radius * angle.cos(),
                center.y + radius * angle.sin(),
            )
        })
        .collect();
    Polygon::new(vertices)
}

/// Create a rectangle polygon.
pub fn rect_polygon(x: f64, y: f64, w: f64, h: f64) -> Polygon {
    Polygon::new(vec![
        Point::new(x, y),
        Point::new(x + w, y),
        Point::new(x + w, y + h),
        Point::new(x, y + h),
    ])
}

/// Library version
pub const fn version() -> &'static str {
    env!("CARGO_PKG_VERSION")
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;
    use proptest::prelude::*;

    fn pt(x: f64, y: f64) -> Point {
        Point::new(x, y)
    }

    #[test]
    fn polygon_area_positive() {
        let tri = Polygon::new(vec![pt(0.0, 0.0), pt(4.0, 0.0), pt(2.0, 3.0)]);
        assert!(tri.area() > 0.0);
    }

    #[test]
    fn polygon_contains_point() {
        let square = rect_polygon(0.0, 0.0, 4.0, 4.0);
        assert!(square.contains_point(pt(2.0, 2.0)));
        assert!(!square.contains_point(pt(5.0, 5.0)));
    }

    #[test]
    fn rect_polygon_correct_area() {
        let r = rect_polygon(0.0, 0.0, 3.0, 4.0);
        assert!((r.area() - 12.0).abs() < 1e-10);
    }

    #[test]
    fn circle_polygon_area() {
        let c = circle_polygon(pt(0.0, 0.0), 1.0, 64);
        let area = c.area();
        assert!((area - std::f64::consts::PI).abs() < 0.01);
    }

    #[test]
    fn intersect_overlapping_rects() {
        let a = rect_polygon(0.0, 0.0, 4.0, 4.0);
        let b = rect_polygon(2.0, 2.0, 4.0, 4.0);
        let result = boolean_op(&a, &b, BooleanOp::Intersect);
        assert_eq!(result.len(), 1);
        let inter = &result[0];
        assert!((inter.area() - 4.0).abs() < 0.1);
    }

    #[test]
    fn intersect_non_overlapping() {
        let a = rect_polygon(0.0, 0.0, 2.0, 2.0);
        let b = rect_polygon(5.0, 5.0, 2.0, 2.0);
        let result = boolean_op(&a, &b, BooleanOp::Intersect);
        assert!(result.is_empty());
    }

    #[test]
    fn subtract_non_overlapping() {
        let a = rect_polygon(0.0, 0.0, 4.0, 4.0);
        let b = rect_polygon(5.0, 5.0, 2.0, 2.0);
        let result = boolean_op(&a, &b, BooleanOp::Subtract);
        assert_eq!(result.len(), 1);
        // Area should be unchanged
        assert!((result[0].area() - 16.0).abs() < 0.1);
    }

    #[test]
    fn subtract_fully_contained_creates_hole() {
        let a = rect_polygon(0.0, 0.0, 4.0, 4.0);
        let b = rect_polygon(1.0, 1.0, 2.0, 2.0);
        let result = boolean_op(&a, &b, BooleanOp::Subtract);
        // Outer boundary plus one hole loop.
        assert_eq!(result.len(), 2);
        let total: f64 = result.iter().map(Polygon::area).sum();
        assert!(
            (total - 12.0).abs() < 1e-3,
            "hole area should leave 12, got {total}"
        );
        assert!((result[0].area() - 16.0).abs() < 1e-3);
        assert!((result[1].area() + 4.0).abs() < 1e-3);
    }

    #[test]
    fn union_overlapping_rects() {
        let a = rect_polygon(0.0, 0.0, 4.0, 4.0);
        let b = rect_polygon(2.0, 0.0, 4.0, 4.0);
        let result = boolean_op(&a, &b, BooleanOp::Union);
        assert_eq!(result.len(), 1);
        assert!((result[0].area() - 24.0).abs() < 1e-3);
    }

    #[test]
    fn union_contained_rect() {
        let a = rect_polygon(0.0, 0.0, 4.0, 4.0);
        let b = rect_polygon(1.0, 1.0, 2.0, 2.0);
        let result = boolean_op(&a, &b, BooleanOp::Union);
        assert_eq!(result.len(), 1);
        assert!((result[0].area() - 16.0).abs() < 1e-3);
    }

    #[test]
    fn union_shared_edge_merges() {
        let a = rect_polygon(0.0, 0.0, 2.0, 2.0);
        let b = rect_polygon(2.0, 0.0, 2.0, 2.0);
        let result = boolean_op(&a, &b, BooleanOp::Union);
        assert_eq!(result.len(), 1);
        assert!((result[0].area() - 8.0).abs() < 1e-3);
    }

    #[test]
    fn subtract_overlapping_rects() {
        let a = rect_polygon(0.0, 0.0, 4.0, 4.0);
        let b = rect_polygon(2.0, 0.0, 4.0, 4.0);
        let result = boolean_op(&a, &b, BooleanOp::Subtract);
        assert_eq!(result.len(), 1);
        assert!((result[0].area() - 8.0).abs() < 1e-3);
    }

    #[test]
    fn intersect_fully_contained() {
        let a = rect_polygon(0.0, 0.0, 4.0, 4.0);
        let b = rect_polygon(1.0, 1.0, 2.0, 2.0);
        let result = boolean_op(&a, &b, BooleanOp::Intersect);
        assert_eq!(result.len(), 1);
        assert!((result[0].area() - 4.0).abs() < 1e-3);
    }

    #[test]
    fn xor_overlapping_rects() {
        let a = rect_polygon(0.0, 0.0, 4.0, 4.0);
        let b = rect_polygon(2.0, 0.0, 4.0, 4.0);
        let result = boolean_op(&a, &b, BooleanOp::Xor);
        assert_eq!(result.len(), 2);
        let total: f64 = result.iter().map(Polygon::area).sum();
        assert!((total - 16.0).abs() < 1e-3);
    }

    #[test]
    fn degenerate_subject_yields_nothing() {
        let degenerate = Polygon::new(vec![pt(0.0, 0.0), pt(1.0, 1.0)]);
        let clip = rect_polygon(0.0, 0.0, 2.0, 2.0);
        for op in [
            BooleanOp::Union,
            BooleanOp::Subtract,
            BooleanOp::Intersect,
            BooleanOp::Xor,
        ] {
            assert!(boolean_op(&degenerate, &clip, op).is_empty());
        }
    }

    #[test]
    fn xor_non_overlapping() {
        let a = rect_polygon(0.0, 0.0, 2.0, 2.0);
        let b = rect_polygon(5.0, 5.0, 2.0, 2.0);
        let result = boolean_op(&a, &b, BooleanOp::Xor);
        assert_eq!(result.len(), 2);
    }

    #[test]
    fn union_non_overlapping() {
        let a = rect_polygon(0.0, 0.0, 2.0, 2.0);
        let b = rect_polygon(5.0, 5.0, 2.0, 2.0);
        let result = boolean_op(&a, &b, BooleanOp::Union);
        assert_eq!(result.len(), 2);
    }

    #[test]
    fn minkowski_sum_two_rects() {
        let a = rect_polygon(0.0, 0.0, 1.0, 1.0);
        let b = rect_polygon(0.0, 0.0, 1.0, 1.0);
        let sum = minkowski_sum(&a, &b);
        assert!(sum.len() >= 4);
    }

    #[test]
    fn rect_polygon_vertices() {
        let r = rect_polygon(1.0, 2.0, 3.0, 4.0);
        assert_eq!(r.len(), 4);
        assert!((r.area() - 12.0).abs() < 1e-10);
    }

    proptest! {
        #[test]
        fn rect_area_always_positive(w in 0.1f64..100.0, h in 0.1f64..100.0) {
            let r = rect_polygon(0.0, 0.0, w, h);
            prop_assert!(r.area() > 0.0);
            prop_assert!((r.area() - w * h).abs() < 1e-8);
        }

        #[test]
        fn circle_area_approximates_pi(r in 0.5f64..20.0) {
            let c = circle_polygon(pt(0.0, 0.0), r, 128);
            let expected = std::f64::consts::PI * r * r;
            prop_assert!((c.area() - expected).abs() < 1.0, "area={} expected={}", c.area(), expected);
        }
    }
}
