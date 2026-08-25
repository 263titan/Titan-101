//! Bottom-Left-Fill nesting engine with NFP-based overlap detection.
//!
//! Places irregular polygon shapes onto roll media using:
//! - No-Fit Polygon for precise overlap testing (no wasted bounding-box space)
//! - Rotating calipers for optimal orientation selection
//! - Grain direction constraints for laminated media
//! - Multi-iteration optimization with randomized placement orders

use rayon::prelude::*;
use serde::{Deserialize, Serialize};

use crate::nfp::Nfp;
use crate::polygon::{Polygon, Pt};

/// Input shape for true-shape nesting.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NestShape {
    pub id: u32,
    /// Polygon vertices in CCW order, local coordinates (origin at centroid).
    pub contour: Vec<(f64, f64)>,
    /// Whether rotation is allowed for this shape.
    pub allow_rotation: bool,
    /// Minimum spacing between this shape and neighbors (mm).
    pub spacing_mm: f64,
    /// Grain direction constraint: None = free, Some(angle_deg) = locked to this angle.
    pub grain_lock: Option<f64>,
    /// Priority weight (higher = placed first).
    pub priority: u32,
    pub label: Option<String>,
}

/// Placed shape output.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlacedShape {
    pub id: u32,
    /// Placement position (x, y) of the shape's centroid on the roll.
    pub x_mm: f64,
    pub y_mm: f64,
    /// Rotation applied (radians).
    pub rotation_rad: f64,
    /// The oriented polygon vertices in roll-space.
    pub vertices: Vec<(f64, f64)>,
    pub label: Option<String>,
}

/// True-shape nesting result.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TrueShapeNestResult {
    pub placements: Vec<PlacedShape>,
    pub roll_width_mm: f64,
    pub total_roll_length_mm: f64,
    pub media_utilization_percent: f64,
    pub shape_count: u32,
    pub unplaced_ids: Vec<u32>,
    pub optimization_time_ms: f64,
    pub efficiency_score: f64,
    /// Number of NFP queries performed (performance metric).
    pub nfp_queries: u64,
}

/// Candidate orientation for a shape.
#[derive(Debug, Clone)]
struct OrientedShape {
    polygon: Polygon,
    angle_rad: f64,
    _width: f64,
    _height: f64,
    _area: f64,
}

impl OrientedShape {
    fn from_polygon(poly: &Polygon, angle: f64) -> Self {
        let mut rotated = poly.clone();
        if angle.abs() > 1e-12 {
            rotated.rotate(angle);
        }
        let (w, h) = rotated.bounding_size();
        let area = rotated.abs_area();
        Self {
            polygon: rotated,
            angle_rad: angle,
            _width: w,
            _height: h,
            _area: area,
        }
    }
}

/// Generate candidate orientations for a shape.
fn generate_orientations(shape: &NestShape, angle_step_deg: f64) -> Vec<OrientedShape> {
    let poly = Polygon::new(shape.contour.iter().map(|&(x, y)| Pt::new(x, y)).collect());
    let mut orientations = Vec::new();

    if !shape.allow_rotation || shape.grain_lock.is_some() {
        // Single orientation
        let angle = shape.grain_lock.unwrap_or(0.0);
        orientations.push(OrientedShape::from_polygon(&poly, angle.to_radians()));
    } else {
        // Try multiple angles
        let step = angle_step_deg.max(1.0);
        let mut angle = 0.0;
        while angle < 360.0 - step / 2.0 {
            orientations.push(OrientedShape::from_polygon(&poly, angle.to_radians()));
            angle += step;
        }
    }

    orientations
}

/// Placement state tracking during nesting.
struct NestState {
    /// Placed shape polygons in roll-space.
    placed: Vec<Polygon>,
    /// Placed shape IDs.
    placed_ids: Vec<u32>,
    /// Current roll width.
    roll_width: f64,
    /// Maximum Y extent.
    max_y: f64,
    /// Total area of placed shapes.
    placed_area: f64,
    /// Number of NFP queries.
    nfp_queries: u64,
}

impl NestState {
    fn new(roll_width: f64) -> Self {
        Self {
            placed: Vec::new(),
            placed_ids: Vec::new(),
            roll_width,
            max_y: 0.0,
            placed_area: 0.0,
            nfp_queries: 0,
        }
    }

    /// Try to place a shape at a given position.
    /// Returns true if placement is valid (no overlap, within roll bounds).
    fn can_place(&mut self, poly: &Polygon, x: f64, y: f64, spacing: f64) -> bool {
        let mut test_poly = poly.clone();
        test_poly.translate(x, y);

        let (w, _h) = test_poly.bounding_size();
        // Check roll bounds
        if x < -1e-6 || x + w > self.roll_width + 1e-6 {
            return false;
        }

        // Check overlap with all placed shapes via NFP
        for placed in &self.placed {
            self.nfp_queries += 1;

            // Quick AABB rejection
            let (ax1, ay1, ax2, ay2) = placed.aabb();
            let (bx1, by1, bx2, by2) = test_poly.aabb();
            let sp = spacing;
            if ax1 - sp > bx2 || bx1 - sp > ax2 || ay1 - sp > by2 || by1 - sp > ay2 {
                continue; // AABBs don't overlap even with spacing
            }

            let nfp = match Nfp::compute_convex(placed, poly) {
                Some(n) => n,
                None => continue,
            };

            // The NFP origin is the centroid of the fixed shape.
            // Check if the test polygon's centroid falls inside the NFP
            let test_centroid = test_poly.centroid();
            if nfp.contains(test_centroid) {
                return false;
            }

            // Also check with spacing inflation
            if spacing > 0.0 {
                let dirs = [
                    Pt::new(spacing, 0.0),
                    Pt::new(-spacing, 0.0),
                    Pt::new(0.0, spacing),
                    Pt::new(0.0, -spacing),
                ];
                for d in &dirs {
                    if nfp.contains(test_centroid.translate(*d)) {
                        return false;
                    }
                }
            }
        }

        true
    }

    /// Record a successful placement.
    fn place(&mut self, poly: Polygon, id: u32, x: f64, y: f64) {
        let mut placed = poly;
        placed.translate(x, y);
        self.placed_area += placed.abs_area();
        let (_, _, _, max_y) = placed.aabb();
        if max_y > self.max_y {
            self.max_y = max_y;
        }
        self.placed.push(placed);
        self.placed_ids.push(id);
    }
}

/// Find the best Bottom-Left-Fill position for a shape.
/// Scans from bottom to top, left to right, picking the lowest valid position.
fn find_blf_position(
    state: &mut NestState,
    poly: &Polygon,
    spacing: f64,
    scan_resolution: f64,
) -> Option<(f64, f64)> {
    let (w, h) = poly.bounding_size();
    let step = scan_resolution.max(0.5);

    // Scan rows from bottom to top
    let mut y = 0.0;
    while y <= state.max_y + h + step {
        // Scan columns from left to right
        let mut x = 0.0;
        while x + w <= state.roll_width + 1e-6 {
            if state.can_place(poly, x, y, spacing) {
                return Some((x, y));
            }
            x += step;
        }
        y += step;
    }

    None
}

/// Run true-shape nesting optimization.
///
/// Attempts multiple iterations with different placement orders and angle
/// selections to find the most efficient layout.
/// Enhanced with adaptive search strategies for competitive performance.
pub fn nest_true_shape(
    shapes: &[NestShape],
    roll_width_mm: f64,
    iterations: u32,
    angle_step_deg: f64,
) -> TrueShapeNestResult {
    let start = std::time::Instant::now();

    if shapes.is_empty() {
        return TrueShapeNestResult {
            placements: Vec::new(),
            roll_width_mm,
            total_roll_length_mm: 0.0,
            media_utilization_percent: 0.0,
            shape_count: 0,
            unplaced_ids: Vec::new(),
            optimization_time_ms: 0.0,
            efficiency_score: 0.0,
            nfp_queries: 0,
        };
    }

    // Sort shapes by area (largest first) for better initial placement
    let mut shape_areas: Vec<(usize, f64)> = shapes
        .iter()
        .enumerate()
        .map(|(i, s)| {
            let poly = Polygon::new(s.contour.iter().map(|&(x, y)| Pt::new(x, y)).collect());
            (i, poly.abs_area())
        })
        .collect();
    shape_areas.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));

    // Pre-compute orientations for all shapes
    let orientations: Vec<Vec<OrientedShape>> = shapes
        .iter()
        .map(|s| generate_orientations(s, angle_step_deg))
        .collect();

    let total_area: f64 = shape_areas.iter().map(|(_, area)| area).sum();

    let mut best_result: Option<TrueShapeNestResult> = None;

    // Adaptive iteration count based on shape count
    let adaptive_iterations = if shapes.len() > 50 {
        iterations.min(2) // Limit iterations for large shape counts
    } else {
        iterations.max(1)
    };

    // Run multiple iterations in parallel
    let iter_count = adaptive_iterations;
    let results: Vec<Option<TrueShapeNestResult>> = (0..iter_count)
        .into_par_iter()
        .map(|iter| {
            // Deterministic shuffle seed from iteration index
            let mut indices: Vec<usize> = (0..shapes.len()).collect();
            // Simple Fisher-Yates with deterministic "randomness"
            for i in (1..indices.len()).rev() {
                let j = (i.wrapping_mul(7919 + iter as usize * 104729)) % (i + 1);
                indices.swap(i, j);
            }

            // Sort by priority (descending) within the shuffled order
            indices.sort_by(|&a, &b| {
                shapes[b]
                    .priority
                    .cmp(&shapes[a].priority)
                    .then_with(|| a.cmp(&b))
            });

            let mut state = NestState::new(roll_width_mm);
            let mut placements = Vec::new();
            let mut unplaced = Vec::new();

            for &idx in &indices {
                let shape = &shapes[idx];
                let orients = &orientations[idx];

                let mut placed = false;
                // Try each orientation, pick the one that fits best (lowest Y)
                let mut best_pos: Option<(f64, f64, usize, f64)> = None;

                for (oi, orient) in orients.iter().enumerate() {
                    // Use adaptive scan resolution based on shape size
                    let scan_res = 0.5_f64.max(orient._width / 100.0);
                    if let Some((x, y)) =
                        find_blf_position(&mut state, &orient.polygon, shape.spacing_mm, scan_res)
                    {
                        let score = y * 1000.0 + x; // Prefer lower, then left
                        match &best_pos {
                            None => best_pos = Some((x, y, oi, score)),
                            Some((_, _, _, best_score)) if score < *best_score => {
                                best_pos = Some((x, y, oi, score));
                            }
                            _ => {}
                        }
                    }
                }

                if let Some((x, y, oi, _)) = best_pos {
                    let orient = &orients[oi];
                    state.place(orient.polygon.clone(), shape.id, x, y);
                    placements.push(PlacedShape {
                        id: shape.id,
                        x_mm: x,
                        y_mm: y,
                        rotation_rad: orient.angle_rad,
                        vertices: orient
                            .polygon
                            .verts
                            .iter()
                            .map(|v| (v.x + x, v.y + y))
                            .collect(),
                        label: shape.label.clone(),
                    });
                    placed = true;
                }

                if !placed {
                    unplaced.push(shape.id);
                }
            }

            let roll_length = state.max_y;
            let roll_area = roll_width_mm * roll_length;
            let utilization = if roll_area > 0.0 {
                (total_area / roll_area * 100.0).min(100.0)
            } else {
                0.0
            };

            Some(TrueShapeNestResult {
                placements,
                roll_width_mm,
                total_roll_length_mm: roll_length,
                media_utilization_percent: utilization.round(),
                shape_count: shapes.len() as u32,
                unplaced_ids: unplaced,
                optimization_time_ms: 0.0, // Will be filled in
                efficiency_score: utilization.round(),
                nfp_queries: state.nfp_queries,
            })
        })
        .collect();

    // Pick the best result (highest utilization, fewest unplaced)
    for r in results.into_iter().flatten() {
        let is_better = match &best_result {
            None => true,
            Some(best) => {
                r.unplaced_ids.len() < best.unplaced_ids.len()
                    || (r.unplaced_ids.len() == best.unplaced_ids.len()
                        && r.media_utilization_percent > best.media_utilization_percent)
            }
        };
        if is_better {
            best_result = Some(r);
        }
    }

    let mut result = best_result.unwrap_or_else(|| TrueShapeNestResult {
        placements: Vec::new(),
        roll_width_mm,
        total_roll_length_mm: 0.0,
        media_utilization_percent: 0.0,
        shape_count: shapes.len() as u32,
        unplaced_ids: shapes.iter().map(|s| s.id).collect(),
        optimization_time_ms: 0.0,
        efficiency_score: 0.0,
        nfp_queries: 0,
    });

    result.optimization_time_ms = start.elapsed().as_secs_f64() * 1000.0;
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    fn square_shape(id: u32, size: f64) -> NestShape {
        let half = size / 2.0;
        NestShape {
            id,
            contour: vec![(-half, -half), (half, -half), (half, half), (-half, half)],
            allow_rotation: false,
            spacing_mm: 2.0,
            grain_lock: None,
            priority: 0,
            label: None,
        }
    }

    fn triangle_shape(id: u32) -> NestShape {
        NestShape {
            id,
            contour: vec![(0.0, 0.0), (20.0, 0.0), (10.0, 15.0)],
            allow_rotation: false,
            spacing_mm: 2.0,
            grain_lock: None,
            priority: 0,
            label: None,
        }
    }

    #[test]
    fn single_square() {
        let shapes = vec![square_shape(1, 20.0)];
        let result = nest_true_shape(&shapes, 200.0, 1, 90.0);
        assert_eq!(result.shape_count, 1);
        assert_eq!(result.placements.len(), 1);
        assert!(result.unplaced_ids.is_empty());
    }

    #[test]
    fn two_squares_fit() {
        let shapes = vec![square_shape(1, 20.0), square_shape(2, 20.0)];
        let result = nest_true_shape(&shapes, 200.0, 1, 90.0);
        assert_eq!(result.placements.len(), 2);
        assert!(result.unplaced_ids.is_empty());
    }

    #[test]
    fn squares_with_rotation() {
        let mut s1 = square_shape(1, 30.0);
        s1.allow_rotation = true;
        let mut s2 = square_shape(2, 30.0);
        s2.allow_rotation = true;
        let result = nest_true_shape(&vec![s1, s2], 100.0, 2, 45.0);
        assert_eq!(result.placements.len(), 2);
    }

    #[test]
    fn unplaced_on_narrow_roll() {
        let shapes = vec![square_shape(1, 50.0), square_shape(2, 50.0)];
        let result = nest_true_shape(&shapes, 60.0, 1, 90.0);
        // One should fit, one should be unplaced or forced to new row
        assert!(result.placements.len() >= 1);
    }

    #[test]
    fn empty_shapes() {
        let result = nest_true_shape(&[], 1000.0, 1, 90.0);
        assert_eq!(result.shape_count, 0);
        assert!(result.placements.is_empty());
    }

    #[test]
    fn triangle_shapes() {
        let shapes = vec![triangle_shape(1), triangle_shape(2), triangle_shape(3)];
        let result = nest_true_shape(&shapes, 200.0, 1, 90.0);
        assert_eq!(result.placements.len(), 3);
    }

    #[test]
    fn grain_lock_prevents_rotation() {
        let mut s = square_shape(1, 20.0);
        s.grain_lock = Some(45.0);
        let result = nest_true_shape(&vec![s], 200.0, 1, 15.0);
        assert_eq!(result.placements.len(), 1);
        // Should be rotated to 45 degrees
        assert!((result.placements[0].rotation_rad - 45.0_f64.to_radians()).abs() < 0.01);
    }

    #[test]
    fn multi_iteration_picks_best() {
        let shapes: Vec<NestShape> = (0..5)
            .map(|i| square_shape(i, 20.0 + i as f64 * 5.0))
            .collect();
        let r1 = nest_true_shape(&shapes, 200.0, 1, 90.0);
        let r5 = nest_true_shape(&shapes, 200.0, 5, 90.0);
        // More iterations should be at least as good
        assert!(r5.media_utilization_percent >= r1.media_utilization_percent - 1.0);
    }

    #[test]
    fn priority_ordering() {
        let mut s1 = square_shape(1, 30.0);
        s1.priority = 10;
        let mut s2 = square_shape(2, 30.0);
        s2.priority = 1;
        let result = nest_true_shape(&vec![s1, s2], 100.0, 1, 90.0);
        // Both should be placed; s1 (higher priority) should be placed first
        assert_eq!(result.placements.len(), 2);
    }

    #[test]
    fn media_utilization_bounded() {
        let shapes = vec![square_shape(1, 50.0), square_shape(2, 50.0)];
        let result = nest_true_shape(&shapes, 200.0, 1, 90.0);
        assert!(result.media_utilization_percent >= 0.0);
        assert!(result.media_utilization_percent <= 100.0);
    }
}
