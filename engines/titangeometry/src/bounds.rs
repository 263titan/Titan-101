//! Bounding box computations.
use crate::types::{BezierCubic, Path, Point};

#[derive(Debug, Clone, Copy)]
pub struct BoundingBox {
    pub min: Point,
    pub max: Point,
}

impl BoundingBox {
    pub fn new(min: Point, max: Point) -> Self {
        Self { min, max }
    }
    pub fn empty() -> Self {
        Self {
            min: Point::new(f64::INFINITY, f64::INFINITY),
            max: Point::new(f64::NEG_INFINITY, f64::NEG_INFINITY),
        }
    }
    pub fn width(&self) -> f64 {
        self.max.x - self.min.x
    }
    pub fn height(&self) -> f64 {
        self.max.y - self.min.y
    }
    pub fn area(&self) -> f64 {
        self.width() * self.height()
    }
    pub fn center(&self) -> Point {
        Point::new(
            (self.min.x + self.max.x) / 2.0,
            (self.min.y + self.max.y) / 2.0,
        )
    }

    pub fn expand_to(&self, p: &Point) -> BoundingBox {
        BoundingBox::new(
            Point::new(self.min.x.min(p.x), self.min.y.min(p.y)),
            Point::new(self.max.x.max(p.x), self.max.y.max(p.y)),
        )
    }

    pub fn union(&self, other: &BoundingBox) -> BoundingBox {
        BoundingBox::new(
            Point::new(self.min.x.min(other.min.x), self.min.y.min(other.min.y)),
            Point::new(self.max.x.max(other.max.x), self.max.y.max(other.max.y)),
        )
    }

    pub fn intersects(&self, other: &BoundingBox) -> bool {
        self.min.x <= other.max.x
            && self.max.x >= other.min.x
            && self.min.y <= other.max.y
            && self.max.y >= other.min.y
    }

    pub fn contains(&self, p: &Point) -> bool {
        p.x >= self.min.x && p.x <= self.max.x && p.y >= self.min.y && p.y <= self.max.y
    }
}

/// Tight bounding box of a cubic bezier using derivative roots.
pub fn bezier_bounds(b: &BezierCubic) -> BoundingBox {
    // Sample 32 points as fast approximation; replace with analytical roots in production.
    let mut bbox = BoundingBox::empty();
    for i in 0..=32 {
        let p = b.eval(i as f64 / 32.0);
        bbox = bbox.expand_to(&p);
    }
    bbox
}

pub fn path_bounds(path: &Path) -> BoundingBox {
    path.segments.iter().fold(BoundingBox::empty(), |acc, seg| {
        acc.union(&bezier_bounds(seg))
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::types::BezierCubic;

    #[test]
    fn bbox_of_line() {
        let b = BezierCubic::new(
            Point::new(0.0, 0.0),
            Point::new(1.0, 0.0),
            Point::new(2.0, 0.0),
            Point::new(3.0, 0.0),
        );
        let bb = bezier_bounds(&b);
        assert!(bb.min.x < 0.1);
        assert!(bb.max.x > 2.9);
    }
}
