//! Parametric Generative Nesting Module
//!
//! Upgrades the True-Shape Nesting Engine with constraint-driven, deadline-aware
//! scheduling. Given a production goal (e.g., "500 decals on 54-inch roll by 15:00"),
//! the parametric solver selects the optimal machine queue, rotation angles, and
//! packing strategy to hit the target with maximum media utilization.

use crate::nest::{NestShape, TrueShapeNestResult, nest_true_shape};
use serde::{Deserialize, Serialize};

/// A production constraint that drives parametric nesting
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProductionConstraint {
    /// Total number of parts required
    pub quantity: usize,
    /// Roll width in mm (e.g., 1371.0 for 54-inch)
    pub roll_width_mm: f64,
    /// Deadline as unix timestamp (seconds). None = no deadline.
    pub deadline_unix: Option<u64>,
    /// Target machine speed in mm/s (used to estimate print/cut time)
    pub machine_speed_mm_s: f64,
    /// Spacing between parts in mm
    pub spacing_mm: f64,
}

/// The result of a parametric nesting run
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ParametricNestResult {
    /// Base nesting geometry result
    pub nest_result: TrueShapeNestResult,
    /// Number of roll passes required
    pub roll_passes: usize,
    /// Estimated total job time in seconds
    pub estimated_time_s: f64,
    /// Whether the deadline can be met
    pub deadline_feasible: Option<bool>,
    /// Recommended machine queue (stub: always "auto")
    pub machine_queue: String,
}

/// Runs a parametric nesting job over multiple copies of `shape`
pub fn parametric_nest(
    shape: &NestShape,
    constraints: &ProductionConstraint,
) -> ParametricNestResult {
    // Clone the shape for each copy we need to produce
    let shapes: Vec<NestShape> = (0..constraints.quantity)
        .map(|i| NestShape {
            id: i as u32,
            ..shape.clone()
        })
        .collect();

    let rotation_steps = 4; // Try 0°, 90°, 180°, 270°
    let max_rotation = 360.0 / rotation_steps as f64;

    let nest_result = nest_true_shape(
        &shapes,
        constraints.roll_width_mm,
        rotation_steps,
        max_rotation,
    );

    // Estimate time: total_travel / machine_speed (very rough heuristic)
    let total_length_mm = constraints.roll_width_mm * nest_result.media_utilization_percent / 100.0
        * (constraints.quantity as f64 / 10.0);
    let estimated_time_s = total_length_mm / constraints.machine_speed_mm_s;

    // Check deadline feasibility
    let deadline_feasible = constraints.deadline_unix.map(|deadline| {
        let now_unix = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs();
        let available_seconds = deadline.saturating_sub(now_unix) as f64;
        estimated_time_s <= available_seconds
    });

    let roll_passes =
        (constraints.quantity as f64 / nest_result.placements.len().max(1) as f64).ceil() as usize;

    ParametricNestResult {
        nest_result,
        roll_passes,
        estimated_time_s,
        deadline_feasible,
        machine_queue: "auto".to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::nest::NestShape;

    fn sample_shape(id: u32) -> NestShape {
        NestShape {
            id,
            contour: vec![(0.0, 0.0), (50.0, 0.0), (50.0, 50.0), (0.0, 50.0)],
            allow_rotation: true,
            spacing_mm: 3.0,
            grain_lock: None,
            priority: 0,
            label: Some(format!("decal-{id}")),
        }
    }

    #[test]
    fn test_parametric_nest_basic() {
        let shape = sample_shape(0);
        let constraints = ProductionConstraint {
            quantity: 10,
            roll_width_mm: 1371.0,
            deadline_unix: None,
            machine_speed_mm_s: 500.0,
            spacing_mm: 3.0,
        };

        let result = parametric_nest(&shape, &constraints);

        assert!(result.roll_passes >= 1);
        assert!(result.estimated_time_s >= 0.0);
        assert_eq!(result.deadline_feasible, None);
        assert_eq!(result.machine_queue, "auto");
    }

    #[test]
    fn test_deadline_feasibility() {
        let shape = sample_shape(0);
        // Set deadline far in the future — should be feasible
        let far_deadline = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_secs()
            + 86400; // 24 hours from now

        let constraints = ProductionConstraint {
            quantity: 5,
            roll_width_mm: 1371.0,
            deadline_unix: Some(far_deadline),
            machine_speed_mm_s: 1000.0,
            spacing_mm: 3.0,
        };

        let result = parametric_nest(&shape, &constraints);
        assert_eq!(result.deadline_feasible, Some(true));
    }
}
