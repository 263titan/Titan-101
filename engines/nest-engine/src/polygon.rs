//! 2D polygon primitives, convex hull, area, and point-in-polygon tests.

use serde::{Deserialize, Serialize};

/// A 2D point.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct Pt {
    pub x: f64,
    pub y: f64,
}

impl Pt {
    #[inline]
    pub fn new(x: f64, y: f64) -> Self {
        Self { x, y }
    }

    #[inline]
    pub fn dot(self, other: Self) -> f64 {
        self.x * other.x + self.y * other.y
    }

    #[inline]
    pub fn cross(self, other: Self) -> f64 {
        self.x * other.y - self.y * other.x
    }

    #[inline]
    pub fn subtract(self, other: Self) -> Self {
        Self {
            x: self.x - other.x,
            y: self.y - other.y,
        }
    }

    #[inline]
    pub fn translate(self, other: Self) -> Self {
        Self {
            x: self.x + other.x,
            y: self.y + other.y,
        }
    }

    #[inline]
    pub fn scale(self, s: f64) -> Self {
        Self {
            x: self.x * s,
            y: self.y * s,
        }
    }

    #[inline]
    pub fn len_sq(self) -> f64 {
        self.x * self.x + self.y * self.y
    }
}

/// A 2D polygon defined by ordered vertices (CCW winding).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Polygon {
    pub verts: Vec<Pt>,
}

impl Polygon {
    /// Create from vertex list. Does not enforce winding — callers should provide CCW.
    pub fn new(verts: Vec<Pt>) -> Self {
        Self { verts }
    }

    /// Create an axis-aligned rectangle.
    pub fn rect(x: f64, y: f64, w: f64, h: f64) -> Self {
        Self {
            verts: vec![
                Pt::new(x, y),
                Pt::new(x + w, y),
                Pt::new(x + w, y + h),
                Pt::new(x, y + h),
            ],
        }
    }

    /// Number of vertices.
    #[inline]
    pub fn len(&self) -> usize {
        self.verts.len()
    }

    /// Whether the polygon has no vertices.
    #[inline]
    pub fn is_empty(&self) -> bool {
        self.verts.is_empty()
    }

    /// Signed area via shoelace formula. Positive = CCW.
    pub fn area(&self) -> f64 {
        let n = self.verts.len();
        if n < 3 {
            return 0.0;
        }
        let mut a = 0.0;
        for i in 0..n {
            let j = (i + 1) % n;
            a += self.verts[i].x * self.verts[j].y;
            a -= self.verts[j].x * self.verts[i].y;
        }
        a * 0.5
    }

    /// Absolute area.
    pub fn abs_area(&self) -> f64 {
        self.area().abs()
    }

    /// Ensure CCW winding.
    pub fn ensure_ccw(&mut self) {
        if self.area() < 0.0 {
            self.verts.reverse();
        }
    }

    /// Translate all vertices.
    pub fn translate(&mut self, dx: f64, dy: f64) {
        for v in &mut self.verts {
            v.x += dx;
            v.y += dy;
        }
    }

    /// Rotate all vertices around the centroid by `angle` radians.
    pub fn rotate(&mut self, angle: f64) {
        let c = self.centroid();
        let cos = angle.cos();
        let sin = angle.sin();
        for v in &mut self.verts {
            let dx = v.x - c.x;
            let dy = v.y - c.y;
            v.x = c.x + dx * cos - dy * sin;
            v.y = c.y + dx * sin + dy * cos;
        }
    }

    /// Compute the centroid (arithmetic mean of vertices).
    pub fn centroid(&self) -> Pt {
        let n = self.verts.len() as f64;
        if n == 0.0 {
            return Pt::new(0.0, 0.0);
        }
        let sx: f64 = self.verts.iter().map(|v| v.x).sum();
        let sy: f64 = self.verts.iter().map(|v| v.y).sum();
        Pt::new(sx / n, sy / n)
    }

    /// Axis-aligned bounding box: (min_x, min_y, max_x, max_y).
    pub fn aabb(&self) -> (f64, f64, f64, f64) {
        let mut min_x = f64::MAX;
        let mut min_y = f64::MAX;
        let mut max_x = f64::MIN;
        let mut max_y = f64::MIN;
        for v in &self.verts {
            min_x = min_x.min(v.x);
            min_y = min_y.min(v.y);
            max_x = max_x.max(v.x);
            max_y = max_y.max(v.y);
        }
        (min_x, min_y, max_x, max_y)
    }

    /// Width and height of the AABB.
    pub fn bounding_size(&self) -> (f64, f64) {
        let (min_x, min_y, max_x, max_y) = self.aabb();
        (max_x - min_x, max_y - min_y)
    }

    /// Test if a point is inside the polygon using ray casting.
    pub fn contains_point(&self, p: Pt) -> bool {
        let n = self.verts.len();
        if n < 3 {
            return false;
        }
        let mut inside = false;
        let mut j = n - 1;
        for i in 0..n {
            let yi = self.verts[i].y > p.y;
            let yj = self.verts[j].y > p.y;
            if yi != yj {
                let xi = self.verts[i].x;
                let xj = self.verts[j].x;
                if p.x
                    < (xj - xi) * (p.y - self.verts[i].y) / (self.verts[j].y - self.verts[i].y) + xi
                {
                    inside = !inside;
                }
            }
            j = i;
        }
        inside
    }

    /// Compute the convex hull using Andrew's monotone chain algorithm.
    pub fn convex_hull(points: &[Pt]) -> Self {
        let mut pts: Vec<Pt> = points.to_vec();
        if pts.len() <= 1 {
            return Self { verts: pts };
        }
        pts.sort_by(|a, b| {
            a.x.partial_cmp(&b.x)
                .unwrap_or(std::cmp::Ordering::Equal)
                .then_with(|| a.y.partial_cmp(&b.y).unwrap_or(std::cmp::Ordering::Equal))
        });

        let mut lower: Vec<Pt> = Vec::new();
        for &p in &pts {
            while lower.len() >= 2 {
                let q = lower[lower.len() - 2];
                let r = lower[lower.len() - 1];
                if (r.subtract(q)).cross(p.subtract(q)) <= 0.0 {
                    lower.pop();
                } else {
                    break;
                }
            }
            lower.push(p);
        }

        let mut upper: Vec<Pt> = Vec::new();
        for &p in pts.iter().rev() {
            while upper.len() >= 2 {
                let q = upper[upper.len() - 2];
                let r = upper[upper.len() - 1];
                if (r.subtract(q)).cross(p.subtract(q)) <= 0.0 {
                    upper.pop();
                } else {
                    break;
                }
            }
            upper.push(p);
        }

        lower.pop();
        upper.pop();
        lower.extend(upper);
        Self { verts: lower }
    }

    /// Compute minimum-area enclosing rectangle (rotating calipers approximation).
    /// Returns (width, height, angle_radians) of the optimal bounding rectangle.
    pub fn min_enclosing_rect(poly: &Polygon) -> (f64, f64, f64) {
        let hull = Self::convex_hull(&poly.verts);
        let n = hull.verts.len();
        if n <= 2 {
            let (w, h) = poly.bounding_size();
            return (w, h, 0.0);
        }

        let mut best_area = f64::MAX;
        let mut best_w = 0.0;
        let mut best_h = 0.0;
        let mut best_angle = 0.0;

        for i in 0..n {
            let j = (i + 1) % n;
            let edge = hull.verts[j].subtract(hull.verts[i]);
            let edge_len = edge.len_sq().sqrt();
            if edge_len < 1e-12 {
                continue;
            }
            let angle = edge.y.atan2(edge.x);
            let cos = angle.cos();
            let sin = angle.sin();

            let mut min_u = f64::MAX;
            let mut max_u = f64::MIN;
            let mut min_v = f64::MAX;
            let mut max_v = f64::MIN;

            for &p in &hull.verts {
                let u = p.x * cos + p.y * sin;
                let v = -p.x * sin + p.y * cos;
                min_u = min_u.min(u);
                max_u = max_u.max(u);
                min_v = min_v.min(v);
                max_v = max_v.max(v);
            }

            let w = max_u - min_u;
            let h = max_v - min_v;
            let area = w * h;
            if area < best_area {
                best_area = area;
                best_w = w;
                best_h = h;
                best_angle = angle;
            }
        }

        (best_w, best_h, best_angle)
    }
}

/// Compute Minkowski sum of two convex polygons.
/// Both must be convex and CCW-wound.
pub fn minkowski_sum(a: &Polygon, b: &Polygon) -> Polygon {
    if a.is_empty() || b.is_empty() {
        return Polygon::new(Vec::new());
    }

    let na = a.verts.len();
    let nb = b.verts.len();
    let mut result = Vec::with_capacity(na + nb);

    // Find bottom-most, left-most vertex in each
    let ia = (0..na)
        .min_by(|&i, &j| {
            a.verts[i]
                .y
                .partial_cmp(&a.verts[j].y)
                .unwrap_or(std::cmp::Ordering::Equal)
                .then_with(|| {
                    a.verts[i]
                        .x
                        .partial_cmp(&a.verts[j].x)
                        .unwrap_or(std::cmp::Ordering::Equal)
                })
        })
        .unwrap_or(0);
    let ib = (0..nb)
        .min_by(|&i, &j| {
            b.verts[i]
                .y
                .partial_cmp(&b.verts[j].y)
                .unwrap_or(std::cmp::Ordering::Equal)
                .then_with(|| {
                    b.verts[i]
                        .x
                        .partial_cmp(&b.verts[j].x)
                        .unwrap_or(std::cmp::Ordering::Equal)
                })
        })
        .unwrap_or(0);

    let mut i = 0usize;
    let mut j = 0usize;
    result.push(a.verts[ia].translate(b.verts[ib]));

    while i < na || j < nb {
        let ai = a.verts[(ia + i) % na];
        let ai_next = a.verts[(ia + i + 1) % na];
        let bj = b.verts[(ib + j) % nb];
        let bj_next = b.verts[(ib + j + 1) % nb];

        let ea = ai_next.subtract(ai);
        let eb = bj_next.subtract(bj);

        let cross = ea.cross(eb);

        if j >= nb || (i < na && cross > 1e-12) {
            i += 1;
            result.push(a.verts[(ia + i) % na].translate(bj));
        } else if i >= na || cross < -1e-12 {
            j += 1;
            result.push(ai.translate(b.verts[(ib + j) % nb]));
        } else {
            i += 1;
            j += 1;
            result.push(a.verts[(ia + i) % na].translate(b.verts[(ib + j) % nb]));
        }

        if i + j > na + nb + 2 {
            break; // Safety: prevent infinite loop
        }
    }

    result.pop(); // Remove duplicate last point
    Polygon::new(result)
}

/// Compute Minkowski difference (used for No-Fit Polygon).
/// equivalent to MinkowskiSum(A, -B).
pub fn minkowski_difference(a: &Polygon, b: &Polygon) -> Polygon {
    let mut neg_b = Polygon::new(b.verts.iter().map(|v| Pt::new(-v.x, -v.y)).collect());
    neg_b.ensure_ccw();
    minkowski_sum(a, &neg_b)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn point_operations() {
        let a = Pt::new(3.0, 4.0);
        let b = Pt::new(1.0, 2.0);
        assert!((a.dot(b) - 11.0).abs() < 1e-10);
        assert!((a.cross(b) - 2.0).abs() < 1e-10);
        let c = a.subtract(b);
        assert!((c.x - 2.0).abs() < 1e-10);
        assert!((c.y - 2.0).abs() < 1e-10);
    }

    #[test]
    fn rect_area() {
        let p = Polygon::rect(0.0, 0.0, 10.0, 5.0);
        assert!((p.abs_area() - 50.0).abs() < 1e-10);
    }

    #[test]
    fn triangle_area() {
        let p = Polygon::new(vec![
            Pt::new(0.0, 0.0),
            Pt::new(4.0, 0.0),
            Pt::new(0.0, 3.0),
        ]);
        assert!((p.abs_area() - 6.0).abs() < 1e-10);
    }

    #[test]
    fn contains_point_inside() {
        let p = Polygon::rect(0.0, 0.0, 10.0, 10.0);
        assert!(p.contains_point(Pt::new(5.0, 5.0)));
        assert!(!p.contains_point(Pt::new(15.0, 5.0)));
    }

    #[test]
    fn convex_hull_square() {
        let pts = vec![
            Pt::new(0.0, 0.0),
            Pt::new(10.0, 0.0),
            Pt::new(10.0, 10.0),
            Pt::new(0.0, 10.0),
            Pt::new(5.0, 5.0), // Interior point
        ];
        let hull = Polygon::convex_hull(&pts);
        assert_eq!(hull.len(), 4);
    }

    #[test]
    fn convex_hull_collinear() {
        let pts = vec![Pt::new(0.0, 0.0), Pt::new(5.0, 0.0), Pt::new(10.0, 0.0)];
        let hull = Polygon::convex_hull(&pts);
        assert_eq!(hull.len(), 2); // Degenerate: line segment
    }

    #[test]
    fn minkowski_sum_rects() {
        let a = Polygon::rect(0.0, 0.0, 10.0, 10.0);
        let b = Polygon::rect(0.0, 0.0, 5.0, 5.0);
        let s = minkowski_sum(&a, &b);
        assert!(s.len() >= 4);
        // The Minkowski sum of two rectangles is a rectangle of combined size
        let (_, _, max_x, max_y) = s.aabb();
        assert!((max_x - 15.0).abs() < 1.0);
        assert!((max_y - 15.0).abs() < 1.0);
    }

    #[test]
    fn bounding_size() {
        let p = Polygon::rect(5.0, 10.0, 20.0, 30.0);
        let (w, h) = p.bounding_size();
        assert!((w - 20.0).abs() < 1e-10);
        assert!((h - 30.0).abs() < 1e-10);
    }

    #[test]
    fn centroid_rect() {
        let p = Polygon::rect(0.0, 0.0, 10.0, 6.0);
        let c = p.centroid();
        assert!((c.x - 5.0).abs() < 1e-10);
        assert!((c.y - 3.0).abs() < 1e-10);
    }

    #[test]
    fn min_enclosing_rect_square() {
        let p = Polygon::rect(0.0, 0.0, 10.0, 10.0);
        let (w, h, _) = Polygon::min_enclosing_rect(&p);
        assert!((w - 10.0).abs() < 1.0);
        assert!((h - 10.0).abs() < 1.0);
    }
}
