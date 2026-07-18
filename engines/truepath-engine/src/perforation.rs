use crate::types::{CutPath, CutSegment, Point};

/// Generate perforation cut segments for long straight segments.
///
/// For segments longer than `spacing_mm + tab_length_mm`, generates a pattern
/// of cut-tab-cut: cut `tab_length_mm`, skip `spacing_mm`, repeat.
/// This produces tear-off perforated cuts.
#[must_use]
pub fn generate_perforations(
    path: &CutPath,
    spacing_mm: f64,
    tab_length_mm: f64,
) -> Vec<CutSegment> {
    let mut result: Vec<CutSegment> = Vec::new();
    let min_len = spacing_mm + tab_length_mm;

    for seg in &path.segments {
        let len = seg.length();
        if len < min_len {
            result.push(seg.clone());
            continue;
        }

        let dx = seg.end.x - seg.start.x;
        let dy = seg.end.y - seg.start.y;
        let dir_x = dx / len;
        let dir_y = dy / len;

        let mut pos = 0.0;
        let mut cutting = true;

        while pos < len {
            let segment_end = if cutting {
                (pos + tab_length_mm).min(len)
            } else {
                (pos + spacing_mm).min(len)
            };

            if cutting {
                let start = Point::new(
                    seg.start.x + dir_x * pos,
                    seg.start.y + dir_y * pos,
                );
                let end = Point::new(
                    seg.start.x + dir_x * segment_end,
                    seg.start.y + dir_y * segment_end,
                );
                result.push(CutSegment {
                    start,
                    end,
                    is_closed: false,
                    layer: seg.layer,
                });
            }

            pos = segment_end;
            cutting = !cutting;
        }
    }

    result
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::types::Point;

    fn seg(x1: f64, y1: f64, x2: f64, y2: f64) -> CutSegment {
        CutSegment {
            start: Point::new(x1, y1),
            end: Point::new(x2, y2),
            is_closed: false,
            layer: 0,
        }
    }

    #[test]
    fn short_segment_unchanged() {
        let path = CutPath {
            segments: vec![seg(0.0, 0.0, 5.0, 0.0)],
            layer: 0,
            closed: false,
        };
        let perf = generate_perforations(&path, 10.0, 5.0);
        assert_eq!(perf.len(), 1);
        assert_eq!(perf[0].start, Point::new(0.0, 0.0));
        assert_eq!(perf[0].end, Point::new(5.0, 0.0));
    }

    #[test]
    fn long_segment_produces_perforations() {
        let path = CutPath {
            segments: vec![seg(0.0, 0.0, 50.0, 0.0)],
            layer: 0,
            closed: false,
        };
        let perf = generate_perforations(&path, 10.0, 5.0);
        // Should produce multiple cut segments
        assert!(perf.len() > 1);
        // Total cut length should be less than original
        let total: f64 = perf.iter().map(|s| s.length()).sum();
        assert!(total < 50.0);
    }

    #[test]
    fn perforation_pattern_correct() {
        let path = CutPath {
            segments: vec![seg(0.0, 0.0, 30.0, 0.0)],
            layer: 0,
            closed: false,
        };
        let perf = generate_perforations(&path, 10.0, 5.0);
        // 30mm segment: cut 5 (0-5), skip 10 (5-15), cut 5 (15-20), skip 10 (20-30) = 2 cuts
        assert_eq!(perf.len(), 2);
        // Each cut should be ~5mm
        for cut in &perf {
            assert!((cut.length() - 5.0).abs() < 0.01);
        }
    }

    #[test]
    fn perforation_preserves_layer() {
        let path = CutPath {
            segments: vec![CutSegment {
                start: Point::new(0.0, 0.0),
                end: Point::new(50.0, 0.0),
                is_closed: false,
                layer: 3,
            }],
            layer: 3,
            closed: false,
        };
        let perf = generate_perforations(&path, 10.0, 5.0);
        for cut in &perf {
            assert_eq!(cut.layer, 3);
        }
    }

    #[test]
    fn empty_path() {
        let path = CutPath {
            segments: vec![],
            layer: 0,
            closed: false,
        };
        let perf = generate_perforations(&path, 10.0, 5.0);
        assert!(perf.is_empty());
    }

    #[test]
    fn diagonal_segment() {
        let path = CutPath {
            segments: vec![seg(0.0, 0.0, 30.0, 40.0)], // length = 50
            layer: 0,
            closed: false,
        };
        let perf = generate_perforations(&path, 10.0, 5.0);
        assert!(perf.len() > 1);
    }
}
