//! No-Fit Polygon computation for true-shape overlap detection.
//!
//! The No-Fit Polygon (NFP) of two polygons A and B is the locus of all positions
//! of B's reference point such that B touching A (but not overlapping).
//! For convex polygons, NFP(A, B) = MinkowskiDifference(A, B).

use crate::polygon::{Polygon, Pt, minkowski_difference};

/// Pre-computed No-Fit Polygon for a pair of shapes.
#[derive(Debug, Clone)]
pub struct Nfp {
    /// The NFP polygon (convex for convex inputs).
    pub boundary: Polygon,
    /// Reference point of the fixed polygon (its centroid).
    pub origin: Pt,
}

impl Nfp {
    /// Compute NFP for two convex polygons.
    /// `fixed` is the stationary polygon; `orbiting` moves around it.
    /// The NFP boundary defines where the orbiting polygon's reference point
    /// can be placed such that the two polygons touch but don't overlap.
    pub fn compute_convex(fixed: &Polygon, orbiting: &Polygon) -> Option<Self> {
        if fixed.is_empty() || orbiting.is_empty() {
            return None;
        }

        let mut f = fixed.clone();
        let mut o = orbiting.clone();
        f.ensure_ccw();
        o.ensure_ccw();

        // NFP = Minkowski Difference (A, B) which places B at origin and computes
        // the boundary where B's reference point can be while touching A
        let nfp_poly = minkowski_difference(&f, &o);
        if nfp_poly.is_empty() {
            return None;
        }

        Some(Self {
            boundary: nfp_poly,
            origin: fixed.centroid(),
        })
    }

    /// Test if a point (orbiting polygon's reference position) is inside the NFP.
    /// If inside, the orbiting polygon overlaps with the fixed polygon.
    pub fn contains(&self, point: Pt) -> bool {
        self.boundary.contains_point(point)
    }

    /// Find the closest point on the NFP boundary to a given point.
    /// Used for minimum translation distance when resolving overlaps.
    pub fn closest_boundary_point(&self, point: Pt) -> Option<Pt> {
        let verts = &self.boundary.verts;
        let n = verts.len();
        if n < 2 {
            return None;
        }

        let mut best_dist = f64::MAX;
        let mut best_point = verts[0];

        for i in 0..n {
            let j = (i + 1) % n;
            let a = verts[i];
            let b = verts[j];

            // Project point onto line segment ab
            let ab = b.subtract(a);
            let ap = point.subtract(a);
            let ab_len_sq = ab.len_sq();

            if ab_len_sq < 1e-12 {
                // Degenerate edge
                let d = point.subtract(a).len_sq();
                if d < best_dist {
                    best_dist = d;
                    best_point = a;
                }
                continue;
            }

            let t = (ap.dot(ab) / ab_len_sq).clamp(0.0, 1.0);
            let proj = a.translate(ab.scale(t));
            let d = point.subtract(proj).len_sq();
            if d < best_dist {
                best_dist = d;
                best_point = proj;
            }
        }

        Some(best_point)
    }

    /// Compute minimum translation vector to push a point outside the NFP.
    /// Returns None if the point is already outside.
    pub fn min_translation(&self, point: Pt) -> Option<Pt> {
        if !self.contains(point) {
            return None;
        }

        let closest = self.closest_boundary_point(point)?;
        let dir = point.subtract(closest);
        let len = dir.len_sq().sqrt();
        if len < 1e-12 {
            // Point is exactly on boundary — push along the edge normal
            let verts = &self.boundary.verts;
            let n = verts.len();
            if n >= 2 {
                let edge = verts[1].subtract(verts[0]);
                return Some(Pt::new(-edge.y, edge.x).scale(1.0 / edge.len_sq().sqrt()));
            }
            return Some(Pt::new(1.0, 0.0));
        }

        Some(dir.scale(1.0 / len))
    }
}

/// Sliding NFP: simulate orbiting polygon sliding along the edge of the fixed polygon.
/// Returns a series of NFP boundary positions for continuous edge contact.
pub fn slide_along_nfp(nfp: &Nfp, start: Pt, direction: Pt, max_distance: f64) -> Vec<Pt> {
    let mut positions = Vec::new();
    let mut current = start;
    positions.push(current);

    let step = 0.5; // mm per step
    let dir_len = direction.len_sq().sqrt();
    if dir_len < 1e-12 {
        return positions;
    }
    let unit = direction.scale(1.0 / dir_len);

    let mut traveled = 0.0;
    while traveled < max_distance {
        let next = current.translate(unit.scale(step));

        if nfp.contains(next) {
            // Still inside — continue sliding
            current = next;
            traveled += step;
            positions.push(current);
        } else {
            // Exited the NFP — snap to boundary
            if let Some(boundary_pt) = nfp.closest_boundary_point(next) {
                current = boundary_pt;
                positions.push(current);
                traveled += step;
            } else {
                break;
            }
        }
    }

    positions
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nfp_rects_basic() {
        let fixed = Polygon::rect(0.0, 0.0, 100.0, 100.0);
        let orbiting = Polygon::rect(0.0, 0.0, 20.0, 20.0);
        let nfp = Nfp::compute_convex(&fixed, &orbiting).unwrap();

        // NFP should be larger than the fixed polygon (Minkowski diff expands it)
        let (w, h) = nfp.boundary.bounding_size();
        assert!(w > 100.0);
        assert!(h > 100.0);
    }

    #[test]
    fn nfp_contains_interior() {
        let fixed = Polygon::rect(0.0, 0.0, 100.0, 100.0);
        let orbiting = Polygon::rect(0.0, 0.0, 10.0, 10.0);
        let nfp = Nfp::compute_convex(&fixed, &orbiting).unwrap();

        // Center of the NFP should be inside (placing small shape at center of big shape = overlap)
        let center = nfp.boundary.centroid();
        assert!(nfp.contains(center));
    }

    #[test]
    fn nfp_no_overlap_outside() {
        let fixed = Polygon::rect(0.0, 0.0, 10.0, 10.0);
        let orbiting = Polygon::rect(0.0, 0.0, 5.0, 5.0);
        let nfp = Nfp::compute_convex(&fixed, &orbiting).unwrap();

        // Far away point should not be in NFP
        assert!(!nfp.contains(Pt::new(1000.0, 1000.0)));
    }

    #[test]
    fn closest_boundary_point() {
        let fixed = Polygon::rect(0.0, 0.0, 100.0, 100.0);
        let orbiting = Polygon::rect(0.0, 0.0, 10.0, 10.0);
        let nfp = Nfp::compute_convex(&fixed, &orbiting).unwrap();

        let far = Pt::new(1000.0, 1000.0);
        let closest = nfp.closest_boundary_point(far).unwrap();
        // Closest point should be much nearer to the NFP than the original
        let d_orig = far.subtract(nfp.boundary.centroid()).len_sq();
        let d_closest = far.subtract(closest).len_sq();
        assert!(d_closest < d_orig);
    }

    #[test]
    fn min_translation_inside() {
        let fixed = Polygon::rect(0.0, 0.0, 100.0, 100.0);
        let orbiting = Polygon::rect(0.0, 0.0, 20.0, 20.0);
        let nfp = Nfp::compute_convex(&fixed, &orbiting).unwrap();

        let center = nfp.boundary.centroid();
        let mtv = nfp.min_translation(center);
        assert!(mtv.is_some());
        let v = mtv.unwrap();
        // The translation vector should have positive length
        assert!(v.len_sq().sqrt() > 0.0);
    }

    #[test]
    fn min_translation_outside_returns_none() {
        let fixed = Polygon::rect(0.0, 0.0, 10.0, 10.0);
        let orbiting = Polygon::rect(0.0, 0.0, 5.0, 5.0);
        let nfp = Nfp::compute_convex(&fixed, &orbiting).unwrap();
        assert!(nfp.min_translation(Pt::new(1000.0, 1000.0)).is_none());
    }

    #[test]
    fn nfp_triangles() {
        let a = Polygon::new(vec![
            Pt::new(0.0, 0.0),
            Pt::new(10.0, 0.0),
            Pt::new(5.0, 8.0),
        ]);
        let b = Polygon::new(vec![
            Pt::new(0.0, 0.0),
            Pt::new(6.0, 0.0),
            Pt::new(3.0, 4.0),
        ]);
        let nfp = Nfp::compute_convex(&a, &b);
        assert!(nfp.is_some());
        let nfp = nfp.unwrap();
        assert!(nfp.boundary.len() >= 3);
    }

    #[test]
    fn empty_polygon_nfp() {
        let a = Polygon::rect(0.0, 0.0, 10.0, 10.0);
        let b = Polygon::new(Vec::new());
        assert!(Nfp::compute_convex(&a, &b).is_none());
    }

    #[test]
    fn slide_along_nfp_basic() {
        let fixed = Polygon::rect(0.0, 0.0, 200.0, 200.0);
        let orbiting = Polygon::rect(0.0, 0.0, 10.0, 10.0);
        let nfp = Nfp::compute_convex(&fixed, &orbiting).unwrap();
        let start = nfp.boundary.centroid();
        let positions = slide_along_nfp(&nfp, start, Pt::new(1.0, 0.0), 50.0);
        assert!(positions.len() > 1);
    }
}
