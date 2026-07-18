//! Multi-sensor alignment pipeline solving for 2D affine transformations.

use crate::hal::SensorTelemetry;
use crate::mark_profiles::{MarkProfileType, TargetGeometry};

/// Complete 2D Affine Matrix mapping designed print points to corrected hardware points.
///
/// $$x' = a \cdot x + b \cdot y + c_{tx}$$
/// $$y' = d \cdot x + e \cdot y + f_{ty}$$
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct AffineTransform2D {
    pub a: f64,
    pub b: f64,
    pub tx: f64,
    pub d: f64,
    pub e: f64,
    pub ty: f64,
}

impl Default for AffineTransform2D {
    fn default() -> Self {
        Self {
            a: 1.0,
            b: 0.0,
            tx: 0.0,
            d: 0.0,
            e: 1.0,
            ty: 0.0,
        }
    }
}

impl AffineTransform2D {
    /// Maps an intended design coordinate directly to hardware space.
    #[inline]
    pub fn transform_point(&self, x: f64, y: f64) -> (f64, f64) {
        (
            self.a * x + self.b * y + self.tx,
            self.d * x + self.e * y + self.ty,
        )
    }

    /// Resolves an optimal transform matrix from matched point sets using closed-form least squares.
    pub fn solve_least_squares(
        nominal: &[(f64, f64)],
        measured: &[(f64, f64)],
    ) -> Option<Self> {
        let n = nominal.len();
        if n < 3 || n != measured.len() {
            return None;
        }

        let mut sum_x = 0.0;
        let mut sum_y = 0.0;
        let mut sum_xx = 0.0;
        let mut sum_yy = 0.0;
        let mut sum_xy = 0.0;
        let mut sum_u = 0.0;
        let mut sum_v = 0.0;
        let mut sum_xu = 0.0;
        let mut sum_yu = 0.0;
        let mut sum_xv = 0.0;
        let mut sum_yv = 0.0;

        for i in 0..n {
            let (x, y) = nominal[i];
            let (u, v) = measured[i];
            sum_x += x;
            sum_y += y;
            sum_xx += x * x;
            sum_yy += y * y;
            sum_xy += x * y;
            sum_u += u;
            sum_v += v;
            sum_xu += x * u;
            sum_yu += y * u;
            sum_xv += x * v;
            sum_yv += y * v;
        }

        // Normal equation coefficient matrix (shared by both rows):
        //   | Σxx  Σxy  Σx |       RHS for (a,b,tx): | Σxu |
        //   | Σxy  Σyy  Σy |       RHS for (d,e,ty): | Σyu |  and  | Σxv |
        //   | Σx   Σy   N  |                           | Σu  |       | Σv  |
        let nn = n as f64;

        // 3x3 determinant via cofactor expansion along first row
        let det = sum_xx * (sum_yy * nn - sum_y * sum_y)
            - sum_xy * (sum_xy * nn - sum_y * sum_x)
            + sum_x * (sum_xy * sum_y - sum_yy * sum_x);

        if det.abs() < 1e-7 {
            return None;
        }

        // det_a: replace col 1 with [Σxu, Σyu, Σu]
        let det_a = sum_xu * (sum_yy * nn - sum_y * sum_y)
            - sum_xy * (sum_yu * nn - sum_y * sum_u)
            + sum_x * (sum_yu * sum_y - sum_yy * sum_u);

        // det_b: replace col 2 with [Σxu, Σyu, Σu]
        let det_b = sum_xx * (sum_yu * nn - sum_y * sum_u)
            - sum_xu * (sum_xy * nn - sum_y * sum_x)
            + sum_x * (sum_xy * sum_u - sum_yu * sum_x);

        // det_tx: replace col 3 with [Σxu, Σyu, Σu]
        let det_tx = sum_xx * (sum_yy * sum_u - sum_yu * sum_y)
            - sum_xy * (sum_xy * sum_u - sum_yu * sum_x)
            + sum_xu * (sum_xy * sum_y - sum_yy * sum_x);

        // det_d: replace col 1 with [Σxv, Σyv, Σv]
        let det_d = sum_xv * (sum_yy * nn - sum_y * sum_y)
            - sum_xy * (sum_yv * nn - sum_y * sum_v)
            + sum_x * (sum_yv * sum_y - sum_yy * sum_v);

        // det_e: replace col 2 with [Σxv, Σyv, Σv]
        let det_e = sum_xx * (sum_yv * nn - sum_y * sum_v)
            - sum_xv * (sum_xy * nn - sum_y * sum_x)
            + sum_x * (sum_xy * sum_v - sum_yv * sum_x);

        // det_ty: replace col 3 with [Σxv, Σyv, Σv]
        let det_ty = sum_xx * (sum_yy * sum_v - sum_yv * sum_y)
            - sum_xy * (sum_xy * sum_v - sum_yv * sum_x)
            + sum_xv * (sum_xy * sum_y - sum_yy * sum_x);

        Some(AffineTransform2D {
            a: det_a / det,
            b: det_b / det,
            tx: det_tx / det,
            d: det_d / det,
            e: det_e / det,
            ty: det_ty / det,
        })
    }
}

/// Orchestrator for incoming telemetry feeds, mapping targets to hardware positions.
pub struct RegistrationPipeline {
    pub profile_type: MarkProfileType,
    pub geometry_specs: TargetGeometry,
    pub nominal_targets: Vec<(f64, f64)>,
    pub resolved_measurements: Vec<(f64, f64)>,
}

impl RegistrationPipeline {
    pub fn new(profile: MarkProfileType, specs: TargetGeometry) -> Self {
        Self {
            profile_type: profile,
            geometry_specs: specs,
            nominal_targets: Vec::new(),
            resolved_measurements: Vec::new(),
        }
    }

    /// Feeds telemetry data into the current alignment pass.
    pub fn process_telemetry_packet(
        &mut self,
        telemetry: SensorTelemetry<'_>,
        nominal_idx: usize,
    ) -> bool {
        if nominal_idx >= self.nominal_targets.len() {
            return false;
        }

        match telemetry {
            SensorTelemetry::Laser(reading) => {
                // If it passes threshold parameters, add the physical encoder coordinate directly
                if reading.intensity < 0.3 {
                    self.resolved_measurements
                        .push((reading.physical_x, reading.physical_y));
                    return true;
                }
            }
            SensorTelemetry::VisualFrame(frame) => {
                // Run binarization and structural search over frame bytes
                if let Some(feature) = self.geometry_specs.calculate_circle_centroid(
                    frame.pixels,
                    frame.width,
                    0,
                    0,
                    frame.width,
                    frame.height,
                ) {
                    let (ux, uy) =
                        frame.optics.undistort_point(feature.local_center.0, feature.local_center.1);
                    // Append pixel offset to baseline motor head position
                    self.resolved_measurements.push((ux as f64, uy as f64));
                    return true;
                }
            }
        }
        false
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::hal::{LaserReading, LensDistortion};

    #[test]
    fn affine_identity() {
        let a = AffineTransform2D::default();
        let (x, y) = a.transform_point(10.0, 20.0);
        assert!((x - 10.0).abs() < 1e-10);
        assert!((y - 20.0).abs() < 1e-10);
    }

    #[test]
    fn affine_translation_only() {
        let a = AffineTransform2D {
            a: 1.0,
            b: 0.0,
            tx: 50.0,
            d: 0.0,
            e: 1.0,
            ty: 30.0,
        };
        let (x, y) = a.transform_point(10.0, 20.0);
        assert!((x - 60.0).abs() < 1e-10);
        assert!((y - 50.0).abs() < 1e-10);
    }

    #[test]
    fn solve_least_squares_identity() {
        let nominal = [(0.0, 0.0), (100.0, 0.0), (100.0, 100.0), (0.0, 100.0)];
        let measured = [(0.0, 0.0), (100.0, 0.0), (100.0, 100.0), (0.0, 100.0)];
        let a = AffineTransform2D::solve_least_squares(&nominal, &measured).unwrap();
        assert!((a.a - 1.0).abs() < 1e-6);
        assert!((a.e - 1.0).abs() < 1e-6);
        assert!(a.tx.abs() < 1e-6);
        assert!(a.ty.abs() < 1e-6);
    }

    #[test]
    fn solve_least_squares_with_translation() {
        let nominal = [(0.0, 0.0), (10.0, 0.0), (10.0, 10.0)];
        let measured = [(5.0, 5.0), (15.0, 5.0), (15.0, 15.0)];
        let a = AffineTransform2D::solve_least_squares(&nominal, &measured).unwrap();
        let (x, y) = a.transform_point(0.0, 0.0);
        assert!((x - 5.0).abs() < 1e-6);
        assert!((y - 5.0).abs() < 1e-6);
    }

    #[test]
    fn solve_least_squares_with_scale() {
        let nominal = [(0.0, 0.0), (10.0, 0.0), (10.0, 10.0)];
        let measured = [(0.0, 0.0), (20.0, 0.0), (20.0, 20.0)];
        let a = AffineTransform2D::solve_least_squares(&nominal, &measured).unwrap();
        let (x, y) = a.transform_point(5.0, 5.0);
        assert!((x - 10.0).abs() < 1e-6);
        assert!((y - 10.0).abs() < 1e-6);
    }

    #[test]
    fn solve_least_squares_too_few_points() {
        let nominal = [(0.0, 0.0), (10.0, 0.0)];
        let measured = [(0.0, 0.0), (10.0, 0.0)];
        assert!(AffineTransform2D::solve_least_squares(&nominal, &measured).is_none());
    }

    #[test]
    fn solve_least_squares_mismatched_lengths() {
        let nominal = [(0.0, 0.0), (10.0, 0.0), (10.0, 10.0)];
        let measured = [(0.0, 0.0), (10.0, 0.0)];
        assert!(AffineTransform2D::solve_least_squares(&nominal, &measured).is_none());
    }

    #[test]
    fn solve_least_squares_collinear_points() {
        // All points on a line — singular matrix
        let nominal = [(0.0, 0.0), (5.0, 0.0), (10.0, 0.0)];
        let measured = [(0.0, 0.0), (5.0, 0.0), (10.0, 0.0)];
        assert!(AffineTransform2D::solve_least_squares(&nominal, &measured).is_none());
    }

    #[test]
    fn registration_pipeline_laser_low_intensity() {
        let geo = TargetGeometry {
            nominal_size_mm: 5.0,
            stroke_width_mm: 0.3,
            target_local_point: (0.0, 0.0),
        };
        let mut pipeline = RegistrationPipeline::new(MarkProfileType::GraphtecLCrop, geo);
        pipeline.nominal_targets.push((100.0, 200.0));

        let reading = LaserReading {
            physical_x: 102.0,
            physical_y: 198.0,
            intensity: 0.15, // Below 0.3 threshold — should be accepted
        };
        let accepted = pipeline.process_telemetry_packet(SensorTelemetry::Laser(reading), 0);
        assert!(accepted);
        assert_eq!(pipeline.resolved_measurements.len(), 1);
        assert!((pipeline.resolved_measurements[0].0 - 102.0).abs() < 1e-6);
    }

    #[test]
    fn registration_pipeline_laser_high_intensity_rejected() {
        let geo = TargetGeometry {
            nominal_size_mm: 5.0,
            stroke_width_mm: 0.3,
            target_local_point: (0.0, 0.0),
        };
        let mut pipeline = RegistrationPipeline::new(MarkProfileType::GraphtecLCrop, geo);
        pipeline.nominal_targets.push((100.0, 200.0));

        let reading = LaserReading {
            physical_x: 102.0,
            physical_y: 198.0,
            intensity: 0.8, // Above 0.3 threshold — should be rejected
        };
        let accepted = pipeline.process_telemetry_packet(SensorTelemetry::Laser(reading), 0);
        assert!(!accepted);
        assert!(pipeline.resolved_measurements.is_empty());
    }

    #[test]
    fn registration_pipeline_visual_frame() {
        let geo = TargetGeometry {
            nominal_size_mm: 5.0,
            stroke_width_mm: 0.3,
            target_local_point: (0.0, 0.0),
        };
        let mut pipeline = RegistrationPipeline::new(MarkProfileType::SummaOposCircle, geo);
        pipeline.nominal_targets.push((50.0, 50.0));

        // Create a 10x10 frame with a dark circle at center
        let mut pixels = vec![255u8; 100];
        for y in 2..8u32 {
            for x in 2..8u32 {
                let dx = x as f32 - 5.0;
                let dy = y as f32 - 5.0;
                if dx * dx + dy * dy <= 9.0 {
                    pixels[(y * 10 + x) as usize] = 0;
                }
            }
        }

        let frame = crate::hal::FramePayload {
            width: 10,
            height: 10,
            pixels: &pixels,
            optics: LensDistortion::default(),
        };
        let accepted = pipeline.process_telemetry_packet(
            SensorTelemetry::VisualFrame(frame),
            0,
        );
        assert!(accepted);
        assert_eq!(pipeline.resolved_measurements.len(), 1);
    }

    #[test]
    fn registration_pipeline_out_of_bounds_index() {
        let geo = TargetGeometry {
            nominal_size_mm: 5.0,
            stroke_width_mm: 0.3,
            target_local_point: (0.0, 0.0),
        };
        let mut pipeline = RegistrationPipeline::new(MarkProfileType::GraphtecLCrop, geo);
        // No nominal targets added — index 0 is out of bounds
        let reading = LaserReading {
            physical_x: 0.0,
            physical_y: 0.0,
            intensity: 0.1,
        };
        let accepted = pipeline.process_telemetry_packet(SensorTelemetry::Laser(reading), 0);
        assert!(!accepted);
    }
}
