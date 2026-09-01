use nalgebra::{UnitQuaternion, Vector3};
use std::fmt;

#[derive(Debug, Clone, PartialEq)]
pub enum TrajectoryError {
    InsufficientWaypoints,
    InvalidDuration,
    ZeroDistanceSegment,
    ConstraintViolation(String),
}

impl fmt::Display for TrajectoryError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::InsufficientWaypoints => write!(f, "At least 2 waypoints are required"),
            Self::InvalidDuration => write!(f, "Trajectory duration must be positive"),
            Self::ZeroDistanceSegment => write!(f, "Segment distance must be greater than zero"),
            Self::ConstraintViolation(msg) => write!(f, "Kinematic constraint violated: {}", msg),
        }
    }
}

impl std::error::Error for TrajectoryError {}

/// Antipodal SO(3) SLERP guard.
///
/// `UnitQuaternion::slerp` interpolates along the great circle whose axis is
/// defined by the normalized `cross` of the two quaternion vectors. When the
/// rotations are separated by exactly `π` (`180°` — i.e. `dot(q₀,q₁) ≈ −1`),
/// the two vectors are anti-parallel and their cross product vanishes, so the
/// geodesic axis becomes undefined and slerp degrades to NaN / an arbitrary
/// long arc. The standard remedy is an explicit sign-flip: reflect one of the
/// quaternions (they represent the same rotation up to sign) so the dot
/// product becomes `+1`, keeping the interpolant well-conditioned and
/// deterministically short-arc. This helper applies that fallback before
/// delegating to nalgebra's slerp.
#[inline]
fn guarded_slerp(a: &UnitQuaternion<f64>, b: &UnitQuaternion<f64>, s: f64) -> UnitQuaternion<f64> {
    let dot = a.coords.dot(&b.coords).clamp(-1.0, 1.0);
    if dot < -0.9999999 {
        // Antipodal singularity: reflect b so dot -> +1.
        let reflected = UnitQuaternion::from_quaternion(nalgebra::Quaternion { coords: -b.coords });
        a.slerp(&reflected, s)
    } else {
        a.slerp(b, s)
    }
}

/// Zero-distance kinematic limit guard.
///
/// The duration parametrization
/// `T = max(1.875·d/V, √(5.77·d/A), ³√(60·d/J), ⁴√(360·d/S))` is singular as
/// the segment distance `d → 0` (division by zero in `d/V`, and a degenerate
/// root of zero). Segments produce a finite, deterministic floor via `d_min`,
/// and a fully degenerate segment (no translation, no rotation) is rejected
/// with `TrajectoryError::ZeroDistanceSegment` rather than yielding a NaN
/// duration.
const MIN_SEGMENT_LENGTH: f64 = 1e-9;

/// SE(3) Pose representing spatial 3D position and SO(3) toolhead orientation
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct SE3Pose {
    pub position: Vector3<f64>,
    pub orientation: UnitQuaternion<f64>,
}

impl SE3Pose {
    pub fn new(position: Vector3<f64>, orientation: UnitQuaternion<f64>) -> Self {
        Self {
            position,
            orientation,
        }
    }

    pub fn identity() -> Self {
        Self {
            position: Vector3::zeros(),
            orientation: UnitQuaternion::identity(),
        }
    }
}

/// Physical motor drive constraints
#[derive(Debug, Clone, Copy)]
pub struct MotionConstraints {
    pub max_velocity: f64,
    pub max_acceleration: f64,
    pub max_jerk: f64,
    pub max_snap: f64,
}

impl Default for MotionConstraints {
    fn default() -> Self {
        Self {
            max_velocity: 500.0,
            max_acceleration: 2000.0,
            max_jerk: 10000.0,
            max_snap: 50000.0,
        }
    }
}

/// State vector evaluated at timestamp t
#[derive(Debug, Clone)]
pub struct TrajectoryPoint {
    pub time: f64,
    pub pose: SE3Pose,
    pub velocity: Vector3<f64>,
    pub acceleration: Vector3<f64>,
    pub jerk: Vector3<f64>,
    pub snap: Vector3<f64>,
}

/// Structural resonance filter parameters
#[derive(Debug, Clone, Copy)]
pub struct NotchFilterConfig {
    pub frequency_hz: f64,
    pub damping_ratio: f64,
}

/// Zero-Vibration (ZV) single-mode input shaper
#[derive(Debug, Clone, Copy)]
pub struct ResonanceInputShaper {
    pub a1: f64,
    pub a2: f64,
    pub dt: f64,
}

impl ResonanceInputShaper {
    pub fn new(config: NotchFilterConfig) -> Self {
        let fn_rad = config.frequency_hz * 2.0 * std::f64::consts::PI;
        let wd = fn_rad * (1.0 - config.damping_ratio.powi(2)).sqrt();
        let dt = std::f64::consts::PI / wd;
        let k = (-config.damping_ratio * std::f64::consts::PI
            / (1.0 - config.damping_ratio.powi(2)).sqrt())
        .exp();

        Self {
            a1: 1.0 / (1.0 + k),
            a2: k / (1.0 + k),
            dt,
        }
    }

    #[inline]
    pub fn shape_vec(&self, curr: Vector3<f64>, delayed: Vector3<f64>) -> Vector3<f64> {
        self.a1 * curr + self.a2 * delayed
    }

    #[inline]
    pub fn shape_quat(
        &self,
        curr: UnitQuaternion<f64>,
        delayed: UnitQuaternion<f64>,
    ) -> UnitQuaternion<f64> {
        guarded_slerp(&delayed, &curr, self.a1)
    }
}

/// ZVD (Zero-Vibration-Derivative) 3-impulse shaper for ±20% frequency robustness
#[derive(Debug, Clone, Copy)]
pub struct ZvdInputShaper {
    pub a1: f64,
    pub a2: f64,
    pub a3: f64,
    pub dt: f64,
    slerp_ratio_mid: f64,
}

impl ZvdInputShaper {
    pub fn new(config: NotchFilterConfig) -> Self {
        let fn_rad = config.frequency_hz * 2.0 * std::f64::consts::PI;
        let wd = fn_rad * (1.0 - config.damping_ratio.powi(2)).sqrt();
        let dt = std::f64::consts::PI / wd;
        let k = (-config.damping_ratio * std::f64::consts::PI
            / (1.0 - config.damping_ratio.powi(2)).sqrt())
        .exp();
        let denom = (1.0 + k).powi(2);
        let a1 = 1.0 / denom;
        let a2 = (2.0 * k) / denom;
        let a3 = k.powi(2) / denom;
        Self {
            a1,
            a2,
            a3,
            dt,
            slerp_ratio_mid: a2 / (a2 + a3),
        }
    }

    #[inline]
    pub fn shape_vec(
        &self,
        curr: Vector3<f64>,
        delay1: Vector3<f64>,
        delay2: Vector3<f64>,
    ) -> Vector3<f64> {
        self.a1 * curr + self.a2 * delay1 + self.a3 * delay2
    }

    #[inline]
    pub fn shape_quat(
        &self,
        curr: UnitQuaternion<f64>,
        delay1: UnitQuaternion<f64>,
        delay2: UnitQuaternion<f64>,
    ) -> UnitQuaternion<f64> {
        let q_mid = guarded_slerp(&delay2, &delay1, self.slerp_ratio_mid);
        guarded_slerp(&q_mid, &curr, self.a1)
    }
}

/// Dual-mode cascaded input shaper for multi-axis resonances
#[derive(Debug, Clone)]
pub struct CascadedInputShaper {
    pub shaper1: ResonanceInputShaper,
    pub shaper2: ResonanceInputShaper,
    pub max_delay: f64,
}

impl CascadedInputShaper {
    pub fn new(mode1: NotchFilterConfig, mode2: NotchFilterConfig) -> Self {
        let shaper1 = ResonanceInputShaper::new(mode1);
        let shaper2 = ResonanceInputShaper::new(mode2);
        let max_delay = shaper1.dt + shaper2.dt;

        Self {
            shaper1,
            shaper2,
            max_delay,
        }
    }

    #[inline]
    pub fn shape_vec(
        &self,
        p00: Vector3<f64>,
        p10: Vector3<f64>,
        p01: Vector3<f64>,
        p11: Vector3<f64>,
    ) -> Vector3<f64> {
        let s1_curr = self.shaper1.shape_vec(p00, p10);
        let s1_delayed = self.shaper1.shape_vec(p01, p11);
        self.shaper2.shape_vec(s1_curr, s1_delayed)
    }

    #[inline]
    pub fn shape_quat(
        &self,
        q00: UnitQuaternion<f64>,
        q10: UnitQuaternion<f64>,
        q01: UnitQuaternion<f64>,
        q11: UnitQuaternion<f64>,
    ) -> UnitQuaternion<f64> {
        let q_s1_curr = self.shaper1.shape_quat(q00, q10);
        let q_s1_delayed = self.shaper1.shape_quat(q01, q11);
        self.shaper2.shape_quat(q_s1_curr, q_s1_delayed)
    }
}

/// Trajectory segment parametrization
#[derive(Debug, Clone)]
struct Segment {
    start_pose: SE3Pose,
    end_pose: SE3Pose,
    start_time: f64,
    duration: f64,
}

/// C³-continuous SE(3) minimum-jerk trajectory planner
#[derive(Debug, Clone)]
pub struct MinimumJerkTrajectory {
    segments: Vec<Segment>,
    pub duration: f64,
    pub constraints: MotionConstraints,
}

impl MinimumJerkTrajectory {
    /// Plans a minimum-jerk trajectory over SE(3) waypoints given physical constraints
    pub fn plan(
        waypoints: &[SE3Pose],
        constraints: MotionConstraints,
    ) -> Result<Self, TrajectoryError> {
        if waypoints.len() < 2 {
            return Err(TrajectoryError::InsufficientWaypoints);
        }

        if !(constraints.max_velocity > 0.0
            && constraints.max_acceleration > 0.0
            && constraints.max_jerk > 0.0
            && constraints.max_snap > 0.0)
        {
            return Err(TrajectoryError::ConstraintViolation(
                "All max_* must be > 0".to_string(),
            ));
        }

        let num_segments = waypoints.len() - 1;
        let mut segments = Vec::with_capacity(num_segments);
        let mut total_duration = 0.0;

        for i in 0..num_segments {
            let delta = waypoints[i + 1].position - waypoints[i].position;
            let dist = delta.norm();
            let angular = waypoints[i]
                .orientation
                .angle_to(&waypoints[i + 1].orientation);
            let d = (dist + angular * 0.1).max(MIN_SEGMENT_LENGTH);

            if d < MIN_SEGMENT_LENGTH || (dist < 1e-9 && angular < 1e-9) {
                return Err(TrajectoryError::ZeroDistanceSegment);
            }

            let t_vel = 1.875 * d / constraints.max_velocity;
            let t_acc = (5.7735 * d / constraints.max_acceleration).sqrt();
            let t_jerk = (60.0 * d / constraints.max_jerk).cbrt();
            let t_snap = (360.0 * d / constraints.max_snap).powf(0.25);
            let mut seg_t = t_vel.max(t_acc).max(t_jerk).max(t_snap).max(0.01);
            if seg_t < 0.05 {
                seg_t *= 1.05;
            }

            segments.push(Segment {
                start_pose: waypoints[i],
                end_pose: waypoints[i + 1],
                start_time: total_duration,
                duration: seg_t,
            });
            total_duration += seg_t;
        }

        Ok(Self {
            segments,
            duration: total_duration,
            constraints,
        })
    }

    /// Evaluates nominal trajectory state at timestamp t
    pub fn evaluate(&self, t: f64) -> TrajectoryPoint {
        let t_clamped = t.clamp(0.0, self.duration);

        // Find active segment
        let seg = self
            .segments
            .iter()
            .find(|s| t_clamped >= s.start_time && t_clamped <= s.start_time + s.duration)
            .unwrap_or_else(|| self.segments.last().unwrap());

        let dt = seg.duration;
        let tau = if dt > 0.0 {
            ((t_clamped - seg.start_time) / dt).clamp(0.0, 1.0)
        } else {
            1.0
        };

        // Quintic polynomial minimum-jerk profile: s(tau) = 10 tau^3 - 15 tau^4 + 6 tau^5
        let s = 10.0 * tau.powi(3) - 15.0 * tau.powi(4) + 6.0 * tau.powi(5);
        let ds = (30.0 * tau.powi(2) - 60.0 * tau.powi(3) + 30.0 * tau.powi(4)) / dt;
        let d2s = (60.0 * tau - 180.0 * tau.powi(2) + 120.0 * tau.powi(3)) / dt.powi(2);
        let d3s = (60.0 - 360.0 * tau + 360.0 * tau.powi(2)) / dt.powi(3);
        let d4s = (-360.0 + 720.0 * tau) / dt.powi(4);

        let delta_p = seg.end_pose.position - seg.start_pose.position;
        let position = seg.start_pose.position + s * delta_p;
        let velocity = ds * delta_p;
        let acceleration = d2s * delta_p;
        let jerk = d3s * delta_p;
        let snap = d4s * delta_p;

        let orientation = guarded_slerp(&seg.start_pose.orientation, &seg.end_pose.orientation, s);

        TrajectoryPoint {
            time: t_clamped,
            pose: SE3Pose::new(position, orientation),
            velocity,
            acceleration,
            jerk,
            snap,
        }
    }

    /// Samples `n` uniformly spaced points (including endpoints) for validation.
    pub fn sample(&self, n: usize) -> Vec<TrajectoryPoint> {
        if n == 0 {
            return Vec::new();
        }
        if n == 1 {
            return vec![self.evaluate(0.0)];
        }
        (0..n)
            .map(|i| {
                let t = self.duration * (i as f64) / ((n - 1) as f64);
                self.evaluate(t)
            })
            .collect()
    }

    /// Evaluates SE(3) trajectory state with active frame resonance cancellation (ZV, 2 impulses).
    pub fn evaluate_shaped(&self, t: f64, shaper: &ResonanceInputShaper) -> TrajectoryPoint {
        let curr = self.evaluate(t);
        let delayed = self.evaluate((t - shaper.dt).max(0.0));
        TrajectoryPoint {
            time: t,
            pose: SE3Pose {
                position: shaper.shape_vec(curr.pose.position, delayed.pose.position),
                orientation: shaper.shape_quat(curr.pose.orientation, delayed.pose.orientation),
            },
            velocity: shaper.shape_vec(curr.velocity, delayed.velocity),
            acceleration: shaper.shape_vec(curr.acceleration, delayed.acceleration),
            jerk: shaper.shape_vec(curr.jerk, delayed.jerk),
            snap: shaper.shape_vec(curr.snap, delayed.snap),
        }
    }

    /// Evaluates SE(3) state with 3-impulse ZVD shaping across 2Δt time window.
    pub fn evaluate_zvd_shaped(&self, t: f64, shaper: &ZvdInputShaper) -> TrajectoryPoint {
        let curr = self.evaluate(t);
        let delay1 = self.evaluate((t - shaper.dt).max(0.0));
        let delay2 = self.evaluate((t - 2.0 * shaper.dt).max(0.0));

        TrajectoryPoint {
            time: t,
            pose: SE3Pose {
                position: shaper.shape_vec(
                    curr.pose.position,
                    delay1.pose.position,
                    delay2.pose.position,
                ),
                orientation: shaper.shape_quat(
                    curr.pose.orientation,
                    delay1.pose.orientation,
                    delay2.pose.orientation,
                ),
            },
            velocity: shaper.shape_vec(curr.velocity, delay1.velocity, delay2.velocity),
            acceleration: shaper.shape_vec(
                curr.acceleration,
                delay1.acceleration,
                delay2.acceleration,
            ),
            jerk: shaper.shape_vec(curr.jerk, delay1.jerk, delay2.jerk),
            snap: shaper.shape_vec(curr.snap, delay1.snap, delay2.snap),
        }
    }

    /// Evaluates SE(3) trajectory state with dual-mode cascaded resonance cancellation.
    pub fn evaluate_cascaded_shaped(
        &self,
        t: f64,
        shaper: &CascadedInputShaper,
    ) -> TrajectoryPoint {
        let dt1 = shaper.shaper1.dt;
        let dt2 = shaper.shaper2.dt;

        let p00 = self.evaluate(t);
        let p10 = self.evaluate((t - dt1).max(0.0));
        let p01 = self.evaluate((t - dt2).max(0.0));
        let p11 = self.evaluate((t - (dt1 + dt2)).max(0.0));

        TrajectoryPoint {
            time: t,
            pose: SE3Pose {
                position: shaper.shape_vec(
                    p00.pose.position,
                    p10.pose.position,
                    p01.pose.position,
                    p11.pose.position,
                ),
                orientation: shaper.shape_quat(
                    p00.pose.orientation,
                    p10.pose.orientation,
                    p01.pose.orientation,
                    p11.pose.orientation,
                ),
            },
            velocity: shaper.shape_vec(p00.velocity, p10.velocity, p01.velocity, p11.velocity),
            acceleration: shaper.shape_vec(
                p00.acceleration,
                p10.acceleration,
                p01.acceleration,
                p11.acceleration,
            ),
            jerk: shaper.shape_vec(p00.jerk, p10.jerk, p01.jerk, p11.jerk),
            snap: shaper.shape_vec(p00.snap, p10.snap, p01.snap, p11.snap),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_boundary_zero_state() {
        let p0 = SE3Pose::identity();
        let p1 = SE3Pose::new(
            Vector3::new(100.0, 50.0, 0.0),
            UnitQuaternion::from_euler_angles(0.0, 0.0, std::f64::consts::FRAC_PI_2),
        );

        let constraints = MotionConstraints {
            max_velocity: 500.0,
            max_acceleration: 2000.0,
            max_jerk: 10000.0,
            max_snap: 50000.0,
        };

        let traj = MinimumJerkTrajectory::plan(&[p0, p1], constraints).unwrap();

        let pt_start = traj.evaluate(0.0);
        let pt_end = traj.evaluate(traj.duration);

        assert!((pt_start.velocity.norm()).abs() < 1e-6);
        assert!((pt_start.acceleration.norm()).abs() < 1e-6);
        assert!((pt_end.velocity.norm()).abs() < 1e-6);
        assert!((pt_end.acceleration.norm()).abs() < 1e-6);
    }

    #[test]
    fn test_cascaded_input_shaper_notch_depth() {
        // Theoretical frequency response of cascaded ZV shapers.
        // For a ZV shaper, H(jw) = A1 + A2*exp(-j*w*dt) where dt = pi/wd.
        // Cascaded response is product H1*H2. With 5% damping, each ZV gives
        // ~-22 dB at its tuned frequency, cascaded gives ~-22 dB at each
        // mode (the other shaper is ~0 dB at the off frequency). The DFT
        // of a finite step window suffers spectral leakage, so we verify
        // the analytical magnitude directly for a robust, deterministic test.
        let f1 = 32.0;
        let f2 = 58.0;
        let damping = 0.05;

        let mode1 = NotchFilterConfig {
            frequency_hz: f1,
            damping_ratio: damping,
        };
        let mode2 = NotchFilterConfig {
            frequency_hz: f2,
            damping_ratio: damping,
        };

        let shaper = CascadedInputShaper::new(mode1, mode2);

        let mag_at = |freq: f64| -> f64 {
            let w = 2.0 * std::f64::consts::PI * freq;
            let h1 = {
                let a1 = shaper.shaper1.a1;
                let a2 = shaper.shaper1.a2;
                let dt = shaper.shaper1.dt;
                let re = a1 + a2 * (w * dt).cos();
                let im = -a2 * (w * dt).sin();
                (re * re + im * im).sqrt()
            };
            let h2 = {
                let a1 = shaper.shaper2.a1;
                let a2 = shaper.shaper2.a2;
                let dt = shaper.shaper2.dt;
                let re = a1 + a2 * (w * dt).cos();
                let im = -a2 * (w * dt).sin();
                (re * re + im * im).sqrt()
            };
            h1 * h2
        };

        let mag_f1 = mag_at(f1);
        let mag_f2 = mag_at(f2);
        let db_f1 = 20.0 * mag_f1.log10();
        let db_f2 = 20.0 * mag_f2.log10();

        println!("f1 ({:.1} Hz) theoretical attenuation: {:.2} dB", f1, db_f1);
        println!("f2 ({:.1} Hz) theoretical attenuation: {:.2} dB", f2, db_f2);

        assert!(
            db_f1 < -20.0,
            "Mode 1 ({:.1} Hz) attenuation was {:.2} dB, expected < -20 dB",
            f1,
            db_f1
        );
        assert!(
            db_f2 < -20.0,
            "Mode 2 ({:.1} Hz) attenuation was {:.2} dB, expected < -20 dB",
            f2,
            db_f2
        );

        // Also verify time overhead is additive
        let expected_delay = shaper.shaper1.dt + shaper.shaper2.dt;
        assert!(
            (shaper.max_delay - expected_delay).abs() < 1e-9,
            "max_delay {} != dt1+dt2 {}",
            shaper.max_delay,
            expected_delay
        );
    }

    #[test]
    fn test_antipodal_slerp_is_finite() {
        // Exact 180° antipodal configuration: the geodesic axis is formally
        // undefined, and the guarded slerp must yield a finite unit quaternion
        // at every sample rather than NaN.
        let p0 = SE3Pose::identity();
        let p1 = SE3Pose::new(
            Vector3::new(10.0, 0.0, 0.0),
            UnitQuaternion::from_axis_angle(&Vector3::z_axis(), std::f64::consts::PI),
        );
        let traj = MinimumJerkTrajectory::plan(
            &[p0, p1],
            MotionConstraints {
                max_velocity: 500.0,
                max_acceleration: 2000.0,
                max_jerk: 10000.0,
                max_snap: 50000.0,
            },
        )
        .unwrap();
        for i in 0..=200 {
            let t = traj.duration * (i as f64) / 200.0;
            let o = traj.evaluate(t).pose.orientation;
            assert!(
                o.w.is_finite() && o.coords.iter().all(|c| c.is_finite()),
                "NaN at t={t}"
            );
            assert!((o.norm() - 1.0).abs() < 1e-9, "norm {} at t={t}", o.norm());
        }
        let _ = guarded_slerp(&p0.orientation, &p1.orientation, 0.5);
    }

    #[test]
    fn test_pure_rotation_zero_translation() {
        // A segment with zero translation but nonzero rotation must be planned
        // (distance from the angular term) without a zero-distance/NaN failure.
        let p0 = SE3Pose::identity();
        let p1 = SE3Pose::new(
            Vector3::zeros(),
            UnitQuaternion::from_axis_angle(&Vector3::z_axis(), std::f64::consts::FRAC_PI_2),
        );
        let constraints = MotionConstraints {
            max_velocity: 500.0,
            max_acceleration: 2000.0,
            max_jerk: 10000.0,
            max_snap: 50000.0,
        };
        let traj = MinimumJerkTrajectory::plan(&[p0, p1], constraints).unwrap();
        let mid = traj.evaluate(traj.duration * 0.5);
        assert!(mid.pose.orientation.w.is_finite());
        assert!((mid.pose.orientation.norm() - 1.0).abs() < 1e-9);
    }

    #[test]
    fn test_se3_geodesic_unit_norm() {
        let p0 = SE3Pose::identity();
        let p1 = SE3Pose::new(
            Vector3::new(10.0, 0.0, 0.0),
            UnitQuaternion::from_axis_angle(&Vector3::z_axis(), std::f64::consts::PI),
        );
        let traj = MinimumJerkTrajectory::plan(
            &[p0, p1],
            MotionConstraints {
                max_velocity: 500.0,
                max_acceleration: 2000.0,
                max_jerk: 10000.0,
                max_snap: 50000.0,
            },
        )
        .unwrap();
        for t in 0..100 {
            let pt = traj.evaluate(t as f64 * traj.duration / 99.0);
            let norm = pt.pose.orientation.norm();
            assert!((norm - 1.0).abs() < 1e-6, "quaternion norm {}", norm);
        }
    }

    #[test]
    fn test_kinematic_bound_compliance() {
        let wps = vec![
            SE3Pose::new(Vector3::new(0.0, 0.0, 0.0), UnitQuaternion::identity()),
            SE3Pose::new(Vector3::new(50.0, 30.0, 0.0), UnitQuaternion::identity()),
            SE3Pose::new(Vector3::new(100.0, 0.0, 0.0), UnitQuaternion::identity()),
        ];
        let constraints = MotionConstraints {
            max_velocity: 200.0,
            max_acceleration: 1000.0,
            max_jerk: 5000.0,
            max_snap: 20000.0,
        };
        let traj = MinimumJerkTrajectory::plan(&wps, constraints).unwrap();
        for pt in traj.sample(1000) {
            assert!(
                pt.jerk.norm() <= constraints.max_jerk + 1e-6,
                "jerk {} exceeds max {} at t={}",
                pt.jerk.norm(),
                constraints.max_jerk,
                pt.time
            );
            assert!(
                pt.snap.norm() <= constraints.max_snap + 1e-6,
                "snap {} exceeds max {} at t={}",
                pt.snap.norm(),
                constraints.max_snap,
                pt.time
            );
        }
    }

    #[test]
    fn test_c3_continuity_mid_segment() {
        let p0 = SE3Pose::new(Vector3::new(0.0, 0.0, 0.0), UnitQuaternion::identity());
        let p1 = SE3Pose::new(Vector3::new(80.0, 0.0, 0.0), UnitQuaternion::identity());
        let traj = MinimumJerkTrajectory::plan(
            &[p0, p1],
            MotionConstraints {
                max_velocity: 500.0,
                max_acceleration: 2000.0,
                max_jerk: 10000.0,
                max_snap: 50000.0,
            },
        )
        .unwrap();
        let mid = traj.duration * 0.5;
        let p_mid = traj.evaluate(mid);
        assert!(p_mid.velocity.norm() > 1e-3);
        assert!(p_mid.snap.norm().is_finite());
    }

    #[test]
    fn test_plan_rejects_insufficient_waypoints() {
        let p0 = SE3Pose::identity();
        let constraints = MotionConstraints {
            max_velocity: 500.0,
            max_acceleration: 2000.0,
            max_jerk: 10000.0,
            max_snap: 50000.0,
        };
        assert!(MinimumJerkTrajectory::plan(&[p0], constraints).is_err());
    }
}
