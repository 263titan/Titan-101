use crate::{MachineDriver, MotionError, PathSegment, PathSequence};

pub struct GCodeDriver {
    pub z_up_mm: f64,
    pub z_down_mm: f64,
}

impl Default for GCodeDriver {
    fn default() -> Self {
        Self {
            z_up_mm: 5.0,
            z_down_mm: 0.0,
        }
    }
}

impl MachineDriver for GCodeDriver {
    fn name(&self) -> &'static str {
        "Standard G-Code"
    }

    fn translate_sequence(&self, sequence: &PathSequence) -> Result<Vec<u8>, MotionError> {
        let mut gcode = String::from("G21 ; Millimeter units\nG90 ; Absolute positioning\n");
        let feedrate = (sequence.velocity_mm_s * 60.0).round() as u32; // mm/min

        // Initial pen up
        gcode.push_str(&format!("G0 Z{:.3}\n", self.z_up_mm));

        for segment in &sequence.segments {
            match segment {
                PathSegment::MoveTo(pt) => {
                    gcode.push_str(&format!("G0 Z{:.3}\n", self.z_up_mm));
                    gcode.push_str(&format!("G0 X{:.3} Y{:.3}\n", pt.x, pt.y));
                }
                PathSegment::LineTo(pt) => {
                    gcode.push_str(&format!("G1 Z{:.3} F{}\n", self.z_down_mm, feedrate));
                    gcode.push_str(&format!("G1 X{:.3} Y{:.3} F{}\n", pt.x, pt.y, feedrate));
                }
                PathSegment::ArcTo {
                    center,
                    end,
                    clockwise,
                } => {
                    let cmd = if *clockwise { "G2" } else { "G3" };
                    let i = center.x;
                    let j = center.y;
                    gcode.push_str(&format!(
                        "{} X{:.3} Y{:.3} I{:.3} J{:.3} F{}\n",
                        cmd, end.x, end.y, i, j, feedrate
                    ));
                }
            }
        }

        // Final safe retract
        gcode.push_str(&format!("G0 Z{:.3}\n", self.z_up_mm));
        gcode.push_str("M30 ; Program end\n");

        Ok(gcode.into_bytes())
    }
}
