use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VisionFeedbackSignal {
    pub current_velocity_mm_s: f64,
    pub suggested_velocity_mm_s: f64,
    pub detected_slip_mm: f64,
    pub material_buckling_detected: bool,
    pub frame_timestamp: u64,
}

pub trait ClosedLoopController {
    /// Ingests a new frame from the camera and returns an adjustment signal if necessary
    fn process_frame(
        &mut self,
        frame_data: &[u8],
        current_velocity: f64,
    ) -> Option<VisionFeedbackSignal>;
}

/// A basic implementation of the ClosedLoopController for Next-Gen Titan
pub struct TitanFeedbackController {
    max_slip_threshold: f64,
}

impl TitanFeedbackController {
    pub fn new(max_slip_threshold: f64) -> Self {
        Self { max_slip_threshold }
    }
}

impl ClosedLoopController for TitanFeedbackController {
    fn process_frame(
        &mut self,
        _frame_data: &[u8],
        current_velocity: f64,
    ) -> Option<VisionFeedbackSignal> {
        // Scaffolding: Mock logic for detecting slip
        // In reality, this would run Optical Flow or template matching on the frame_data

        // Let's pretend we detected 0.5mm slip
        let simulated_slip = 0.5;

        if simulated_slip > self.max_slip_threshold {
            // Suggest slowing down by 20%
            let suggested_velocity = current_velocity * 0.8;
            Some(VisionFeedbackSignal {
                current_velocity_mm_s: current_velocity,
                suggested_velocity_mm_s: suggested_velocity,
                detected_slip_mm: simulated_slip,
                material_buckling_detected: false,
                frame_timestamp: 0,
            })
        } else {
            None
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_closed_loop_feedback_signal() {
        let mut controller = TitanFeedbackController::new(0.2); // max slip 0.2mm
        // The mock currently forces 0.5mm slip detection. 0.5 > 0.2, so it should trigger.
        let signal = controller.process_frame(&[], 100.0);

        assert!(signal.is_some());
        let sig = signal.unwrap();
        assert_eq!(sig.current_velocity_mm_s, 100.0);
        assert_eq!(sig.suggested_velocity_mm_s, 80.0); // 100.0 * 0.8
        assert_eq!(sig.detected_slip_mm, 0.5);
    }

    #[test]
    fn test_closed_loop_throttle_response_time() {
        use std::time::Instant;

        let mut controller = TitanFeedbackController::new(0.2);
        let frames_per_second = 60;
        let test_duration_seconds = 10;
        let total_frames = frames_per_second * test_duration_seconds;
        let dummy_frame = vec![0u8; 1024];

        let start_time = Instant::now();
        let mut signals_generated = 0;

        for _ in 0..total_frames {
            let signal = controller.process_frame(&dummy_frame, 150.0);
            if signal.is_some() {
                signals_generated += 1;
            }
        }

        let duration = start_time.elapsed();
        println!("Processed {} frames in {:?}", total_frames, duration);

        // Ensure we hit the 60FPS target timeframe
        assert!(duration.as_secs_f64() < test_duration_seconds as f64);
        assert_eq!(signals_generated, total_frames);
    }
}
