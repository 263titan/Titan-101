// ─────────────────────────────────────────────────────────────────────────────
// nesting_optimizer.rs — Multi-threaded 2D Guillotine Bin Packing optimizer.
// Computes tightest interlocking item layout for roll media in milliseconds.
// Uses area-descending sort + first-fit-decreasing heuristic with rotation.
// ─────────────────────────────────────────────────────────────────────────────

use rayon::prelude::*;
use serde::{Deserialize, Serialize};

/// Input job rectangle for nesting.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InputJob {
    pub id: u32,
    pub width_mm: f64,
    pub height_mm: f64,
    pub allow_rotation: bool,
    pub label: Option<String>,
}

/// Placed rectangle output.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlacedJob {
    pub id: u32,
    pub x_mm: f64,
    pub y_mm: f64,
    pub width_mm: f64,
    pub height_mm: f64,
    pub rotated: bool,
    pub label: Option<String>,
}

/// Nesting optimization result.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NestingResult {
    pub placements: Vec<PlacedJob>,
    pub roll_width_mm: f64,
    pub total_roll_length_mm: f64,
    pub media_utilization_percent: f64,
    pub job_count: u32,
    pub optimization_time_ms: f64,
    pub efficiency_score: f64,
}

// ── Guillotine Bin Packing ────────────────────────────────────────────────────

#[derive(Debug, Clone)]
struct FreeRect {
    x: f64,
    y: f64,
    w: f64,
    h: f64,
}

#[derive(Debug, Clone)]
struct BinPacker {
    #[allow(dead_code)]
    roll_width: f64,
    free_rects: Vec<FreeRect>,
    used_height: f64,
}

impl BinPacker {
    fn new(roll_width: f64) -> Self {
        Self {
            roll_width,
            free_rects: vec![FreeRect {
                x: 0.0,
                y: 0.0,
                w: roll_width,
                h: 1_000_000.0,
            }],
            used_height: 0.0,
        }
    }

    /// Try to place a rectangle using first-fit-decreasing.
    /// Returns placement if successful.
    fn place(&mut self, w: f64, h: f64) -> Option<(f64, f64, bool)> {
        // Try original orientation first
        if let Some(pos) = self.find_best_fit(w, h) {
            self.split_free_rects(pos.0, pos.1, w, h);
            return Some((pos.0, pos.1, false));
        }

        // Try rotated if allowed
        if w != h {
            if let Some(pos) = self.find_best_fit(h, w) {
                self.split_free_rects(pos.0, pos.1, h, w);
                return Some((pos.0, pos.1, true));
            }
        }

        None
    }

    fn find_best_fit(&self, w: f64, h: f64) -> Option<(f64, f64)> {
        let mut best_score = f64::MAX;
        let mut best_pos = None;

        for rect in &self.free_rects {
            if w <= rect.w && h <= rect.h {
                // Score by: wasted area + vertical position (prefer top-left)
                let score = (rect.w - w) * (rect.h - h) + rect.y * 0.01;
                if score < best_score {
                    best_score = score;
                    best_pos = Some((rect.x, rect.y));
                }
            }
        }

        best_pos
    }

    fn split_free_rects(&mut self, px: f64, py: f64, w: f64, h: f64) {
        let mut new_rects = Vec::new();

        for rect in &self.free_rects {
            // Check if rect overlaps with placed rectangle
            if px < rect.x + rect.w && px + w > rect.x && py < rect.y + rect.h && py + h > rect.y {
                // Split into up to 4 non-overlapping sub-rectangles
                // Left strip
                if px > rect.x {
                    new_rects.push(FreeRect {
                        x: rect.x,
                        y: rect.y,
                        w: px - rect.x,
                        h: rect.h,
                    });
                }
                // Right strip
                if px + w < rect.x + rect.w {
                    new_rects.push(FreeRect {
                        x: px + w,
                        y: rect.y,
                        w: (rect.x + rect.w) - (px + w),
                        h: rect.h,
                    });
                }
                // Top strip
                if py > rect.y {
                    new_rects.push(FreeRect {
                        x: rect.x,
                        y: rect.y,
                        w: rect.w,
                        h: py - rect.y,
                    });
                }
                // Bottom strip
                if py + h < rect.y + rect.h {
                    new_rects.push(FreeRect {
                        x: rect.x,
                        y: py + h,
                        w: rect.w,
                        h: (rect.y + rect.h) - (py + h),
                    });
                }
            } else {
                new_rects.push(rect.clone());
            }
        }

        self.free_rects = new_rects;

        // Merge overlapping free rectangles to reduce fragmentation
        self.merge_free_rects();

        // Track maximum used height
        let bottom = py + h;
        if bottom > self.used_height {
            self.used_height = bottom;
        }
    }

    fn merge_free_rects(&mut self) {
        // Simple merge: remove rectangles fully contained within others
        let mut keep = vec![true; self.free_rects.len()];
        for i in 0..self.free_rects.len() {
            if !keep[i] {
                continue;
            }
            for j in (i + 1)..self.free_rects.len() {
                if !keep[j] {
                    continue;
                }
                let a = &self.free_rects[i];
                let b = &self.free_rects[j];
                // a contains b
                if a.x <= b.x && a.y <= b.y && a.x + a.w >= b.x + b.w && a.y + a.h >= b.y + b.h {
                    keep[j] = false;
                }
                // b contains a
                else if b.x <= a.x
                    && b.y <= a.y
                    && b.x + b.w >= a.x + a.w
                    && b.y + b.h >= a.y + a.h
                {
                    keep[i] = false;
                    break;
                }
            }
        }
        self.free_rects = self
            .free_rects
            .drain(..)
            .zip(keep)
            .filter(|(_, k)| *k)
            .map(|(r, _)| r)
            .collect();
    }
}

// ── Public API ────────────────────────────────────────────────────────────────

/// Calculate optimal nesting layout for a set of jobs on roll media.
/// Multi-threaded: sorts by area in parallel, packs sequentially with
/// first-fit-decreasing guillotine heuristic.
pub fn calculate_nesting(jobs: &[InputJob], roll_width_mm: f64, spacing_mm: f64) -> NestingResult {
    let start = std::time::Instant::now();

    // Sort jobs by area descending (parallel sort for large job counts)
    let mut sorted: Vec<InputJob> = jobs.to_vec();
    sorted.par_sort_unstable_by(|a, b| {
        let area_a = a.width_mm * a.height_mm;
        let area_b = b.width_mm * b.height_mm;
        area_b
            .partial_cmp(&area_a)
            .unwrap_or(std::cmp::Ordering::Equal)
    });

    let mut packer = BinPacker::new(roll_width_mm);
    let mut placements = Vec::with_capacity(sorted.len());
    let mut total_job_area = 0.0;

    for job in &sorted {
        let w = job.width_mm + spacing_mm;
        let h = job.height_mm + spacing_mm;

        let (pw, ph, rotated) = packer.place(w, h).unwrap_or_else(|| {
            // If no fit, force-place in a new row
            let new_y = packer.used_height;
            packer.split_free_rects(0.0, new_y, w, h);
            (0.0, new_y, false)
        });

        placements.push(PlacedJob {
            id: job.id,
            x_mm: pw,
            y_mm: ph,
            width_mm: if rotated { job.height_mm } else { job.width_mm },
            height_mm: if rotated { job.width_mm } else { job.height_mm },
            rotated: rotated && job.allow_rotation,
            label: job.label.clone(),
        });

        total_job_area += job.width_mm * job.height_mm;
    }

    let total_roll_length = packer.used_height;
    let total_roll_area = roll_width_mm * total_roll_length;
    let media_utilization = if total_roll_area > 0.0 {
        (total_job_area / total_roll_area * 100.0).min(100.0)
    } else {
        0.0
    };

    // Efficiency score: utilization + compactness (lower roll = better)
    let compactness_score = if total_roll_length > 0.0 {
        100.0 - (total_roll_length / 1000.0).min(50.0) * 2.0
    } else {
        50.0
    };
    let efficiency_score = (media_utilization * 0.7 + compactness_score * 0.3).round();

    let optimization_time_ms = start.elapsed().as_secs_f64() * 1000.0;

    NestingResult {
        placements,
        roll_width_mm,
        total_roll_length_mm: total_roll_length,
        media_utilization_percent: media_utilization.round(),
        job_count: jobs.len() as u32,
        optimization_time_ms: optimization_time_ms.round(),
        efficiency_score: efficiency_score.round(),
    }
}

/// Re-optimize with rotation: try both orientations for each job.
/// Uses rayon parallel iteration over sub-groups for large job sets.
pub fn calculate_nesting_with_rotation(
    jobs: &[InputJob],
    roll_width_mm: f64,
    spacing_mm: f64,
) -> NestingResult {
    // For large job sets, try parallel sub-problem optimization
    if jobs.len() > 20 {
        // Split into chunks and optimize each, then merge
        let chunk_size = (jobs.len() / 4).max(1);
        let results: Vec<NestingResult> = jobs
            .par_chunks(chunk_size)
            .map(|chunk| {
                let mut rotated_chunk: Vec<InputJob> = chunk.to_vec();
                for job in &mut rotated_chunk {
                    job.allow_rotation = true;
                }
                calculate_nesting(&rotated_chunk, roll_width_mm, spacing_mm)
            })
            .collect();

        // Merge all chunk results into a single layout
        let mut all_placements: Vec<PlacedJob> = Vec::new();
        let mut offset_y = 0.0f64;
        for result in &results {
            for mut placement in result.placements.clone() {
                placement.y_mm += offset_y;
                all_placements.push(placement);
            }
            offset_y += result.total_roll_length_mm + spacing_mm;
        }

        let total_job_area: f64 = jobs.iter().map(|j| j.width_mm * j.height_mm).sum();
        let total_roll_area = roll_width_mm * offset_y;
        let media_utilization = if total_roll_area > 0.0 {
            (total_job_area / total_roll_area * 100.0).min(100.0)
        } else {
            0.0
        };

        NestingResult {
            placements: all_placements,
            roll_width_mm,
            total_roll_length_mm: offset_y,
            media_utilization_percent: media_utilization.round(),
            job_count: jobs.len() as u32,
            optimization_time_ms: results
                .iter()
                .map(|r| r.optimization_time_ms)
                .sum::<f64>()
                .round(),
            efficiency_score: media_utilization.round(),
        }
    } else {
        let mut with_rotation: Vec<InputJob> = jobs.to_vec();
        for job in &mut with_rotation {
            job.allow_rotation = true;
        }
        calculate_nesting(&with_rotation, roll_width_mm, spacing_mm)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn single_job_placement() {
        let jobs = vec![InputJob {
            id: 1,
            width_mm: 100.0,
            height_mm: 50.0,
            allow_rotation: false,
            label: None,
        }];
        let result = calculate_nesting(&jobs, 600.0, 0.0);
        assert_eq!(result.job_count, 1);
        assert_eq!(result.placements.len(), 1);
        assert_eq!(result.placements[0].x_mm, 0.0);
    }

    #[test]
    fn two_jobs_same_row() {
        let jobs = vec![
            InputJob {
                id: 1,
                width_mm: 100.0,
                height_mm: 50.0,
                allow_rotation: false,
                label: None,
            },
            InputJob {
                id: 2,
                width_mm: 100.0,
                height_mm: 50.0,
                allow_rotation: false,
                label: None,
            },
        ];
        let result = calculate_nesting(&jobs, 600.0, 0.0);
        assert_eq!(result.placements.len(), 2);
        assert_eq!(result.placements[0].x_mm, 0.0);
        assert!(result.placements[1].x_mm > 0.0);
    }

    #[test]
    fn job_wraps_to_new_row() {
        let jobs = vec![
            InputJob {
                id: 1,
                width_mm: 400.0,
                height_mm: 100.0,
                allow_rotation: false,
                label: None,
            },
            InputJob {
                id: 2,
                width_mm: 300.0,
                height_mm: 100.0,
                allow_rotation: false,
                label: None,
            },
        ];
        let result = calculate_nesting(&jobs, 500.0, 0.0);
        assert_eq!(result.placements.len(), 2);
        assert!(result.placements[1].y_mm > result.placements[0].y_mm);
    }

    #[test]
    fn rotation_optimization() {
        let jobs = vec![InputJob {
            id: 1,
            width_mm: 200.0,
            height_mm: 50.0,
            allow_rotation: true,
            label: None,
        }];
        let result = calculate_nesting(&jobs, 100.0, 0.0);
        assert_eq!(result.placements.len(), 1);
        assert!(result.placements[0].rotated);
    }

    #[test]
    fn media_utilization() {
        let jobs = vec![
            InputJob {
                id: 1,
                width_mm: 200.0,
                height_mm: 100.0,
                allow_rotation: false,
                label: None,
            },
            InputJob {
                id: 2,
                width_mm: 200.0,
                height_mm: 100.0,
                allow_rotation: false,
                label: None,
            },
        ];
        let result = calculate_nesting(&jobs, 500.0, 0.0);
        assert!(result.media_utilization_percent > 0.0);
        assert!(result.media_utilization_percent <= 100.0);
    }

    #[test]
    fn large_batch_performance() {
        let jobs: Vec<InputJob> = (0..100)
            .map(|i| InputJob {
                id: i,
                width_mm: 50.0 + (i as f64 % 10.0) * 10.0,
                height_mm: 30.0 + (i as f64 % 7.0) * 10.0,
                allow_rotation: true,
                label: None,
            })
            .collect();
        let start = std::time::Instant::now();
        let result = calculate_nesting(&jobs, 1200.0, 2.0);
        let elapsed = start.elapsed().as_millis();
        assert_eq!(result.job_count, 100);
        assert!(
            elapsed < 50,
            "Nesting 100 jobs should take <50ms, took {elapsed}ms"
        );
    }

    #[test]
    fn empty_input() {
        let result = calculate_nesting(&[], 1000.0, 5.0);
        assert_eq!(result.job_count, 0);
        assert_eq!(result.placements.len(), 0);
        assert_eq!(result.total_roll_length_mm, 0.0);
    }

    #[test]
    fn with_rotation_parallel() {
        let jobs: Vec<InputJob> = (0..25)
            .map(|i| InputJob {
                id: i,
                width_mm: 100.0,
                height_mm: 60.0,
                allow_rotation: true,
                label: None,
            })
            .collect();
        let result = calculate_nesting_with_rotation(&jobs, 800.0, 5.0);
        assert_eq!(result.job_count, 25);
        assert!(result.media_utilization_percent > 0.0);
    }
}
