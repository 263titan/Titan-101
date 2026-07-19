//! Hardware Abstraction Layer (HAL) for Universal Registration Mark Detection.
//! Provides unified interfaces for Optical Laser, Carriage Camera, and MobileSync streams.

use serde::{Deserialize, Serialize};
use std::collections::VecDeque;
use std::sync::{Condvar, Mutex};
use std::time::Duration;

/// Unified classification of registration mark acquisition hardware.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum SensorType {
    /// Optical red laser edge probe reading reflective intensity values.
    LaserProbe,
    /// Integrated high-speed machine carriage camera (USB/MIPI loop).
    CarriageCamera,
    /// Low-latency smartphone stream via WebRTC/WebSocket connection.
    MobileSync,
}

/// Lens distortion coefficients for radial un-distortion models (Brown-Conrady).
/// Crucial for normalizing wide-angle smartphone optics down to metrology-grade inputs.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct LensDistortion {
    /// Center of distortion along the X axis (typically optical center).
    pub cx: f32,
    /// Center of distortion along the Y axis (typically optical center).
    pub cy: f32,
    /// First radial distortion coefficient (k1).
    pub k1: f32,
    /// Second radial distortion coefficient (k2).
    pub k2: f32,
}

impl Default for LensDistortion {
    fn default() -> Self {
        Self {
            cx: 0.0,
            cy: 0.0,
            k1: 0.0,
            k2: 0.0,
        }
    }
}

impl LensDistortion {
    /// Applies radial un-distortion to a normalized image coordinate.
    /// Maps a distorted camera pixel $(x_d, y_d)$ back to a rectilinear point $(x_u, y_u)$ using:
    /// $$x_u = x_d(1 + k_1 r^2 + k_2 r^4)$$
    /// $$y_u = y_d(1 + k_1 r^2 + k_2 r^4)$$
    #[inline]
    pub fn undistort_point(&self, x: f32, y: f32) -> (f32, f32) {
        // Translate relative to optical center
        let dx = x - self.cx;
        let dy = y - self.cy;

        let r2 = dx * dx + dy * dy;
        let r4 = r2 * r2;

        let radial_scale = 1.0 + self.k1 * r2 + self.k2 * r4;

        (self.cx + dx * radial_scale, self.cy + dy * radial_scale)
    }
}

/// Structured raw data from an optical laser probe edge sensor.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct LaserReading {
    /// Absolute physical X coordinate from mechanical stepper encoders.
    pub physical_x: f64,
    /// Absolute physical Y coordinate from mechanical stepper encoders.
    pub physical_y: f64,
    /// Normalized light reflection intensity level (0.0 = pure black ink, 1.0 = white media substrate).
    pub intensity: f32,
}

/// Reference-backed spatial image window passed straight to the binarization engine.
#[derive(Debug, Clone, Copy)]
pub struct FramePayload<'a> {
    /// Width of the video frame in pixels.
    pub width: u32,
    /// Height of the video frame in pixels.
    pub height: u32,
    /// Raw uncompressed pixel byte data (Grayscale Luma L8 format).
    pub pixels: &'a [u8],
    /// Lens calibration matrix parameters associated with this frame's capture source.
    pub optics: LensDistortion,
}

/// Unified sensor reading container emitted by the acquisition hardware abstraction layer.
#[derive(Debug, Clone)]
pub enum SensorTelemetry<'a> {
    /// Single-point laser reflection intensity matrix update.
    Laser(LaserReading),
    /// Frame-buffer matrix update originating from native or remote camera pipelines.
    VisualFrame(FramePayload<'a>),
}

/// Principal abstraction trait for incoming registration mark telemetry channels.
pub trait RegistrationSensor {
    /// Returns the unique identity classification of the underlying sensor pipeline.
    fn sensor_type(&self) -> SensorType;

    /// Queries the fixed physical mechanical distance offset (in mm) from the sensor origin to the cutting blade/tool center.
    fn tool_offset(&self) -> (f64, f64);

    /// Establishes whether the hardware stream is alive and outputting calibrated packets.
    fn is_calibrated(&self) -> bool;
}

// Concrete Implementations of Sensor Channels

/// Controller for analog optical laser reflection tracking loops.
pub struct OpticalLaserProbe {
    pub offset_x: f64,
    pub offset_y: f64,
    pub threshold_trigger: f32,
}

impl RegistrationSensor for OpticalLaserProbe {
    fn sensor_type(&self) -> SensorType {
        SensorType::LaserProbe
    }

    fn tool_offset(&self) -> (f64, f64) {
        (self.offset_x, self.offset_y)
    }

    fn is_calibrated(&self) -> bool {
        // Laser probes rely on scalar voltage thresholds rather than optical element matrices
        self.threshold_trigger > 0.0 && self.threshold_trigger < 1.0
    }
}

impl OpticalLaserProbe {
    /// Processes a raw voltage sample to isolate a clear black/white contrast edge.
    pub fn evaluate_edge(&self, x: f64, y: f64, voltage_signal: f32) -> Option<LaserReading> {
        if voltage_signal <= self.threshold_trigger {
            Some(LaserReading {
                physical_x: x,
                physical_y: y,
                intensity: voltage_signal,
            })
        } else {
            None
        }
    }
}

/// Controller for native high-speed carriage cameras.
pub struct CarriageCameraHardware {
    pub offset_x: f64,
    pub offset_y: f64,
    pub fixed_platen_gap_mm: f32,
    pub optics: LensDistortion,
}

impl RegistrationSensor for CarriageCameraHardware {
    fn sensor_type(&self) -> SensorType {
        SensorType::CarriageCamera
    }

    fn tool_offset(&self) -> (f64, f64) {
        (self.offset_x, self.offset_y)
    }

    fn is_calibrated(&self) -> bool {
        self.fixed_platen_gap_mm > 0.0
    }
}

/// Network-backed streaming interface managing remote Titan MobileSync inputs.
pub struct MobileSyncStreamSocket {
    pub offset_x: f64,
    pub offset_y: f64,
    pub network_connected: bool,
    pub dynamic_optics: LensDistortion,
}

impl RegistrationSensor for MobileSyncStreamSocket {
    fn sensor_type(&self) -> SensorType {
        SensorType::MobileSync
    }

    fn tool_offset(&self) -> (f64, f64) {
        (self.offset_x, self.offset_y)
    }

    fn is_calibrated(&self) -> bool {
        self.network_connected
    }
}

impl MobileSyncStreamSocket {
    /// Ingests an incoming WebRTC video payload frame and attaches runtime un-distortion metadata.
    pub fn wrap_incoming_buffer<'a>(
        &self,
        width: u32,
        height: u32,
        buffer: &'a [u8],
    ) -> SensorTelemetry<'a> {
        SensorTelemetry::VisualFrame(FramePayload {
            width,
            height,
            pixels: buffer,
            optics: self.dynamic_optics,
        })
    }
}

/// Owned version of spatial image window to pass across thread boundaries.
#[derive(Debug, Clone, PartialEq)]
pub struct OwnedFramePayload {
    /// Width of the video frame in pixels.
    pub width: u32,
    /// Height of the video frame in pixels.
    pub height: u32,
    /// Raw uncompressed pixel byte data (Grayscale Luma L8 format).
    pub pixels: Vec<u8>,
    /// Lens calibration matrix parameters associated with this frame's capture source.
    pub optics: LensDistortion,
}

/// Owned version of unified sensor reading container to pass across thread boundaries.
#[derive(Debug, Clone)]
pub enum OwnedSensorTelemetry {
    /// Single-point laser reflection intensity matrix update.
    Laser(LaserReading),
    /// Frame-buffer matrix update originating from native or remote camera pipelines.
    VisualFrame(OwnedFramePayload),
}

impl<'a> From<SensorTelemetry<'a>> for OwnedSensorTelemetry {
    fn from(telemetry: SensorTelemetry<'a>) -> Self {
        match telemetry {
            SensorTelemetry::Laser(r) => OwnedSensorTelemetry::Laser(r),
            SensorTelemetry::VisualFrame(f) => {
                OwnedSensorTelemetry::VisualFrame(OwnedFramePayload {
                    width: f.width,
                    height: f.height,
                    pixels: f.pixels.to_vec(),
                    optics: f.optics,
                })
            }
        }
    }
}

pub struct BoundedTelemetryQueue {
    queue: Mutex<VecDeque<OwnedSensorTelemetry>>,
    capacity: usize,
    not_full: Condvar,
    not_empty: Condvar,
}

impl BoundedTelemetryQueue {
    pub fn new(capacity: usize) -> Self {
        Self {
            queue: Mutex::new(VecDeque::with_capacity(capacity)),
            capacity,
            not_full: Condvar::new(),
            not_empty: Condvar::new(),
        }
    }

    /// Push an item, blocking if full until capacity becomes available.
    pub fn push(&self, item: OwnedSensorTelemetry) {
        let mut queue = self.queue.lock().unwrap();
        while queue.len() >= self.capacity {
            queue = self.not_full.wait(queue).unwrap();
        }
        queue.push_back(item);
        self.not_empty.notify_one();
    }

    /// Push an item, blocking with a timeout if full.
    /// Returns `true` if pushed, `false` if timed out.
    pub fn push_timeout(&self, item: OwnedSensorTelemetry, timeout: Duration) -> bool {
        let mut queue = self.queue.lock().unwrap();
        let mut remaining = timeout;
        while queue.len() >= self.capacity {
            let start = std::time::Instant::now();
            let result = self.not_full.wait_timeout(queue, remaining).unwrap();
            queue = result.0;
            let elapsed = start.elapsed();
            if result.1.timed_out() {
                return false;
            }
            remaining = remaining.checked_sub(elapsed).unwrap_or(Duration::ZERO);
        }
        queue.push_back(item);
        self.not_empty.notify_one();
        true
    }

    /// Push an item without blocking. Returns Err(item) if full.
    pub fn try_push(&self, item: OwnedSensorTelemetry) -> Result<(), OwnedSensorTelemetry> {
        let mut queue = self.queue.lock().unwrap();
        if queue.len() >= self.capacity {
            Err(item)
        } else {
            queue.push_back(item);
            self.not_empty.notify_one();
            Ok(())
        }
    }

    /// Pop an item, blocking if empty.
    pub fn pop(&self) -> OwnedSensorTelemetry {
        let mut queue = self.queue.lock().unwrap();
        while queue.is_empty() {
            queue = self.not_empty.wait(queue).unwrap();
        }
        let item = queue.pop_front().unwrap();
        self.not_full.notify_one();
        item
    }

    /// Pop an item, blocking with a timeout.
    pub fn pop_timeout(&self, timeout: Duration) -> Option<OwnedSensorTelemetry> {
        let mut queue = self.queue.lock().unwrap();
        let mut remaining = timeout;
        while queue.is_empty() {
            let start = std::time::Instant::now();
            let result = self.not_empty.wait_timeout(queue, remaining).unwrap();
            queue = result.0;
            let elapsed = start.elapsed();
            if result.1.timed_out() {
                return None;
            }
            remaining = remaining.checked_sub(elapsed).unwrap_or(Duration::ZERO);
        }
        let item = queue.pop_front();
        if item.is_some() {
            self.not_full.notify_one();
        }
        item
    }

    /// Pop an item without blocking. Returns None if empty.
    pub fn try_pop(&self) -> Option<OwnedSensorTelemetry> {
        let mut queue = self.queue.lock().unwrap();
        let item = queue.pop_front();
        if item.is_some() {
            self.not_full.notify_one();
        }
        item
    }

    /// Returns the number of items in the queue.
    pub fn len(&self) -> usize {
        self.queue.lock().unwrap().len()
    }

    /// Returns true if empty.
    pub fn is_empty(&self) -> bool {
        self.queue.lock().unwrap().is_empty()
    }
}

pub struct CoordinateRingBuffer {
    queue: Mutex<VecDeque<(f64, f64)>>,
    capacity: usize,
    not_full: Condvar,
    not_empty: Condvar,
}

impl CoordinateRingBuffer {
    pub fn new(capacity: usize) -> Self {
        Self {
            queue: Mutex::new(VecDeque::with_capacity(capacity)),
            capacity,
            not_full: Condvar::new(),
            not_empty: Condvar::new(),
        }
    }

    pub fn push(&self, item: (f64, f64)) {
        let mut queue = self.queue.lock().unwrap();
        while queue.len() >= self.capacity {
            queue = self.not_full.wait(queue).unwrap();
        }
        queue.push_back(item);
        self.not_empty.notify_one();
    }

    pub fn push_timeout(&self, item: (f64, f64), timeout: Duration) -> bool {
        let mut queue = self.queue.lock().unwrap();
        let mut remaining = timeout;
        while queue.len() >= self.capacity {
            let start = std::time::Instant::now();
            let result = self.not_full.wait_timeout(queue, remaining).unwrap();
            queue = result.0;
            let elapsed = start.elapsed();
            if result.1.timed_out() {
                return false;
            }
            remaining = remaining.checked_sub(elapsed).unwrap_or(Duration::ZERO);
        }
        queue.push_back(item);
        self.not_empty.notify_one();
        true
    }

    pub fn try_push(&self, item: (f64, f64)) -> Result<(), (f64, f64)> {
        let mut queue = self.queue.lock().unwrap();
        if queue.len() >= self.capacity {
            Err(item)
        } else {
            queue.push_back(item);
            self.not_empty.notify_one();
            Ok(())
        }
    }

    pub fn pop(&self) -> (f64, f64) {
        let mut queue = self.queue.lock().unwrap();
        while queue.is_empty() {
            queue = self.not_empty.wait(queue).unwrap();
        }
        let item = queue.pop_front().unwrap();
        self.not_full.notify_one();
        item
    }

    pub fn pop_timeout(&self, timeout: Duration) -> Option<(f64, f64)> {
        let mut queue = self.queue.lock().unwrap();
        let mut remaining = timeout;
        while queue.is_empty() {
            let start = std::time::Instant::now();
            let result = self.not_empty.wait_timeout(queue, remaining).unwrap();
            queue = result.0;
            let elapsed = start.elapsed();
            if result.1.timed_out() {
                return None;
            }
            remaining = remaining.checked_sub(elapsed).unwrap_or(Duration::ZERO);
        }
        let item = queue.pop_front();
        if item.is_some() {
            self.not_full.notify_one();
        }
        item
    }

    pub fn try_pop(&self) -> Option<(f64, f64)> {
        let mut queue = self.queue.lock().unwrap();
        let item = queue.pop_front();
        if item.is_some() {
            self.not_full.notify_one();
        }
        item
    }

    pub fn len(&self) -> usize {
        self.queue.lock().unwrap().len()
    }

    pub fn is_empty(&self) -> bool {
        self.queue.lock().unwrap().is_empty()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lens_undistort_identity() {
        let lens = LensDistortion::default(); // k1=0, k2=0
        let (ux, uy) = lens.undistort_point(100.0, 200.0);
        assert!((ux - 100.0).abs() < 1e-6);
        assert!((uy - 200.0).abs() < 1e-6);
    }

    #[test]
    fn lens_undistort_barrel() {
        // Negative k1 = barrel distortion model
        // Formula: x_u = x_d * (1 + k1*r^2 + k2*r^4)
        // With k1=-0.3, scale factor < 1, so corrected point moves inward toward center
        let lens = LensDistortion {
            cx: 320.0,
            cy: 240.0,
            k1: -0.3,
            k2: 0.0,
        };
        // Point at corner of frame
        let (ux, uy) = lens.undistort_point(500.0, 400.0);
        // Corrected point is pulled inward toward center (scale < 1)
        assert!(ux < 500.0);
        assert!(uy < 400.0);
    }

    #[test]
    fn lens_undistort_pincushion() {
        // Positive k1 = pincushion distortion model
        // Scale factor > 1, so corrected point moves outward from center
        let lens = LensDistortion {
            cx: 320.0,
            cy: 240.0,
            k1: 0.2,
            k2: 0.0,
        };
        let (ux, uy) = lens.undistort_point(500.0, 400.0);
        // Corrected point is pushed outward (scale > 1)
        assert!(ux > 500.0);
        assert!(uy > 400.0);
    }

    #[test]
    fn optical_laser_edge_detection() {
        let probe = OpticalLaserProbe {
            offset_x: 12.5,
            offset_y: 3.0,
            threshold_trigger: 0.4,
        };
        assert!(probe.is_calibrated());
        assert_eq!(probe.tool_offset(), (12.5, 3.0));

        // Signal below threshold = edge detected
        let reading = probe.evaluate_edge(100.0, 200.0, 0.2);
        assert!(reading.is_some());
        let r = reading.unwrap();
        assert_eq!(r.physical_x, 100.0);
        assert_eq!(r.intensity, 0.2);

        // Signal above threshold = no edge
        assert!(probe.evaluate_edge(100.0, 200.0, 0.8).is_none());
    }

    #[test]
    fn optical_laser_not_calibrated_at_boundaries() {
        let bad1 = OpticalLaserProbe {
            offset_x: 0.0,
            offset_y: 0.0,
            threshold_trigger: 0.0,
        };
        assert!(!bad1.is_calibrated());
        let bad2 = OpticalLaserProbe {
            offset_x: 0.0,
            offset_y: 0.0,
            threshold_trigger: 1.0,
        };
        assert!(!bad2.is_calibrated());
    }

    #[test]
    fn carriage_camera_calibration() {
        let cam = CarriageCameraHardware {
            offset_x: 0.0,
            offset_y: 0.0,
            fixed_platen_gap_mm: 1.5,
            optics: LensDistortion::default(),
        };
        assert!(cam.is_calibrated());
        assert_eq!(cam.sensor_type(), SensorType::CarriageCamera);

        let zero_gap = CarriageCameraHardware {
            offset_x: 0.0,
            offset_y: 0.0,
            fixed_platen_gap_mm: 0.0,
            optics: LensDistortion::default(),
        };
        assert!(!zero_gap.is_calibrated());
    }

    #[test]
    fn mobile_sync_connection_state() {
        let connected = MobileSyncStreamSocket {
            offset_x: 5.0,
            offset_y: -2.0,
            network_connected: true,
            dynamic_optics: LensDistortion {
                cx: 160.0,
                cy: 120.0,
                k1: -0.25,
                k2: 0.05,
            },
        };
        assert!(connected.is_calibrated());
        assert_eq!(connected.tool_offset(), (5.0, -2.0));

        let disconnected = MobileSyncStreamSocket {
            offset_x: 5.0,
            offset_y: -2.0,
            network_connected: false,
            dynamic_optics: LensDistortion::default(),
        };
        assert!(!disconnected.is_calibrated());
    }

    #[test]
    fn mobile_sync_wraps_frame_with_optics() {
        let socket = MobileSyncStreamSocket {
            offset_x: 0.0,
            offset_y: 0.0,
            network_connected: true,
            dynamic_optics: LensDistortion {
                cx: 320.0,
                cy: 240.0,
                k1: -0.3,
                k2: 0.1,
            },
        };
        let buffer = vec![128u8; 640 * 480];
        let telemetry = socket.wrap_incoming_buffer(640, 480, &buffer);

        match telemetry {
            SensorTelemetry::VisualFrame(frame) => {
                assert_eq!(frame.width, 640);
                assert_eq!(frame.height, 480);
                assert_eq!(frame.pixels.len(), 640 * 480);
                assert_eq!(frame.optics.k1, -0.3);
                assert_eq!(frame.optics.k2, 0.1);
            }
            _ => panic!("Expected VisualFrame"),
        }
    }

    #[test]
    fn sensor_telemetry_clone() {
        let reading = LaserReading {
            physical_x: 50.0,
            physical_y: 75.0,
            intensity: 0.35,
        };
        let telem = SensorTelemetry::Laser(reading);
        let cloned = telem.clone();
        match cloned {
            SensorTelemetry::Laser(r) => assert_eq!(r.intensity, 0.35),
            _ => panic!("Expected Laser"),
        }
    }

    #[test]
    fn all_sensor_types_distinct() {
        assert_ne!(SensorType::LaserProbe, SensorType::CarriageCamera);
        assert_ne!(SensorType::CarriageCamera, SensorType::MobileSync);
        assert_ne!(SensorType::LaserProbe, SensorType::MobileSync);
    }

    #[test]
    fn bounded_telemetry_queue_push_pop() {
        let queue = BoundedTelemetryQueue::new(2);
        assert_eq!(queue.len(), 0);
        assert!(queue.is_empty());

        let reading = LaserReading {
            physical_x: 10.0,
            physical_y: 20.0,
            intensity: 0.1,
        };
        let t1 = OwnedSensorTelemetry::Laser(reading);
        let t2 = OwnedSensorTelemetry::Laser(reading);

        assert!(queue.try_push(t1).is_ok());
        assert!(queue.try_push(t2).is_ok());
        assert_eq!(queue.len(), 2);
        assert!(!queue.is_empty());

        // queue is full, try_push should fail
        let t3 = OwnedSensorTelemetry::Laser(reading);
        assert!(queue.try_push(t3).is_err());

        // Pop items
        match queue.try_pop().unwrap() {
            OwnedSensorTelemetry::Laser(r) => assert_eq!(r.physical_x, 10.0),
            _ => panic!("Expected Laser reading"),
        }
        assert_eq!(queue.len(), 1);

        // Can push again now
        let t4 = OwnedSensorTelemetry::Laser(reading);
        assert!(queue.try_push(t4).is_ok());
    }

    #[test]
    fn coordinate_ring_buffer_push_pop() {
        let buf = CoordinateRingBuffer::new(2);
        assert!(buf.is_empty());

        assert!(buf.try_push((1.0, 2.0)).is_ok());
        assert!(buf.try_push((3.0, 4.0)).is_ok());
        assert!(buf.try_push((5.0, 6.0)).is_err()); // Full

        assert_eq!(buf.pop(), (1.0, 2.0));
        assert_eq!(
            buf.pop_timeout(Duration::from_millis(10)).unwrap(),
            (3.0, 4.0)
        );
        assert!(buf.try_pop().is_none()); // Empty
    }
}
