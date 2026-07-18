//! Core geometric primitives.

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
    pub fn lerp(&self, other: &Point, t: f64) -> Point {
        Point {
            x: self.x + (other.x - self.x) * t,
            y: self.y + (other.y - self.y) * t,
        }
    }
    pub fn dot(&self, other: &Point) -> f64 {
        self.x * other.x + self.y * other.y
    }
    pub fn cross(&self, other: &Point) -> f64 {
        self.x * other.y - self.y * other.x
    }
    pub fn magnitude(&self) -> f64 {
        (self.x * self.x + self.y * self.y).sqrt()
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

#[derive(Debug, Clone)]
pub struct Segment {
    pub start: Point,
    pub end: Point,
}

impl Segment {
    pub fn new(start: Point, end: Point) -> Self {
        Self { start, end }
    }
    pub fn length(&self) -> f64 {
        self.start.distance_to(&self.end)
    }
    pub fn midpoint(&self) -> Point {
        self.start.lerp(&self.end, 0.5)
    }
    pub fn direction(&self) -> Point {
        (self.end - self.start).normalise()
    }
}

/// Cubic Bezier curve defined by 4 control points.
#[derive(Debug, Clone)]
pub struct BezierCubic {
    pub p0: Point,
    pub p1: Point,
    pub p2: Point,
    pub p3: Point,
}

impl BezierCubic {
    pub fn new(p0: Point, p1: Point, p2: Point, p3: Point) -> Self {
        Self { p0, p1, p2, p3 }
    }

    /// Evaluate the curve at parameter t ∈ [0,1].
    pub fn eval(&self, t: f64) -> Point {
        let mt = 1.0 - t;
        self.p0 * (mt * mt * mt)
            + self.p1 * (3.0 * mt * mt * t)
            + self.p2 * (3.0 * mt * t * t)
            + self.p3 * (t * t * t)
    }

    /// Tangent vector at t.
    pub fn tangent(&self, t: f64) -> Point {
        let mt = 1.0 - t;
        (self.p1 - self.p0) * (3.0 * mt * mt)
            + (self.p2 - self.p1) * (6.0 * mt * t)
            + (self.p3 - self.p2) * (3.0 * t * t)
    }

    /// Split the curve at t using de Casteljau's algorithm.
    pub fn split(&self, t: f64) -> (BezierCubic, BezierCubic) {
        let _mt = 1.0 - t;
        let p01 = self.p0.lerp(&self.p1, t);
        let p12 = self.p1.lerp(&self.p2, t);
        let p23 = self.p2.lerp(&self.p3, t);
        let p012 = p01.lerp(&p12, t);
        let p123 = p12.lerp(&p23, t);
        let pm = p012.lerp(&p123, t);
        (
            BezierCubic::new(self.p0, p01, p012, pm),
            BezierCubic::new(pm, p123, p23, self.p3),
        )
    }

    /// Approximate arc length via Gaussian quadrature (5-point).
    pub fn arc_length(&self) -> f64 {
        const WEIGHTS: [f64; 5] = [0.5688, 0.4786, 0.4786, 0.2370, 0.2370];
        const ABSCISSAE: [f64; 5] = [0.0, 0.5385, -0.5385, 0.9062, -0.9062];
        WEIGHTS
            .iter()
            .zip(ABSCISSAE.iter())
            .map(|(w, x)| {
                let t = 0.5 * (x + 1.0);
                w * self.tangent(t).magnitude()
            })
            .sum::<f64>()
            * 0.5
    }
}

/// Open or closed path composed of cubic bezier segments.
#[derive(Debug, Clone, Default)]
pub struct Path {
    pub segments: Vec<BezierCubic>,
    pub closed: bool,
}

impl Path {
    pub fn new(closed: bool) -> Self {
        Self {
            segments: vec![],
            closed,
        }
    }
    pub fn push(&mut self, seg: BezierCubic) {
        self.segments.push(seg);
    }
    pub fn is_empty(&self) -> bool {
        self.segments.is_empty()
    }
    pub fn len(&self) -> usize {
        self.segments.len()
    }
    pub fn arc_length(&self) -> f64 {
        self.segments.iter().map(|s| s.arc_length()).sum()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use proptest::prelude::*;

    #[test]
    fn point_distance() {
        let a = Point::new(0.0, 0.0);
        let b = Point::new(3.0, 4.0);
        assert!((a.distance_to(&b) - 5.0).abs() < 1e-10);
    }

    #[test]
    fn bezier_endpoints() {
        let b = BezierCubic::new(
            Point::new(0.0, 0.0),
            Point::new(1.0, 2.0),
            Point::new(2.0, 2.0),
            Point::new(3.0, 0.0),
        );
        let start = b.eval(0.0);
        let end = b.eval(1.0);
        assert!((start.x - 0.0).abs() < 1e-10);
        assert!((end.x - 3.0).abs() < 1e-10);
    }

    #[test]
    fn bezier_split_continuity() {
        let b = BezierCubic::new(
            Point::new(0.0, 0.0),
            Point::new(1.0, 3.0),
            Point::new(2.0, 3.0),
            Point::new(3.0, 0.0),
        );
        let (left, right) = b.split(0.5);
        let join = left.eval(1.0);
        let rstart = right.eval(0.0);
        assert!((join.x - rstart.x).abs() < 1e-10, "Split continuity x");
        assert!((join.y - rstart.y).abs() < 1e-10, "Split continuity y");
    }

    proptest! {
        #[test]
        fn point_ops_commutative(ax in -1000.0f64..1000.0, ay in -1000.0f64..1000.0, bx in -1000.0f64..1000.0, by in -1000.0f64..1000.0) {
            let a = Point::new(ax, ay);
            let b = Point::new(bx, by);
            let sum1 = a + b;
            let sum2 = b + a;
            prop_assert!((sum1.x - sum2.x).abs() < 1e-10);
        }

        #[test]
        fn bezier_arc_length_nonneg(x0 in 0.0f64..100.0, y0 in 0.0f64..100.0, x1 in 0.0f64..100.0, y1 in 0.0f64..100.0) {
            let b = BezierCubic::new(Point::new(x0,y0), Point::new(x1,y1), Point::new(50.0,50.0), Point::new(100.0,0.0));
            prop_assert!(b.arc_length() >= 0.0);
        }
    }
}
