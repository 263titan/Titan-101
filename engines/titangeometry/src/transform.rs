//! 2D affine transforms (translate, rotate, scale, shear).
use crate::types::{BezierCubic, Path, Point};

/// 2D affine matrix: [a, b, c, d, tx, ty]
/// [ a  b  tx ]   [ x ]
/// [ c  d  ty ] × [ y ]
/// [ 0  0   1 ]   [ 1 ]
#[derive(Debug, Clone, Copy)]
pub struct Transform {
    pub a: f64,
    pub b: f64,
    pub c: f64,
    pub d: f64,
    pub tx: f64,
    pub ty: f64,
}

impl Transform {
    pub fn identity() -> Self {
        Self {
            a: 1.0,
            b: 0.0,
            c: 0.0,
            d: 1.0,
            tx: 0.0,
            ty: 0.0,
        }
    }

    pub fn translate(dx: f64, dy: f64) -> Self {
        Self {
            a: 1.0,
            b: 0.0,
            c: 0.0,
            d: 1.0,
            tx: dx,
            ty: dy,
        }
    }

    pub fn scale(sx: f64, sy: f64) -> Self {
        Self {
            a: sx,
            b: 0.0,
            c: 0.0,
            d: sy,
            tx: 0.0,
            ty: 0.0,
        }
    }

    pub fn rotate(radians: f64) -> Self {
        let (s, c) = radians.sin_cos();
        Self {
            a: c,
            b: -s,
            c: s,
            d: c,
            tx: 0.0,
            ty: 0.0,
        }
    }

    pub fn rotate_degrees(deg: f64) -> Self {
        Self::rotate(deg * std::f64::consts::PI / 180.0)
    }

    pub fn apply(&self, p: Point) -> Point {
        Point {
            x: self.a * p.x + self.b * p.y + self.tx,
            y: self.c * p.x + self.d * p.y + self.ty,
        }
    }

    /// Compose: apply `self` first, then `other` (i.e. `other(self(p))`).
    pub fn compose(&self, other: &Transform) -> Transform {
        Transform {
            a: other.a * self.a + other.b * self.c,
            b: other.a * self.b + other.b * self.d,
            c: other.c * self.a + other.d * self.c,
            d: other.c * self.b + other.d * self.d,
            tx: other.a * self.tx + other.b * self.ty + other.tx,
            ty: other.c * self.tx + other.d * self.ty + other.ty,
        }
    }

    pub fn apply_to_bezier(&self, b: &BezierCubic) -> BezierCubic {
        BezierCubic::new(
            self.apply(b.p0),
            self.apply(b.p1),
            self.apply(b.p2),
            self.apply(b.p3),
        )
    }

    pub fn apply_to_path(&self, path: &Path) -> Path {
        Path {
            segments: path
                .segments
                .iter()
                .map(|s| self.apply_to_bezier(s))
                .collect(),
            closed: path.closed,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn identity_is_noop() {
        let p = Point::new(3.0, 4.0);
        let r = Transform::identity().apply(p);
        assert!((r.x - p.x).abs() < 1e-10);
        assert!((r.y - p.y).abs() < 1e-10);
    }
    #[test]
    fn translate() {
        let p = Point::new(0.0, 0.0);
        let r = Transform::translate(5.0, -3.0).apply(p);
        assert!((r.x - 5.0).abs() < 1e-10);
        assert!((r.y + 3.0).abs() < 1e-10);
    }
    #[test]
    fn rotate_90_degrees() {
        let p = Point::new(1.0, 0.0);
        let r = Transform::rotate_degrees(90.0).apply(p);
        assert!((r.x - 0.0).abs() < 1e-6, "x should be ~0, got {}", r.x);
        assert!((r.y - 1.0).abs() < 1e-6, "y should be ~1, got {}", r.y);
    }
    #[test]
    fn compose_translate_scale() {
        let t = Transform::translate(10.0, 0.0).compose(&Transform::scale(2.0, 1.0));
        let r = t.apply(Point::new(5.0, 0.0));
        assert!((r.x - 30.0).abs() < 1e-9);
    }
}
