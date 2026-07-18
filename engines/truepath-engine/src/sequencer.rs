use rayon::prelude::*;

use crate::types::{CutPath, Point};

/// Euclidean distance between two points.
#[must_use]
pub fn distance(a: &Point, b: &Point) -> f64 {
    (a.x - b.x).hypot(a.y - b.y)
}

/// Get the start point of a path.
#[must_use]
pub fn path_start(path: &CutPath) -> Point {
    path.segments
        .first()
        .map(|s| s.start)
        .unwrap_or(Point::new(0.0, 0.0))
}

/// Get the end point of a path.
#[must_use]
pub fn path_end(path: &CutPath) -> Point {
    path.segments
        .last()
        .map(|s| s.end)
        .unwrap_or(Point::new(0.0, 0.0))
}

/// Compute total travel distance for a given ordering of paths.
fn tour_distance(paths: &[CutPath], order: &[usize]) -> f64 {
    if order.is_empty() {
        return 0.0;
    }
    let mut total = 0.0;
    for window in order.windows(2) {
        let a_end = path_end(&paths[window[0]]);
        let b_start = path_start(&paths[window[1]]);
        total += distance(&a_end, &b_start);
    }
    total
}

/// Reorder paths to minimise total travel distance using nearest-neighbor heuristic.
///
/// Starts with the first path, then always moves to the closest unvisited path's
/// start point. This is a greedy TSP approximation.
pub fn sequence_paths_nn(paths: &mut [CutPath]) {
    if paths.len() <= 1 {
        return;
    }

    let n = paths.len();
    let starts: Vec<Point> = paths.iter().map(path_start).collect();
    let mut visited = vec![false; n];
    let mut order: Vec<usize> = Vec::with_capacity(n);

    // Start from the first path
    let mut current = 0;
    visited[current] = true;
    order.push(current);

    for _ in 1..n {
        let mut best_dist = f64::INFINITY;
        let mut best_idx = 0;
        let current_end = path_end(&paths[current]);

        for j in 0..n {
            if visited[j] {
                continue;
            }
            let d = distance(&current_end, &starts[j]);
            if d < best_dist {
                best_dist = d;
                best_idx = j;
            }
        }
        visited[best_idx] = true;
        order.push(best_idx);
        current = best_idx;
    }

    // Reorder paths according to the computed order
    let original = paths.to_owned();
    for (i, &idx) in order.iter().enumerate() {
        paths[i] = original[idx].clone();
    }
}

/// 2-Opt local search: repeatedly try reversing sub-tours to reduce total distance.
///
/// An O(n²) improvement per pass over the NN solution. Converges in a few iterations
/// for typical cut-job sizes (tens to hundreds of paths).
fn two_opt_refine(paths: &[CutPath], order: &mut [usize]) {
    let n = order.len();
    if n < 4 {
        return;
    }

    let mut improved = true;
    while improved {
        improved = false;
        for i in 0..n - 1 {
            for j in (i + 2)..n {
                // Current edges: (i, i+1) and (j, j+1)
                // Candidate edges: (i, j) and (i+1, j+1) after reversing [i+1..=j]
                let a_end = path_end(&paths[order[i]]);
                let b_start = path_start(&paths[order[i + 1]]);
                let c_end = path_end(&paths[order[j]]);
                let d_idx = if j + 1 < n {
                    j + 1
                } else {
                    continue;
                };
                let d_start = path_start(&paths[order[d_idx]]);

                let current_cost = distance(&a_end, &b_start) + distance(&c_end, &d_start);
                let new_cost = distance(&a_end, &path_start(&paths[order[j]]))
                    + distance(&path_end(&paths[order[i + 1]]), &d_start);

                if new_cost < current_cost - 1e-10 {
                    order[i + 1..=j].reverse();
                    improved = true;
                }
            }
        }
    }
}

/// Try a multi-start nearest-neighbor heuristic with different starting paths,
/// then apply 2-Opt to each and return the best tour.
pub fn sequence_paths(paths: &mut [CutPath]) {
    if paths.len() <= 1 {
        return;
    }

    let n = paths.len();
    // For small sets, start from every path; for large sets, sample
    let num_starts = n.min(12);

    // Build the best order across starts
    let best_order: Vec<(Vec<usize>, f64)> = (0..num_starts)
        .into_par_iter()
        .map(|start_idx| {
            // Build NN tour starting from path start_idx
            let starts: Vec<Point> = paths.iter().map(path_start).collect();
            let mut visited = vec![false; n];
            let mut order: Vec<usize> = Vec::with_capacity(n);

            let mut current = start_idx;
            visited[current] = true;
            order.push(current);

            for _ in 1..n {
                let mut best_dist = f64::INFINITY;
                let mut best_j = 0;
                let current_end = path_end(&paths[current]);

                for j in 0..n {
                    if visited[j] {
                        continue;
                    }
                    let d = distance(&current_end, &starts[j]);
                    if d < best_dist {
                        best_dist = d;
                        best_j = j;
                    }
                }
                visited[best_j] = true;
                order.push(best_j);
                current = best_j;
            }

            // 2-Opt refine
            two_opt_refine(paths, &mut order);

            let dist = tour_distance(paths, &order);
            (order, dist)
        })
        .collect();

    // Find best order
    let best = best_order
        .iter()
        .min_by(|a, b| a.1.partial_cmp(&b.1).unwrap_or(std::cmp::Ordering::Equal))
        .expect("non-empty");

    let original = paths.to_owned();
    for (i, &idx) in best.0.iter().enumerate() {
        paths[i] = original[idx].clone();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::types::CutSegment;

    fn seg(x1: f64, y1: f64, x2: f64, y2: f64) -> CutSegment {
        CutSegment {
            start: Point::new(x1, y1),
            end: Point::new(x2, y2),
            is_closed: false,
            layer: 0,
        }
    }

    #[test]
    fn distance_basic() {
        let a = Point::new(0.0, 0.0);
        let b = Point::new(3.0, 4.0);
        assert!((distance(&a, &b) - 5.0).abs() < 1e-10);
    }

    #[test]
    fn distance_same_point() {
        let a = Point::new(5.0, 5.0);
        assert!((distance(&a, &a)).abs() < 1e-10);
    }

    #[test]
    fn path_start_end() {
        let path = CutPath {
            segments: vec![seg(1.0, 2.0, 3.0, 4.0)],
            layer: 0,
            closed: false,
        };
        assert_eq!(path_start(&path), Point::new(1.0, 2.0));
        assert_eq!(path_end(&path), Point::new(3.0, 4.0));
    }

    #[test]
    fn path_start_end_empty() {
        let path = CutPath {
            segments: vec![],
            layer: 0,
            closed: false,
        };
        assert_eq!(path_start(&path), Point::new(0.0, 0.0));
        assert_eq!(path_end(&path), Point::new(0.0, 0.0));
    }

    #[test]
    fn sequence_reduces_distance() {
        let mut paths = vec![
            CutPath {
                segments: vec![seg(0.0, 0.0, 5.0, 0.0)],
                layer: 0,
                closed: false,
            },
            CutPath {
                segments: vec![seg(100.0, 100.0, 105.0, 100.0)],
                layer: 0,
                closed: false,
            },
            CutPath {
                segments: vec![seg(10.0, 0.0, 15.0, 0.0)],
                layer: 0,
                closed: false,
            },
        ];

        // Before: 0,0 -> 100,100 -> 10,0 (long jump back)
        // Expected nearest-neighbor: 0,0 -> 10,0 -> 100,100 (closer next)
        sequence_paths(&mut paths);
        let second_start = path_start(&paths[1]);
        assert!(
            second_start.x < 20.0,
            "expected nearby path second, got {second_start:?}"
        );
    }

    #[test]
    fn sequence_single_path() {
        let mut paths = vec![CutPath {
            segments: vec![seg(0.0, 0.0, 1.0, 1.0)],
            layer: 0,
            closed: false,
        }];
        sequence_paths(&mut paths);
        assert_eq!(path_start(&paths[0]).x, 0.0);
    }

    #[test]
    fn sequence_empty() {
        let mut paths: Vec<CutPath> = vec![];
        sequence_paths(&mut paths);
        assert!(paths.is_empty());
    }

    #[test]
    fn two_opt_improves_four_paths() {
        // Arrange four paths in a zigzag that 2-Opt can improve
        let mut paths = vec![
            CutPath {
                segments: vec![seg(0.0, 0.0, 1.0, 0.0)],
                layer: 0,
                closed: false,
            },
            CutPath {
                segments: vec![seg(100.0, 0.0, 101.0, 0.0)],
                layer: 0,
                closed: false,
            },
            CutPath {
                segments: vec![seg(1.0, 100.0, 2.0, 100.0)],
                layer: 0,
                closed: false,
            },
            CutPath {
                segments: vec![seg(101.0, 100.0, 102.0, 100.0)],
                layer: 0,
                closed: false,
            },
        ];
        sequence_paths(&mut paths);
        // After 2-Opt, the paths should form a rectangle loop (low total travel)
        let _order_start: Vec<(f64, f64)> = paths
            .iter()
            .map(|p| {
                let s = path_start(p);
                (s.x, s.y)
            })
            .collect();
        // First two should be adjacent, not opposite
        let d01 = distance(&path_start(&paths[0]), &path_start(&paths[1]));
        let d02 = distance(&path_start(&paths[0]), &path_start(&paths[2]));
        assert!(d01 < d02 + 10.0, "NN+2-opt should prefer adjacent starts");
    }

    #[test]
    fn tour_distance_calculation() {
        let paths = vec![
            CutPath {
                segments: vec![seg(0.0, 0.0, 0.0, 0.0)],
                layer: 0,
                closed: false,
            },
            CutPath {
                segments: vec![seg(3.0, 0.0, 3.0, 0.0)],
                layer: 0,
                closed: false,
            },
        ];
        let d = tour_distance(&paths, &[0, 1]);
        assert!((d - 3.0).abs() < 1e-10);
    }
}
