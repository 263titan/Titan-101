use crate::types::{CutJob, Point};

/// Coordinate scale factor: 1 mm = 40 units in HPGL/2.
const HPGL_SCALE: f64 = 40.0;

/// Export a cut job as HPGL/2 format — the industry standard for cutters.
///
/// Commands: `PU` (pen up / move), `PD` (pen down / cut), `PA` (plot absolute).
/// Coordinates are in 0.01mm (1/40 inch).
#[must_use]
pub fn export_hpgl2(job: &CutJob) -> String {
    let mut out = String::with_capacity(1024);
    out.push_str("IN;");

    for path in &job.paths {
        if path.segments.is_empty() {
            continue;
        }
        // Pen up to start
        let first = &path.segments[0].start;
        let sx = (first.x * HPGL_SCALE).round() as i64;
        let sy = (first.y * HPGL_SCALE).round() as i64;
        out.push_str(&format!("PU{sx},{sy};"));

        // Pen down and cut each segment
        for seg in &path.segments {
            let ex = (seg.end.x * HPGL_SCALE).round() as i64;
            let ey = (seg.end.y * HPGL_SCALE).round() as i64;
            out.push_str(&format!("PD{ex},{ey};"));
        }

        // Pen up at end
        if let Some(last) = path.segments.last() {
            let ex = (last.end.x * HPGL_SCALE).round() as i64;
            let ey = (last.end.y * HPGL_SCALE).round() as i64;
            out.push_str(&format!("PU{ex},{ey};"));
        }
    }

    out.push_str("PU;");
    out
}

/// Export a cut job as GPGL (Mimaki format).
///
/// Commands: `PA` (plot absolute), `PD` (pen down), `PU` (pen up).
#[must_use]
pub fn export_gpgl(job: &CutJob) -> String {
    let mut out = String::with_capacity(1024);
    out.push_str("PA;\n");

    for path in &job.paths {
        if path.segments.is_empty() {
            continue;
        }
        // Move to start
        let first = &path.segments[0].start;
        let sx = (first.x * HPGL_SCALE).round() as i64;
        let sy = (first.y * HPGL_SCALE).round() as i64;
        out.push_str(&format!("PU{sx},{sy};\n"));

        // Pen down
        out.push_str("PD;\n");
        for seg in &path.segments {
            let ex = (seg.end.x * HPGL_SCALE).round() as i64;
            let ey = (seg.end.y * HPGL_SCALE).round() as i64;
            out.push_str(&format!("PA{ex},{ey};\n"));
        }

        // Pen up
        out.push_str("PU;\n");
    }

    out
}

/// Export a cut job as a simple binary format.
///
/// Format: header "TTBD" + version u32 LE + path count u32 LE +
/// for each path: point count u32 LE + points (x: f64 LE, y: f64 LE pairs).
#[must_use]
pub fn export_titan_binary(job: &CutJob) -> Vec<u8> {
    let mut out: Vec<u8> = Vec::with_capacity(256);

    // Header
    out.extend_from_slice(b"TTBD");
    // Version = 1
    out.extend_from_slice(&1u32.to_le_bytes());
    // Path count
    out.extend_from_slice(&(job.paths.len() as u32).to_le_bytes());

    for path in &job.paths {
        // Collect unique points: start of first segment + end of each segment
        let mut points: Vec<Point> = Vec::new();
        if let Some(first) = path.segments.first() {
            points.push(first.start);
        }
        for seg in &path.segments {
            points.push(seg.end);
        }

        out.extend_from_slice(&(points.len() as u32).to_le_bytes());
        for pt in &points {
            out.extend_from_slice(&pt.x.to_le_bytes());
            out.extend_from_slice(&pt.y.to_le_bytes());
        }
    }

    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::types::{CutPath, CutSegment};

    fn make_job() -> CutJob {
        CutJob {
            paths: vec![CutPath {
                segments: vec![
                    CutSegment {
                        start: Point::new(0.0, 0.0),
                        end: Point::new(10.0, 0.0),
                        is_closed: false,
                        layer: 0,
                    },
                    CutSegment {
                        start: Point::new(10.0, 0.0),
                        end: Point::new(10.0, 10.0),
                        is_closed: false,
                        layer: 0,
                    },
                ],
                layer: 0,
                closed: false,
            }],
            total_length_mm: 20.0,
            estimated_time_ms: 1000,
        }
    }

    #[test]
    fn hpgl2_starts_with_in() {
        let job = make_job();
        let hpgl = export_hpgl2(&job);
        assert!(hpgl.starts_with("IN;"));
    }

    #[test]
    fn hpgl2_ends_with_pu() {
        let job = make_job();
        let hpgl = export_hpgl2(&job);
        assert!(hpgl.ends_with("PU;"));
    }

    #[test]
    fn hpgl2_contains_pu_pd() {
        let job = make_job();
        let hpgl = export_hpgl2(&job);
        assert!(hpgl.contains("PU"));
        assert!(hpgl.contains("PD"));
    }

    #[test]
    fn hpgl2_empty_job() {
        let job = CutJob {
            paths: vec![],
            total_length_mm: 0.0,
            estimated_time_ms: 0,
        };
        let hpgl = export_hpgl2(&job);
        assert_eq!(hpgl, "IN;PU;");
    }

    #[test]
    fn gpgl_starts_with_pa() {
        let job = make_job();
        let gpgl = export_gpgl(&job);
        assert!(gpgl.starts_with("PA;\n"));
    }

    #[test]
    fn gpgl_contains_pd_pu() {
        let job = make_job();
        let gpgl = export_gpgl(&job);
        assert!(gpgl.contains("PD;\n"));
        assert!(gpgl.contains("PU;\n"));
    }

    #[test]
    fn binary_header_correct() {
        let job = make_job();
        let bin = export_titan_binary(&job);
        assert_eq!(&bin[0..4], b"TTBD");
        assert_eq!(&bin[4..8], &1u32.to_le_bytes());
        assert_eq!(&bin[8..12], &1u32.to_le_bytes()); // 1 path
    }

    #[test]
    fn binary_point_count() {
        let job = make_job();
        let bin = export_titan_binary(&job);
        // After header (12 bytes), first u32 = point count (3 points: start + 2 ends)
        let point_count = u32::from_le_bytes(bin[12..16].try_into().unwrap());
        assert_eq!(point_count, 3);
    }

    #[test]
    fn binary_empty_job() {
        let job = CutJob {
            paths: vec![],
            total_length_mm: 0.0,
            estimated_time_ms: 0,
        };
        let bin = export_titan_binary(&job);
        assert_eq!(&bin[0..4], b"TTBD");
        assert_eq!(&bin[8..12], &0u32.to_le_bytes()); // 0 paths
    }

    #[test]
    fn binary_multiple_paths() {
        let job = CutJob {
            paths: vec![
                CutPath {
                    segments: vec![CutSegment {
                        start: Point::new(0.0, 0.0),
                        end: Point::new(1.0, 1.0),
                        is_closed: false,
                        layer: 0,
                    }],
                    layer: 0,
                    closed: false,
                },
                CutPath {
                    segments: vec![CutSegment {
                        start: Point::new(5.0, 5.0),
                        end: Point::new(6.0, 6.0),
                        is_closed: false,
                        layer: 0,
                    }],
                    layer: 0,
                    closed: false,
                },
            ],
            total_length_mm: 2.8,
            estimated_time_ms: 500,
        };
        let bin = export_titan_binary(&job);
        let path_count = u32::from_le_bytes(bin[8..12].try_into().unwrap());
        assert_eq!(path_count, 2);
    }
}
