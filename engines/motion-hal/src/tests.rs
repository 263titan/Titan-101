#[cfg(test)]
mod tests {
    use crate::gcode::GCodeDriver;
    use crate::hpgl::HpglDriver;
    use crate::{MachineDriver, PathSegment, PathSequence, Point2D};

    fn rect_sequence() -> PathSequence {
        PathSequence {
            tool_number: 1,
            velocity_mm_s: 100.0,
            pressure_grams: 80,
            segments: vec![
                PathSegment::MoveTo(Point2D { x: 0.0, y: 0.0 }),
                PathSegment::LineTo(Point2D { x: 10.0, y: 0.0 }),
                PathSegment::LineTo(Point2D { x: 10.0, y: 10.0 }),
                PathSegment::LineTo(Point2D { x: 0.0, y: 10.0 }),
                PathSegment::LineTo(Point2D { x: 0.0, y: 0.0 }),
            ],
        }
    }

    // ── HPGL Tests ─────────────────────────────────────────────────────────

    #[test]
    fn hpgl_initialize_header() {
        let driver = HpglDriver::default();
        let out = String::from_utf8(driver.translate_sequence(&rect_sequence()).unwrap()).unwrap();
        assert!(out.starts_with("IN;"), "HPGL must start with IN;");
    }

    #[test]
    fn hpgl_pen_select() {
        let driver = HpglDriver::default();
        let out = String::from_utf8(driver.translate_sequence(&rect_sequence()).unwrap()).unwrap();
        assert!(out.contains("SP1;"), "Must select tool_number=1 as SP1;");
    }

    #[test]
    fn hpgl_velocity_and_pressure() {
        let driver = HpglDriver::default();
        let out = String::from_utf8(driver.translate_sequence(&rect_sequence()).unwrap()).unwrap();
        // 100 mm/s → 10 cm/s → VS10;
        assert!(out.contains("VS10;"), "Velocity should be VS10;");
        assert!(out.contains("FS80;"), "Pressure should be FS80;");
    }

    #[test]
    fn hpgl_moveto_uses_pen_up() {
        let driver = HpglDriver::default();
        let out = String::from_utf8(driver.translate_sequence(&rect_sequence()).unwrap()).unwrap();
        // First segment: MoveTo(0,0) → PU0,0; (40 units/mm × 0 = 0)
        assert!(out.contains("PU0,0;"), "MoveTo must emit PU (pen up)");
    }

    #[test]
    fn hpgl_lineto_uses_pen_down() {
        let driver = HpglDriver::default();
        let out = String::from_utf8(driver.translate_sequence(&rect_sequence()).unwrap()).unwrap();
        // LineTo(10, 0) → PD400,0; (40 × 10 = 400)
        assert!(out.contains("PD400,0;"), "LineTo must emit PD (pen down)");
    }

    #[test]
    fn hpgl_arc_returns_error() {
        let driver = HpglDriver::default();
        let seq = PathSequence {
            tool_number: 1,
            velocity_mm_s: 50.0,
            pressure_grams: 0,
            segments: vec![PathSegment::ArcTo {
                center: Point2D { x: 5.0, y: 0.0 },
                end: Point2D { x: 10.0, y: 0.0 },
                clockwise: true,
            }],
        };
        let result = driver.translate_sequence(&seq);
        assert!(result.is_err(), "HPGL must return error for ArcTo");
    }

    #[test]
    fn hpgl_footer_returns_home_and_deselects_pen() {
        let driver = HpglDriver::default();
        let out = String::from_utf8(driver.translate_sequence(&rect_sequence()).unwrap()).unwrap();
        assert!(out.ends_with("PU0,0;SP0;"), "HPGL must end with PU0,0;SP0;");
    }

    // ── G-Code Tests ───────────────────────────────────────────────────────

    #[test]
    fn gcode_metric_and_absolute_preamble() {
        let driver = GCodeDriver::default();
        let out = String::from_utf8(driver.translate_sequence(&rect_sequence()).unwrap()).unwrap();
        assert!(out.contains("G21"), "G-Code must declare metric units");
        assert!(
            out.contains("G90"),
            "G-Code must declare absolute positioning"
        );
    }

    #[test]
    fn gcode_moveto_uses_g0() {
        let driver = GCodeDriver::default();
        let out = String::from_utf8(driver.translate_sequence(&rect_sequence()).unwrap()).unwrap();
        // MoveTo(0,0) → G0 X0.000 Y0.000
        assert!(out.contains("G0 X0.000 Y0.000"), "MoveTo must emit G0");
    }

    #[test]
    fn gcode_lineto_uses_g1_with_feedrate() {
        let driver = GCodeDriver::default();
        let out = String::from_utf8(driver.translate_sequence(&rect_sequence()).unwrap()).unwrap();
        // velocity_mm_s=100 → feedrate=6000 mm/min
        assert!(
            out.contains("F6000"),
            "G1 feedrate must be 6000 mm/min for 100 mm/s"
        );
        assert!(
            out.contains("G1 X10.000 Y0.000"),
            "LineTo must emit G1 with correct coords"
        );
    }

    #[test]
    fn gcode_arc_uses_g2_for_clockwise() {
        let driver = GCodeDriver::default();
        let seq = PathSequence {
            tool_number: 1,
            velocity_mm_s: 50.0,
            pressure_grams: 0,
            segments: vec![
                PathSegment::MoveTo(Point2D { x: 0.0, y: 0.0 }),
                PathSegment::ArcTo {
                    center: Point2D { x: 5.0, y: 0.0 },
                    end: Point2D { x: 10.0, y: 0.0 },
                    clockwise: true,
                },
            ],
        };
        let out = String::from_utf8(driver.translate_sequence(&seq).unwrap()).unwrap();
        assert!(out.contains("G2"), "Clockwise arc must emit G2");
    }

    #[test]
    fn gcode_arc_uses_g3_for_counter_clockwise() {
        let driver = GCodeDriver::default();
        let seq = PathSequence {
            tool_number: 1,
            velocity_mm_s: 50.0,
            pressure_grams: 0,
            segments: vec![
                PathSegment::MoveTo(Point2D { x: 0.0, y: 0.0 }),
                PathSegment::ArcTo {
                    center: Point2D { x: 5.0, y: 0.0 },
                    end: Point2D { x: 10.0, y: 0.0 },
                    clockwise: false,
                },
            ],
        };
        let out = String::from_utf8(driver.translate_sequence(&seq).unwrap()).unwrap();
        assert!(out.contains("G3"), "Counter-clockwise arc must emit G3");
    }

    #[test]
    fn gcode_ends_with_program_end() {
        let driver = GCodeDriver::default();
        let out = String::from_utf8(driver.translate_sequence(&rect_sequence()).unwrap()).unwrap();
        assert!(
            out.contains("M30"),
            "G-Code must end with M30 (program end)"
        );
    }
}
