//! Titan Simulation Core
//!
//! L1 Digital Twin Execution Simulator. Predicts machine behavior before jobs run.
//! This includes kinematic simulation of blade/head travel, material properties,
//! and computation of a "Confidence Score" for job success.

use serde::{Deserialize, Serialize};

/// Material physical properties impacting simulation
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MaterialProperties {
    /// Friction coefficient (0.0 to 1.0)
    pub friction: f64,
    /// Elasticity / Stretch factor (mm per N of force)
    pub stretch_factor: f64,
    /// Thickness in mm
    pub thickness: f64,
}

impl Default for MaterialProperties {
    fn default() -> Self {
        Self {
            friction: 0.5,
            stretch_factor: 0.01,
            thickness: 0.1, // e.g. standard vinyl
        }
    }
}

/// The state of the simulated machine head/blade
#[derive(Debug, Clone, Default)]
pub struct MachineState {
    pub x: f64,
    pub y: f64,
    pub velocity: f64,
    pub acceleration: f64,
    pub active_tool: u8,
}

/// A report generated after simulating a job
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SimulationReport {
    pub estimated_time_seconds: f64,
    pub total_travel_distance_mm: f64,
    pub ink_consumption_ml: Option<f64>,
    pub maximum_slip_error_mm: f64,
    pub confidence_score: f64, // 0.0 to 1.0
}

/// The core Digital Twin simulator
pub struct DigitalTwin {
    material: MaterialProperties,
    state: MachineState,
    max_velocity: f64,
    max_acceleration: f64,
}

impl DigitalTwin {
    pub fn new(material: MaterialProperties, max_velocity: f64, max_acceleration: f64) -> Self {
        Self {
            material,
            state: MachineState::default(),
            max_velocity,
            max_acceleration,
        }
    }

    /// Simulates a simple point-to-point movement and returns the (time_taken, distance, slip_error)
    pub fn simulate_move(&mut self, target_x: f64, target_y: f64) -> (f64, f64, f64) {
        let dx = target_x - self.state.x;
        let dy = target_y - self.state.y;
        let distance = (dx * dx + dy * dy).sqrt();

        // Very basic kinematic time estimation (assuming constant max velocity for now)
        // In reality, this would use a trapezoidal motion profile (acceleration -> cruise -> deceleration)
        let time_taken = distance / self.max_velocity;

        // Estimate slip based on material friction and acceleration
        // High acceleration on low friction material = high slip
        let slip_error =
            (self.max_acceleration * self.material.stretch_factor) / (self.material.friction + 0.1);

        self.state.x = target_x;
        self.state.y = target_y;

        (time_taken, distance, slip_error)
    }

    /// Runs a full simulation over a series of waypoints
    pub fn simulate_job(&mut self, waypoints: &[(f64, f64)]) -> SimulationReport {
        let mut total_time = 0.0;
        let mut total_distance = 0.0;
        let mut max_slip = 0.0;

        for &(x, y) in waypoints {
            let (time, dist, slip) = self.simulate_move(x, y);
            total_time += time;
            total_distance += dist;
            if slip > max_slip {
                max_slip = slip;
            }
        }

        // Compute confidence score (1.0 is perfect, lowers if max_slip is too high)
        let mut confidence = 1.0 - (max_slip * 0.1);
        if confidence < 0.0 {
            confidence = 0.0;
        }

        SimulationReport {
            estimated_time_seconds: total_time,
            total_travel_distance_mm: total_distance,
            ink_consumption_ml: None, // Not computed for cut jobs
            maximum_slip_error_mm: max_slip,
            confidence_score: confidence,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_simulation_basic_move() {
        let material = MaterialProperties::default();
        let mut twin = DigitalTwin::new(material, 500.0, 1000.0);
        let (time, dist, slip) = twin.simulate_move(100.0, 0.0);

        assert_eq!(dist, 100.0);
        assert!(time > 0.0);
        assert!(slip > 0.0);
        assert_eq!(twin.state.x, 100.0);
    }

    #[test]
    fn test_simulate_job() {
        let material = MaterialProperties {
            friction: 0.8,
            stretch_factor: 0.001,
            thickness: 0.1,
        };
        let mut twin = DigitalTwin::new(material, 1000.0, 2000.0);

        let waypoints = vec![
            (0.0, 0.0),
            (100.0, 0.0),
            (100.0, 100.0),
            (0.0, 100.0),
            (0.0, 0.0),
        ];
        let report = twin.simulate_job(&waypoints);

        assert_eq!(report.total_travel_distance_mm, 400.0);
        assert!(report.confidence_score > 0.7);
    }
}
