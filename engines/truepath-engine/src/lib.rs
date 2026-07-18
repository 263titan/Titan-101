//! `TruePath` Engine — Cut path optimisation pipeline.
//!
//! A complete 7-step optimisation pipeline for vinyl and media cutting:
//! 1. Path Normalisation
//! 2. Blade Offset Compensation
//! 3. Corner Smoothing
//! 4. Overcut Injection
//! 5. Cut Sequencing (TSP)
//! 6. Perforation Lines
//! 7. Export Serialisation (HPGL/2, GPGL, Titan Binary)

pub mod blade_offset;
pub mod corner_smooth;
pub mod deceleration;
pub mod export;
pub mod normalize;
pub mod overcut;
pub mod perforation;
pub mod sequencer;
pub mod tangential_arc;
pub mod types;

pub use types::*;

/// Configuration for the TruePath optimisation pipeline.
#[derive(Debug, Clone)]
pub struct TruePathConfig {
    /// Blade offset compensation in mm (typically 0.25 mm for a standard blade).
    pub blade_offset_mm: f64,
    /// Overcut distance in mm for closed paths.
    pub overcut_mm: f64,
    /// Corner angle threshold in degrees — corners sharper than this are smoothed.
    pub corner_angle_threshold_deg: f64,
    /// Radius in mm used for corner smoothing arcs.
    pub corner_radius_mm: f64,
    /// Perforation cut tab length in mm (0 = disabled).
    pub perforation_tab_length_mm: f64,
    /// Perforation spacing in mm (0 = disabled).
    pub perforation_spacing_mm: f64,
}

impl Default for TruePathConfig {
    fn default() -> Self {
        Self {
            blade_offset_mm: 0.25,
            overcut_mm: 0.5,
            corner_angle_threshold_deg: 20.0,
            corner_radius_mm: 1.0,
            perforation_tab_length_mm: 5.0,
            perforation_spacing_mm: 10.0,
        }
    }
}

/// Run the full 7-step optimisation pipeline on the given cut segments.
///
/// Returns an optimised `CutJob` ready for export to a cutter.
pub fn optimize_path(input: &[CutSegment], config: &TruePathConfig) -> OptResult<CutJob> {
    if input.is_empty() {
        return Err(OptError::DegeneratePath(
            "input segments are empty".into(),
        ));
    }

    // Group segments into paths by layer and connectivity
    let mut paths = group_segments_into_paths(input);

    // Step 1: Normalise
    normalize::normalize_paths(&mut paths);

    if paths.is_empty() {
        return Err(OptError::DegeneratePath(
            "all paths degenerate after normalisation".into(),
        ));
    }

    // Validate config
    if config.blade_offset_mm < 0.0 {
        return Err(OptError::InvalidParameter(
            "blade_offset_mm must be non-negative".into(),
        ));
    }
    if config.overcut_mm < 0.0 {
        return Err(OptError::InvalidParameter(
            "overcut_mm must be non-negative".into(),
        ));
    }

    // Step 2: Blade offset
    for path in &mut paths {
        *path = blade_offset::apply_blade_offset(path, config.blade_offset_mm);
    }

    // Step 3: Corner smoothing
    for path in &mut paths {
        corner_smooth::smooth_corners(
            path,
            config.corner_angle_threshold_deg,
            config.corner_radius_mm,
        );
    }

    // Step 4: Overcut
    for path in &mut paths {
        overcut::inject_overcut(path, config.overcut_mm);
    }

    // Step 6: Perforation (before sequencing — modifies segments)
    if config.perforation_tab_length_mm > 0.0 && config.perforation_spacing_mm > 0.0 {
        for path in &mut paths {
            let perf_segments = perforation::generate_perforations(
                path,
                config.perforation_spacing_mm,
                config.perforation_tab_length_mm,
            );
            if !perf_segments.is_empty() {
                path.segments = perf_segments;
            }
        }
    }

    // Step 5: Sequencing (TSP)
    sequencer::sequence_paths(&mut paths);

    // Compute summary metrics
    let total_length_mm: f64 = paths.iter().map(CutPath::total_length).sum();
    // Rough estimate: 300 mm/s cutting speed
    let estimated_time_ms = ((total_length_mm / 300.0) * 1000.0).round() as u64;

    Ok(CutJob {
        paths,
        total_length_mm,
        estimated_time_ms,
    })
}

/// Group segments into connected paths by layer and endpoint connectivity.
fn group_segments_into_paths(input: &[CutSegment]) -> Vec<CutPath> {
    use std::collections::HashMap;

    // Group by layer first
    let mut by_layer: HashMap<u32, Vec<&CutSegment>> = HashMap::new();
    for seg in input {
        by_layer.entry(seg.layer).or_default().push(seg);
    }

    let mut result = Vec::new();

    for (layer, segs) in &by_layer {
        // Chain segments by endpoint connectivity
        let mut remaining: Vec<&CutSegment> = segs.to_vec();
        let mut chains: Vec<Vec<CutSegment>> = Vec::new();

        while !remaining.is_empty() {
            let mut chain: Vec<CutSegment> = Vec::new();
            let first = remaining.remove(0);
            let _start_pt = first.start;
            let mut end_pt = first.end;
            chain.push(first.clone());

            let mut changed = true;
            while changed {
                changed = false;
                if let Some(pos) = remaining.iter().position(|s| {
                    (s.start.x - end_pt.x).abs() < 1e-10
                        && (s.start.y - end_pt.y).abs() < 1e-10
                }) {
                    let next = remaining.remove(pos);
                    end_pt = next.end;
                    chain.push(next.clone());
                    changed = true;
                } else if let Some(pos) = remaining.iter().position(|s| {
                    (s.end.x - end_pt.x).abs() < 1e-10
                        && (s.end.y - end_pt.y).abs() < 1e-10
                }) {
                    let next = remaining.remove(pos);
                    // Reverse this segment to maintain direction
                    let mut reversed = next.clone();
                    reversed.start = next.end;
                    reversed.end = next.start;
                    end_pt = reversed.end;
                    chain.push(reversed);
                    changed = true;
                }
            }

            chains.push(chain);
        }

        for chain in chains {
            result.push(CutPath {
                segments: chain,
                layer: *layer,
                closed: false, // Will be determined by normalise step
            });
        }
    }

    result
}

/// Re-export engine version.
pub const fn version() -> &'static str {
    env!("CARGO_PKG_VERSION")
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::f64::consts::PI;

    fn pt(x: f64, y: f64) -> Point {
        Point::new(x, y)
    }

    fn seg(x1: f64, y1: f64, x2: f64, y2: f64) -> CutSegment {
        CutSegment {
            start: Point::new(x1, y1),
            end: Point::new(x2, y2),
            is_closed: false,
            layer: 0,
        }
    }

    #[test]
    fn version_returns_string() {
        let v = version();
        assert!(!v.is_empty());
    }

    #[test]
    fn default_config() {
        let c = TruePathConfig::default();
        assert!((c.blade_offset_mm - 0.25).abs() < 1e-10);
        assert!((c.overcut_mm - 0.5).abs() < 1e-10);
    }

    #[test]
    fn optimize_empty_input() {
        let result = optimize_path(&[], &TruePathConfig::default());
        assert!(result.is_err());
    }

    #[test]
    fn optimize_single_segment() {
        let input = vec![seg(0.0, 0.0, 10.0, 0.0)];
        let result = optimize_path(&input, &TruePathConfig::default());
        assert!(result.is_ok());
        let job = result.unwrap();
        assert_eq!(job.paths.len(), 1);
        assert!(job.total_length_mm > 0.0);
        assert!(job.estimated_time_ms > 0);
    }

    #[test]
    fn optimize_closed_square() {
        let input = vec![
            seg(0.0, 0.0, 10.0, 0.0),
            seg(10.0, 0.0, 10.0, 10.0),
            seg(10.0, 10.0, 0.0, 10.0),
            seg(0.0, 10.0, 0.0, 0.0),
        ];
        let result = optimize_path(&input, &TruePathConfig::default());
        assert!(result.is_ok());
        let job = result.unwrap();
        assert!(!job.paths.is_empty());
    }

    #[test]
    fn optimize_multiple_layers() {
        let input = vec![
            CutSegment {
                start: pt(0.0, 0.0),
                end: pt(10.0, 0.0),
                is_closed: false,
                layer: 0,
            },
            CutSegment {
                start: pt(0.0, 5.0),
                end: pt(10.0, 5.0),
                is_closed: false,
                layer: 1,
            },
        ];
        let result = optimize_path(&input, &TruePathConfig::default());
        assert!(result.is_ok());
        let job = result.unwrap();
        assert_eq!(job.paths.len(), 2);
    }

    #[test]
    fn optimize_removes_degenerate() {
        let input = vec![
            seg(0.0, 0.0, 0.0, 0.0), // zero-length
            seg(1.0, 1.0, 1.0, 1.0), // zero-length
        ];
        let result = optimize_path(&input, &TruePathConfig::default());
        assert!(result.is_err());
    }

    #[test]
    fn optimize_invalid_blade_offset() {
        let mut config = TruePathConfig::default();
        config.blade_offset_mm = -1.0;
        let input = vec![seg(0.0, 0.0, 10.0, 0.0)];
        let result = optimize_path(&input, &config);
        assert!(result.is_err());
    }

    #[test]
    fn optimize_invalid_overcut() {
        let mut config = TruePathConfig::default();
        config.overcut_mm = -1.0;
        let input = vec![seg(0.0, 0.0, 10.0, 0.0)];
        let result = optimize_path(&input, &config);
        assert!(result.is_err());
    }

    #[test]
    fn optimize_full_pipeline_triangle() {
        let input = vec![
            seg(0.0, 0.0, 10.0, 0.0),
            seg(10.0, 0.0, 5.0, 8.66),
            seg(5.0, 8.66, 0.0, 0.0),
        ];
        let config = TruePathConfig {
            blade_offset_mm: 0.25,
            overcut_mm: 0.5,
            corner_angle_threshold_deg: 30.0,
            corner_radius_mm: 0.5,
            perforation_tab_length_mm: 0.0,
            perforation_spacing_mm: 0.0,
        };
        let result = optimize_path(&input, &config);
        assert!(result.is_ok());
        let job = result.unwrap();
        assert_eq!(job.paths.len(), 1);
        // The path should still have a reasonable total length
        assert!(job.total_length_mm > 10.0);
    }

    #[test]
    fn optimize_hpgl2_export_roundtrip() {
        let input = vec![seg(0.0, 0.0, 10.0, 0.0), seg(10.0, 0.0, 10.0, 10.0)];
        let job = optimize_path(&input, &TruePathConfig::default()).unwrap();
        let hpgl = export::export_hpgl2(&job);
        assert!(hpgl.starts_with("IN;"));
        assert!(hpgl.ends_with("PU;"));
    }

    #[test]
    fn optimize_gpgl_export_roundtrip() {
        let input = vec![seg(0.0, 0.0, 10.0, 0.0)];
        let job = optimize_path(&input, &TruePathConfig::default()).unwrap();
        let gpgl = export::export_gpgl(&job);
        assert!(gpgl.starts_with("PA;\n"));
    }

    #[test]
    fn optimize_binary_export_roundtrip() {
        let input = vec![seg(0.0, 0.0, 10.0, 0.0)];
        let job = optimize_path(&input, &TruePathConfig::default()).unwrap();
        let bin = export::export_titan_binary(&job);
        assert_eq!(&bin[0..4], b"TTBD");
    }

    #[test]
    fn optimize_preserves_connectivity() {
        // Two connected segments forming an L-shape
        let input = vec![seg(0.0, 0.0, 10.0, 0.0), seg(10.0, 0.0, 10.0, 10.0)];
        let config = TruePathConfig {
            blade_offset_mm: 0.0,
            overcut_mm: 0.0,
            corner_angle_threshold_deg: 0.0, // no smoothing
            corner_radius_mm: 0.0,
            perforation_tab_length_mm: 0.0,
            perforation_spacing_mm: 0.0,
        };
        let job = optimize_path(&input, &config).unwrap();
        assert_eq!(job.paths.len(), 1);
        assert_eq!(job.paths[0].segments.len(), 2);
    }

    #[test]
    fn optimize_zero_blade_offset() {
        let input = vec![seg(0.0, 0.0, 10.0, 0.0)];
        let config = TruePathConfig {
            blade_offset_mm: 0.0,
            overcut_mm: 0.0,
            corner_angle_threshold_deg: 0.0,
            corner_radius_mm: 0.0,
            perforation_tab_length_mm: 0.0,
            perforation_spacing_mm: 0.0,
        };
        let job = optimize_path(&input, &config).unwrap();
        // With zero offset, path should be unchanged
        let p = &job.paths[0].segments[0];
        assert!((p.start.x).abs() < 1e-10);
        assert!((p.end.x - 10.0).abs() < 1e-10);
    }

    #[test]
    fn optimize_large_path_collection() {
        let mut input = Vec::new();
        for i in 0..20 {
            let x = (i as f64) * 5.0;
            input.push(seg(x, 0.0, x + 3.0, 0.0));
        }
        let job = optimize_path(&input, &TruePathConfig::default()).unwrap();
        // Should have paths (may be grouped)
        assert!(!job.paths.is_empty());
        assert!(job.total_length_mm > 0.0);
    }

    #[test]
    fn optimize_perforation_enabled() {
        let input = vec![seg(0.0, 0.0, 100.0, 0.0)];
        let config = TruePathConfig {
            blade_offset_mm: 0.0,
            overcut_mm: 0.0,
            corner_angle_threshold_deg: 0.0,
            corner_radius_mm: 0.0,
            perforation_tab_length_mm: 5.0,
            perforation_spacing_mm: 10.0,
        };
        let job = optimize_path(&input, &config).unwrap();
        // Perforation should split the long segment
        let total_segments: usize = job.paths.iter().map(|p| p.segments.len()).sum();
        assert!(total_segments > 1);
    }

    #[test]
    fn optimize_no_perforation_on_short_segments() {
        let input = vec![seg(0.0, 0.0, 5.0, 0.0)];
        let config = TruePathConfig {
            blade_offset_mm: 0.0,
            overcut_mm: 0.0,
            corner_angle_threshold_deg: 0.0,
            corner_radius_mm: 0.0,
            perforation_tab_length_mm: 5.0,
            perforation_spacing_mm: 10.0,
        };
        let job = optimize_path(&input, &config).unwrap();
        // Short segment should not be perforated
        assert_eq!(job.paths[0].segments.len(), 1);
    }

    #[test]
    fn optimize_closed_path_with_overcut() {
        let input = vec![
            seg(0.0, 0.0, 10.0, 0.0),
            seg(10.0, 0.0, 10.0, 10.0),
            seg(10.0, 10.0, 0.0, 10.0),
            seg(0.0, 10.0, 0.0, 0.0),
        ];
        let config = TruePathConfig {
            blade_offset_mm: 0.0,
            overcut_mm: 1.0,
            corner_angle_threshold_deg: 180.0, // disable smoothing
            corner_radius_mm: 0.0,
            perforation_tab_length_mm: 0.0,
            perforation_spacing_mm: 0.0,
        };
        let job = optimize_path(&input, &config).unwrap();
        // Path should be longer than 40mm due to overcut
        assert!(job.total_length_mm > 40.0);
    }

    #[test]
    fn optimize_sequencing_reduces_travel() {
        // Three paths: first starts near origin, others are far and in suboptimal order
        let input = vec![
            seg(0.0, 0.0, 5.0, 0.0),
            seg(100.0, 100.0, 105.0, 100.0),
            seg(10.0, 0.0, 15.0, 0.0),
        ];
        let config = TruePathConfig {
            blade_offset_mm: 0.0,
            overcut_mm: 0.0,
            corner_angle_threshold_deg: 0.0,
            corner_radius_mm: 0.0,
            perforation_tab_length_mm: 0.0,
            perforation_spacing_mm: 0.0,
        };
        let job = optimize_path(&input, &config).unwrap();
        if job.paths.len() >= 3 {
            // After sequencing, second path should be the nearby one (10,0) not the far one (100,100)
            let second_start = job.paths[1].segments.first().unwrap().start;
            assert!(
                second_start.x < 20.0,
                "expected nearby path second after sequencing, got {second_start:?}"
            );
        }
    }

    #[test]
    fn optimize_hpgl2_coordinates_scaled() {
        let input = vec![seg(0.0, 0.0, 1.0, 0.0)];
        let config = TruePathConfig {
            blade_offset_mm: 0.0,
            overcut_mm: 0.0,
            corner_angle_threshold_deg: 0.0,
            corner_radius_mm: 0.0,
            perforation_tab_length_mm: 0.0,
            perforation_spacing_mm: 0.0,
        };
        let job = optimize_path(&input, &config).unwrap();
        let hpgl = export::export_hpgl2(&job);
        // 1mm = 40 HPGL units
        assert!(hpgl.contains("40"));
    }

    #[test]
    fn optimize_many_segments_same_layer() {
        let mut input = Vec::new();
        // Create a chain of 10 connected segments
        for i in 0..10 {
            let x = i as f64;
            input.push(seg(x, 0.0, x + 1.0, 0.0));
        }
        let job = optimize_path(&input, &TruePathConfig::default()).unwrap();
        assert_eq!(job.paths.len(), 1);
    }

    #[test]
    fn optimize_closed_pentagon() {
        let n = 5;
        let r = 10.0;
        let input: Vec<CutSegment> = (0..n)
            .map(|i| {
                let a1 = 2.0 * PI * (i as f64) / (n as f64);
                let a2 = 2.0 * PI * ((i + 1) as f64) / (n as f64);
                CutSegment {
                    start: pt(r * a1.cos(), r * a1.sin()),
                    end: pt(r * a2.cos(), r * a2.sin()),
                    is_closed: false,
                    layer: 0,
                }
            })
            .collect();
        let job = optimize_path(&input, &TruePathConfig::default()).unwrap();
        assert!(!job.paths.is_empty());
        // Pentagon perimeter = 5 * 2r * sin(PI/5) ≈ 58.78
        assert!(job.total_length_mm > 40.0);
    }

    #[test]
    fn optimize_interleaved_layers() {
        let input = vec![
            CutSegment {
                start: pt(0.0, 0.0),
                end: pt(10.0, 0.0),
                is_closed: false,
                layer: 0,
            },
            CutSegment {
                start: pt(0.0, 5.0),
                end: pt(10.0, 5.0),
                is_closed: false,
                layer: 1,
            },
            CutSegment {
                start: pt(0.0, 10.0),
                end: pt(10.0, 10.0),
                is_closed: false,
                layer: 0,
            },
        ];
        let job = optimize_path(&input, &TruePathConfig::default()).unwrap();
        // Layer 0 should have 2 paths, layer 1 should have 1
        assert!(job.paths.len() >= 2);
    }
}
