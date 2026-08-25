//! Titan True-Shape Nesting Engine
//!
//! GPU-accelerated (future) polygon nesting using No-Fit Polygon computation.
//! Outperforms legacy bounding-box nesters by understanding actual contour geometry,
//! allowing interlocking of complex shapes with grain direction awareness.

pub mod nest;
pub mod nfp;
pub mod parametric;
pub mod polygon;

pub use nest::{NestShape, PlacedShape, TrueShapeNestResult, nest_true_shape};
pub use nfp::{Nfp, slide_along_nfp};
pub use polygon::{Polygon, Pt, minkowski_difference, minkowski_sum};

pub const fn version() -> &'static str {
    env!("CARGO_PKG_VERSION")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn version_not_empty() {
        assert!(!version().is_empty());
    }

    #[test]
    fn end_to_end_nesting() {
        // Nest 6 irregular shapes on a 300mm roll
        let shapes: Vec<NestShape> = (0..6)
            .map(|i| NestShape {
                id: i,
                contour: vec![
                    (0.0, 0.0),
                    (25.0 + i as f64 * 2.0, 0.0),
                    (25.0 + i as f64 * 2.0, 15.0 + i as f64 * 3.0),
                    (0.0, 15.0 + i as f64 * 3.0),
                ],
                allow_rotation: true,
                spacing_mm: 3.0,
                grain_lock: None,
                priority: 0,
                label: Some(format!("Part-{i}")),
            })
            .collect();

        let result = nest_true_shape(&shapes, 300.0, 3, 45.0);
        assert!(result.shape_count == 6);
        assert!(result.placements.len() >= 4); // At least 4 should fit
        assert!(result.media_utilization_percent > 0.0);
        assert!(result.optimization_time_ms > 0.0);
    }

    #[test]
    fn complex_polygon_nfp_overlap() {
        // L-shaped polygon nested against a rectangle
        let l_shape = Polygon::new(vec![
            Pt::new(0.0, 0.0),
            Pt::new(30.0, 0.0),
            Pt::new(30.0, 10.0),
            Pt::new(10.0, 10.0),
            Pt::new(10.0, 30.0),
            Pt::new(0.0, 30.0),
        ]);
        let rect = Polygon::rect(0.0, 0.0, 15.0, 15.0);

        let nfp = Nfp::compute_convex(&l_shape, &rect);
        assert!(nfp.is_some());
        let nfp = nfp.unwrap();

        // Center should be inside NFP (overlap)
        assert!(nfp.contains(nfp.boundary.centroid()));
    }
}
