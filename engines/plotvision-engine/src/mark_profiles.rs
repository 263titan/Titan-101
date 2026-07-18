//! Specifications and local centroid geometry models for industrial registration marks.

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MarkProfileType {
    /// Perpendicular corner lines (L-shape).
    GraphtecLCrop,
    /// Solid or concentric circle targets.
    SummaOposCircle,
    /// Solid square or rectangular alignment blocks.
    RolandSquareBlock,
    /// Inline tracking points printed along the media margin for ongoing adjustments.
    ContinuousSegment,
}

#[derive(Debug, Clone, PartialEq)]
pub struct TargetGeometry {
    /// Expected width or diameter of the printed mark in millimeters.
    pub nominal_size_mm: f32,
    /// Thickness of the printed lines or outer borders.
    pub stroke_width_mm: f32,
    /// Ideal coordinate position relative to the document origin.
    pub target_local_point: (f64, f64),
}

/// Extracted geometric feature found during computer vision analysis.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct DetectedFeature {
    /// Resolved local pixel center or intersection point.
    pub local_center: (f32, f32),
    /// Sub-pixel accuracy confidence rating (0.0 to 1.0).
    pub confidence: f32,
}

impl TargetGeometry {
    /// Verifies if a detected contour matches the expected geometric profile bounds.
    pub fn verify_contour_dimensions(&self, width: f32, height: f32, aspect_ratio: f32) -> bool {
        let size_tolerance = self.nominal_size_mm * 0.20; // 20% tolerance ceiling
        let min_size = self.nominal_size_mm - size_tolerance;
        let max_size = self.nominal_size_mm + size_tolerance;

        if width < min_size || width > max_size || height < min_size || height > max_size {
            return false;
        }

        // Circles and squares expect an aspect ratio close to 1.0
        (aspect_ratio - 1.0).abs() < 0.15
    }

    /// Locates the exact intersection point of an L-Crop mark from two perpendicular lines.
    pub fn extract_l_crop_intersection(
        &self,
        line_v: (f32, f32),
        line_h: (f32, f32),
    ) -> Option<DetectedFeature> {
        // Simple line intersection math: line_v = (slope_a, intercept_a), line_h = (slope_b, intercept_b)
        let (m1, c1) = line_v;
        let (m2, c2) = line_h;

        if (m1 - m2).abs() < 1e-4 {
            return None; // Parallel lines do not intersect
        }

        let x = (c2 - c1) / (m1 - m2);
        let y = m1 * x + c1;

        Some(DetectedFeature {
            local_center: (x, y),
            confidence: 0.98,
        })
    }

    /// Computes the true center of mass for circle targets using standard moments.
    pub fn calculate_circle_centroid(
        &self,
        pixels: &[u8],
        stride: u32,
        x_start: u32,
        y_start: u32,
        width: u32,
        height: u32,
    ) -> Option<DetectedFeature> {
        let mut m00 = 0.0;
        let mut m10 = 0.0;
        let mut m01 = 0.0;

        for y in 0..height {
            let row_offset = (y_start + y) * stride;
            for x in 0..width {
                let pixel_idx = row_offset + (x_start + x);
                // Inverse intensity maps dark ink pixels to higher mass values
                let mass = 255.0 - pixels[pixel_idx as usize] as f32;

                if mass > 128.0 {
                    // Binarization threshold step
                    m00 += mass;
                    m10 += mass * (x as f32);
                    m01 += mass * (y as f32);
                }
            }
        }

        if m00 < 1.0 {
            return None;
        }

        let cx = x_start as f32 + (m10 / m00);
        let cy = y_start as f32 + (m01 / m00);

        Some(DetectedFeature {
            local_center: (cx, cy),
            confidence: 0.95,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn verify_contour_dimensions_pass() {
        let geo = TargetGeometry {
            nominal_size_mm: 10.0,
            stroke_width_mm: 0.5,
            target_local_point: (0.0, 0.0),
        };
        // 10mm mark with 20% tolerance: 8–12mm acceptable
        assert!(geo.verify_contour_dimensions(10.0, 10.0, 1.0));
        assert!(geo.verify_contour_dimensions(9.5, 10.5, 1.05));
    }

    #[test]
    fn verify_contour_dimensions_fail_too_small() {
        let geo = TargetGeometry {
            nominal_size_mm: 10.0,
            stroke_width_mm: 0.5,
            target_local_point: (0.0, 0.0),
        };
        assert!(!geo.verify_contour_dimensions(5.0, 5.0, 1.0));
    }

    #[test]
    fn verify_contour_dimensions_fail_too_large() {
        let geo = TargetGeometry {
            nominal_size_mm: 10.0,
            stroke_width_mm: 0.5,
            target_local_point: (0.0, 0.0),
        };
        assert!(!geo.verify_contour_dimensions(15.0, 15.0, 1.0));
    }

    #[test]
    fn verify_contour_dimensions_fail_bad_aspect() {
        let geo = TargetGeometry {
            nominal_size_mm: 10.0,
            stroke_width_mm: 0.5,
            target_local_point: (0.0, 0.0),
        };
        assert!(!geo.verify_contour_dimensions(10.0, 10.0, 2.0));
    }

    #[test]
    fn l_crop_intersection_perpendicular() {
        let geo = TargetGeometry {
            nominal_size_mm: 5.0,
            stroke_width_mm: 0.3,
            target_local_point: (100.0, 200.0),
        };
        // Vertical line: y = 2x + 1, Horizontal line: y = 0.5x + 5
        let feature = geo.extract_l_crop_intersection((2.0, 1.0), (0.5, 5.0));
        assert!(feature.is_some());
        let f = feature.unwrap();
        // x = (5-1)/(2-0.5) = 4/1.5 = 2.666..., y = 2*2.667+1 = 6.333...
        assert!((f.local_center.0 - 2.6667).abs() < 0.01);
        assert!((f.local_center.1 - 6.3333).abs() < 0.01);
        assert!(f.confidence > 0.9);
    }

    #[test]
    fn l_crop_intersection_parallel_returns_none() {
        let geo = TargetGeometry {
            nominal_size_mm: 5.0,
            stroke_width_mm: 0.3,
            target_local_point: (0.0, 0.0),
        };
        // Two parallel lines: same slope
        assert!(
            geo.extract_l_crop_intersection((2.0, 1.0), (2.0, 5.0))
                .is_none()
        );
    }

    #[test]
    fn circle_centroid_finds_center() {
        let geo = TargetGeometry {
            nominal_size_mm: 5.0,
            stroke_width_mm: 0.3,
            target_local_point: (0.0, 0.0),
        };
        // 10x10 image with a dark circle at center
        let mut pixels = vec![255u8; 100];
        for y in 2..8u32 {
            for x in 2..8u32 {
                let dx = x as f32 - 5.0;
                let dy = y as f32 - 5.0;
                if dx * dx + dy * dy <= 9.0 {
                    pixels[(y * 10 + x) as usize] = 0; // dark ink
                }
            }
        }
        let feature = geo.calculate_circle_centroid(&pixels, 10, 0, 0, 10, 10);
        assert!(feature.is_some());
        let f = feature.unwrap();
        // Should be near (5, 5)
        assert!((f.local_center.0 - 5.0).abs() < 1.0);
        assert!((f.local_center.1 - 5.0).abs() < 1.0);
    }

    #[test]
    fn circle_centroid_empty_region() {
        let geo = TargetGeometry {
            nominal_size_mm: 5.0,
            stroke_width_mm: 0.3,
            target_local_point: (0.0, 0.0),
        };
        // All white pixels — no mass
        let pixels = vec![255u8; 100];
        assert!(
            geo.calculate_circle_centroid(&pixels, 10, 0, 0, 10, 10)
                .is_none()
        );
    }

    #[test]
    fn mark_profile_types_distinct() {
        assert_ne!(
            MarkProfileType::GraphtecLCrop,
            MarkProfileType::SummaOposCircle
        );
        assert_ne!(
            MarkProfileType::SummaOposCircle,
            MarkProfileType::RolandSquareBlock
        );
        assert_ne!(
            MarkProfileType::RolandSquareBlock,
            MarkProfileType::ContinuousSegment
        );
    }
}
