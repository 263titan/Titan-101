//! Multi-sensor alignment pipeline solving for 2D affine transformations.

use crate::hal::{BoundedTelemetryQueue, FramePayload, OwnedSensorTelemetry, SensorTelemetry};
use crate::mark_profiles::{MarkProfileType, TargetGeometry};
use crate::types::{HomographyMatrix, Point};
use nalgebra::{Matrix3, SMatrix, Vector3};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::Duration;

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
    pub fn solve_least_squares(nominal: &[(f64, f64)], measured: &[(f64, f64)]) -> Option<Self> {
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
        let det = sum_xx * (sum_yy * nn - sum_y * sum_y) - sum_xy * (sum_xy * nn - sum_y * sum_x)
            + sum_x * (sum_xy * sum_y - sum_yy * sum_x);

        if det.abs() < 1e-7 {
            return None;
        }

        // det_a: replace col 1 with [Σxu, Σyu, Σu]
        let det_a = sum_xu * (sum_yy * nn - sum_y * sum_y) - sum_xy * (sum_yu * nn - sum_y * sum_u)
            + sum_x * (sum_yu * sum_y - sum_yy * sum_u);

        // det_b: replace col 2 with [Σxu, Σyu, Σu]
        let det_b = sum_xx * (sum_yu * nn - sum_y * sum_u) - sum_xu * (sum_xy * nn - sum_y * sum_x)
            + sum_x * (sum_xy * sum_u - sum_yu * sum_x);

        // det_tx: replace col 3 with [Σxu, Σyu, Σu]
        let det_tx = sum_xx * (sum_yy * sum_u - sum_yu * sum_y)
            - sum_xy * (sum_xy * sum_u - sum_yu * sum_x)
            + sum_xu * (sum_xy * sum_y - sum_yy * sum_x);

        // det_d: replace col 1 with [Σxv, Σyv, Σv]
        let det_d = sum_xv * (sum_yy * nn - sum_y * sum_y) - sum_xy * (sum_yv * nn - sum_y * sum_v)
            + sum_x * (sum_yv * sum_y - sum_yy * sum_v);

        // det_e: replace col 2 with [Σxv, Σyv, Σv]
        let det_e = sum_xx * (sum_yv * nn - sum_y * sum_v) - sum_xv * (sum_xy * nn - sum_y * sum_x)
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
                    let (ux, uy) = frame
                        .optics
                        .undistort_point(feature.local_center.0, feature.local_center.1);
                    // Append pixel offset to baseline motor head position
                    self.resolved_measurements.push((ux as f64, uy as f64));
                    return true;
                }
            }
        }
        false
    }

    /// Solves for the Homography transform mapping nominal target coordinates
    /// to physical resolved measurements using the first 4 points.
    pub fn get_homography_transform(&self) -> Option<HomographyMatrix> {
        if self.nominal_targets.len() < 4 || self.resolved_measurements.len() < 4 {
            return None;
        }
        let mut nominal_pts = [Point::new(0.0, 0.0); 4];
        let mut physical_pts = [Point::new(0.0, 0.0); 4];
        for i in 0..4 {
            let n = self.nominal_targets[i];
            let p = self.resolved_measurements[i];
            nominal_pts[i] = Point::new(n.0, n.1);
            physical_pts[i] = Point::new(p.0, p.1);
        }
        RegistrationSolver::compute_homography(&nominal_pts, &physical_pts)
    }
}

/// A thread-isolated registration pipeline wrapper that processes telemetry
/// in a background thread to prevent blocking client threads (like JS event loops).
pub struct ThreadedRegistrationPipeline {
    pipeline: Arc<Mutex<RegistrationPipeline>>,
    queue: Arc<BoundedTelemetryQueue>,
    shutdown: Arc<AtomicBool>,
    worker_thread: Option<JoinHandle<()>>,
}

impl ThreadedRegistrationPipeline {
    /// Spawns a new threaded registration pipeline wrapper.
    pub fn new(
        profile: MarkProfileType,
        specs: TargetGeometry,
        nominal_targets: Vec<(f64, f64)>,
        queue_capacity: usize,
    ) -> Self {
        let mut pipeline = RegistrationPipeline::new(profile, specs);
        pipeline.nominal_targets = nominal_targets;

        let pipeline = Arc::new(Mutex::new(pipeline));
        let queue = Arc::new(BoundedTelemetryQueue::new(queue_capacity));
        let shutdown = Arc::new(AtomicBool::new(false));

        let pipeline_clone = Arc::clone(&pipeline);
        let queue_clone = Arc::clone(&queue);
        let shutdown_clone = Arc::clone(&shutdown);

        let worker_thread = thread::spawn(move || {
            let mut nominal_idx = 0;
            while !shutdown_clone.load(Ordering::Relaxed) {
                if let Some(owned_telemetry) = queue_clone.pop_timeout(Duration::from_millis(50)) {
                    let mut pipeline = pipeline_clone.lock().unwrap();
                    let accepted = match owned_telemetry {
                        OwnedSensorTelemetry::Laser(reading) => pipeline
                            .process_telemetry_packet(SensorTelemetry::Laser(reading), nominal_idx),
                        OwnedSensorTelemetry::VisualFrame(ref frame) => {
                            let ref_telemetry = SensorTelemetry::VisualFrame(FramePayload {
                                width: frame.width,
                                height: frame.height,
                                pixels: &frame.pixels,
                                optics: frame.optics,
                            });
                            pipeline.process_telemetry_packet(ref_telemetry, nominal_idx)
                        }
                    };
                    if accepted {
                        nominal_idx += 1;
                    }
                }
            }
        });

        Self {
            pipeline,
            queue,
            shutdown,
            worker_thread: Some(worker_thread),
        }
    }

    /// Submits a telemetry packet to the processing queue.
    /// This method is non-blocking and safe to call from time-critical paths.
    /// Returns Err if the queue is full (applying backpressure).
    pub fn submit_telemetry(
        &self,
        telemetry: OwnedSensorTelemetry,
    ) -> Result<(), OwnedSensorTelemetry> {
        self.queue.try_push(telemetry)
    }

    /// Submits a telemetry packet, blocking if full (applying blocking backpressure).
    pub fn submit_telemetry_blocking(&self, telemetry: OwnedSensorTelemetry) {
        self.queue.push(telemetry);
    }

    /// Returns the solved affine transform if we have enough measurements.
    pub fn get_transform(&self) -> Option<AffineTransform2D> {
        let pipeline = self.pipeline.lock().unwrap();
        AffineTransform2D::solve_least_squares(
            &pipeline.nominal_targets,
            &pipeline.resolved_measurements,
        )
    }

    /// Returns the solved homography transform if we have at least 4 measurements.
    pub fn get_homography_transform(&self) -> Option<HomographyMatrix> {
        let pipeline = self.pipeline.lock().unwrap();
        pipeline.get_homography_transform()
    }

    /// Returns the number of resolved measurements.
    pub fn resolved_count(&self) -> usize {
        self.pipeline.lock().unwrap().resolved_measurements.len()
    }

    /// Shut down the worker thread and wait for it to exit.
    pub fn shutdown(&mut self) {
        self.shutdown.store(true, Ordering::Relaxed);
        if let Some(handle) = self.worker_thread.take() {
            let _ = handle.join();
        }
    }
}

impl Drop for ThreadedRegistrationPipeline {
    fn drop(&mut self) {
        self.shutdown();
    }
}

pub type Point2D = Point;

pub struct RegistrationSolver;

impl RegistrationSolver {
    /// Computes a scale-invariant 3x3 Homography matrix from 4 matching point pairs
    /// using the Direct Linear Transformation (DLT) algorithm.
    pub fn compute_homography(
        nominal: &[Point2D; 4],
        physical: &[Point2D; 4],
    ) -> Option<HomographyMatrix> {
        // Construct a 9x9 matrix on the stack (8 constraint rows + 1 zero-padded row).
        // nalgebra's thin SVD of an 8x9 matrix only materializes 8 right singular vectors
        // (V^T shape = 8x9), so v_t.row(8) would be out of bounds. Padding to 9x9 forces
        // a full square SVD where V^T is 9x9 and the null-space vector at row(8) is valid.
        let mut a = SMatrix::<f64, 9, 9>::zeros();

        for i in 0..4 {
            let n = nominal[i];
            let p = physical[i];
            let row1 = i * 2;
            let row2 = row1 + 1;

            // First algebraic constraint equation mapping row: [-x, -y, -1,  0,  0,  0,  xx',  yx',  x']
            a[(row1, 0)] = -n.x;
            a[(row1, 1)] = -n.y;
            a[(row1, 2)] = -1.0;
            a[(row1, 6)] = n.x * p.x;
            a[(row1, 7)] = n.y * p.x;
            a[(row1, 8)] = p.x;

            // Second algebraic constraint equation mapping row: [ 0,  0,  0, -x, -y, -1,  xy',  yy',  y']
            a[(row2, 3)] = -n.x;
            a[(row2, 4)] = -n.y;
            a[(row2, 5)] = -1.0;
            a[(row2, 6)] = n.x * p.y;
            a[(row2, 7)] = n.y * p.y;
            a[(row2, 8)] = p.y;
        }

        // Compute Singular Value Decomposition (SVD).
        // nalgebra automatically sorts singular values in descending order.
        let svd = a.svd(true, true);
        let v_t = svd.v_t?;

        // The right-singular vector corresponding to the lowest singular value is the null-space solution
        let h = v_t.row(8);

        Some(HomographyMatrix {
            matrix: [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], h[8]],
        })
    }

    /// Projects a digital nominal toolpath coordinate into distorted physical motor steps.
    pub fn transform_coordinate(matrix: &HomographyMatrix, target: Point2D) -> Option<Point2D> {
        let input = Vector3::new(target.x, target.y, 1.0);
        let h_matrix = Matrix3::new(
            matrix.matrix[0],
            matrix.matrix[1],
            matrix.matrix[2],
            matrix.matrix[3],
            matrix.matrix[4],
            matrix.matrix[5],
            matrix.matrix[6],
            matrix.matrix[7],
            matrix.matrix[8],
        );
        let output = h_matrix * input;

        // Trap division by zero scenarios for highly degraded matrices
        if output.z.abs() < 1e-10 {
            return None;
        }

        // Normalize scale-invariant homogeneous coordinate back to standard 2D plane
        Some(Point2D {
            x: output.x / output.z,
            y: output.y / output.z,
        })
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
        let accepted = pipeline.process_telemetry_packet(SensorTelemetry::VisualFrame(frame), 0);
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

    #[test]
    fn threaded_registration_pipeline_integration() {
        let geo = TargetGeometry {
            nominal_size_mm: 5.0,
            stroke_width_mm: 0.3,
            target_local_point: (0.0, 0.0),
        };
        let nominal_targets = vec![(0.0, 0.0), (100.0, 0.0), (100.0, 100.0)];
        let pipeline = ThreadedRegistrationPipeline::new(
            MarkProfileType::GraphtecLCrop,
            geo,
            nominal_targets,
            10,
        );

        // Submit measurements
        let r1 = LaserReading {
            physical_x: 0.0,
            physical_y: 0.0,
            intensity: 0.1,
        };
        let r2 = LaserReading {
            physical_x: 100.0,
            physical_y: 0.0,
            intensity: 0.1,
        };
        let r3 = LaserReading {
            physical_x: 100.0,
            physical_y: 100.0,
            intensity: 0.1,
        };

        assert!(
            pipeline
                .submit_telemetry(OwnedSensorTelemetry::Laser(r1))
                .is_ok()
        );
        assert!(
            pipeline
                .submit_telemetry(OwnedSensorTelemetry::Laser(r2))
                .is_ok()
        );
        assert!(
            pipeline
                .submit_telemetry(OwnedSensorTelemetry::Laser(r3))
                .is_ok()
        );

        // Wait for processing to complete in background thread
        let mut attempts = 0;
        while pipeline.resolved_count() < 3 && attempts < 50 {
            thread::sleep(Duration::from_millis(10));
            attempts += 1;
        }

        assert_eq!(pipeline.resolved_count(), 3);
        let transform = pipeline.get_transform().unwrap();
        // Since measured == nominal, transform should be identity-ish
        assert!((transform.a - 1.0).abs() < 1e-5);
    }

    const EPSILON: f64 = 1e-6;

    #[test]
    fn test_identity_transformation() {
        let nominal = [
            Point2D { x: 0.0, y: 0.0 },
            Point2D { x: 100.0, y: 0.0 },
            Point2D { x: 100.0, y: 100.0 },
            Point2D { x: 0.0, y: 100.0 },
        ];
        let physical = nominal; // Perfect world target alignment

        let mat = RegistrationSolver::compute_homography(&nominal, &physical)
            .expect("SVD calculation failed on identity array");

        let target = Point2D { x: 50.0, y: 50.0 };
        let mapped = RegistrationSolver::transform_coordinate(&mat, target).unwrap();

        assert!((mapped.x - 50.0).abs() < EPSILON);
        assert!((mapped.y - 50.0).abs() < EPSILON);
    }

    #[test]
    fn test_pure_translation_offset() {
        let nominal = [
            Point2D { x: 0.0, y: 0.0 },
            Point2D { x: 100.0, y: 0.0 },
            Point2D { x: 100.0, y: 100.0 },
            Point2D { x: 0.0, y: 100.0 },
        ];
        // Media load is translated perfectly by X+12.5, Y-4.0
        let physical = [
            Point2D { x: 12.5, y: -4.0 },
            Point2D { x: 112.5, y: -4.0 },
            Point2D { x: 112.5, y: 96.0 },
            Point2D { x: 12.5, y: 96.0 },
        ];

        let mat = RegistrationSolver::compute_homography(&nominal, &physical).unwrap();
        let target = Point2D { x: 20.0, y: 40.0 };
        let mapped = RegistrationSolver::transform_coordinate(&mat, target).unwrap();

        assert!((mapped.x - 32.5).abs() < EPSILON);
        assert!((mapped.y - 36.0).abs() < EPSILON);
    }

    #[test]
    fn test_affine_scale_and_skew() {
        let nominal = [
            Point2D { x: 0.0, y: 0.0 },
            Point2D { x: 10.0, y: 0.0 },
            Point2D { x: 10.0, y: 10.0 },
            Point2D { x: 0.0, y: 10.0 },
        ];
        // Physical points scaled by 2x and sheared slightly
        let physical = [
            Point2D { x: 0.0, y: 0.0 },
            Point2D { x: 20.0, y: 2.0 },
            Point2D { x: 22.0, y: 22.0 },
            Point2D { x: 2.0, y: 20.0 },
        ];

        let mat = RegistrationSolver::compute_homography(&nominal, &physical).unwrap();
        let target = Point2D { x: 5.0, y: 5.0 };
        let mapped = RegistrationSolver::transform_coordinate(&mat, target).unwrap();

        assert!((mapped.x - 11.0).abs() < EPSILON);
        assert!((mapped.y - 11.0).abs() < EPSILON);
    }
}
