use crate::{MachineDriver, MotionError, PathSegment, PathSequence};

pub struct HpglDriver {
    pub units_per_mm: f64, // Standard HPGL uses 40 units per mm (0.025mm resolution)
}

impl Default for HpglDriver {
    fn default() -> Self {
        Self { units_per_mm: 40.0 }
    }
}

impl MachineDriver for HpglDriver {
    fn name(&self) -> &'static str {
        "Standard HPGL"
    }

    fn translate_sequence(&self, sequence: &PathSequence) -> Result<Vec<u8>, MotionError> {
        let mut hpgl = String::from("IN;"); // Initialize

        // Set tool/pen selection
        hpgl.push_str(&format!("SP{};", sequence.tool_number));

        // Set velocity if specified (cm/s in HPGL)
        if sequence.velocity_mm_s > 0.0 {
            let speed_cm_s = (sequence.velocity_mm_s / 10.0).round() as u32;
            hpgl.push_str(&format!("VS{};", speed_cm_s));
        }

        // Set force/pressure if supported
        if sequence.pressure_grams > 0 {
            hpgl.push_str(&format!("FS{};", sequence.pressure_grams));
        }

        for segment in &sequence.segments {
            match segment {
                PathSegment::MoveTo(pt) => {
                    let x = (pt.x * self.units_per_mm).round() as i64;
                    let y = (pt.y * self.units_per_mm).round() as i64;
                    hpgl.push_str(&format!("PU{},{};", x, y));
                }
                PathSegment::LineTo(pt) => {
                    let x = (pt.x * self.units_per_mm).round() as i64;
                    let y = (pt.y * self.units_per_mm).round() as i64;
                    hpgl.push_str(&format!("PD{},{};", x, y));
                }
                PathSegment::ArcTo { .. } => {
                    return Err(MotionError::UnsupportedSegment(
                        "Arcs must be linearized for basic HPGL",
                    ));
                }
            }
        }

        // Return to home position and unselect pen
        hpgl.push_str("PU0,0;SP0;");
        Ok(hpgl.into_bytes())
    }
}
