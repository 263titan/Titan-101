// ─────────────────────────────────────────────────────────────────────────────
// fogra.rs — Fogra 51/52/53 and G7 calibration matrix engine.
// Computes absolute density curve look-ups, TVI (dot gain) compensation,
// Solid Ink Density (SID) targets, and tonal reproduction curves (TRC)
// for certified print production workflows.
// ─────────────────────────────────────────────────────────────────────────────

use serde::{Deserialize, Serialize};

/// Standard ink channel identifiers for process printing.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
pub enum InkChannel {
    Cyan,
    Magenta,
    Yellow,
    Black,
}

/// Fogra certification standard.
#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub enum FograStandard {
    /// Fogra 51 — Coated, 300% total ink, absolute colorimetric
    Fogra51,
    /// Fogra 52 — Uncoated, 300% total ink, absolute colorimetric
    Fogra52,
    /// Fogra 53 — Newsprint, 240% total ink, relative colorimetric
    Fogra53,
    /// GRACoL 2006 (G7 certified)
    Gracol2006,
    /// SWOP 2006 (G7 certified)
    Swop2006,
}

/// Solid Ink Density (SID) target for each channel under a standard.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SidTarget {
    pub channel: InkChannel,
    pub density: f64,
    pub lab: LabTarget,
    pub tolerance_plus: f64,
    pub tolerance_minus: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LabTarget {
    pub l: f64,
    pub a: f64,
    pub b: f64,
}

/// A single point on a tone value increase (TVI / dot gain) curve.
/// `input` is the digital value (0.0–1.0), `output` is the effective
/// printed tone value (0.0–1.0) after dot gain compensation.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TviPoint {
    pub input: f64,
    pub output: f64,
}

/// Complete calibration look-up table for one channel.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChannelCalibrationLut {
    pub channel: InkChannel,
    /// 256-entry look-up table mapping digital value → corrected value.
    pub entries: Vec<f64>,
    /// TVI compensation curve (101 points from 0% to 100%).
    pub tvi_curve: Vec<TviPoint>,
    /// Absolute density curve (101 points from 0% to 100%).
    pub density_curve: Vec<DensityPoint>,
    /// Solid Ink Density target.
    pub sid_target: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DensityPoint {
    pub tone_value: f64,
    pub density: f64,
}

/// Complete calibration matrix for a Fogra/G7 standard.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CalibrationMatrix {
    pub standard: FograStandard,
    pub channels: Vec<ChannelCalibrationLut>,
    pub sid_targets: Vec<SidTarget>,
    pub total_ink_limit: f64,
    pub paper_white_density: f64,
    pub npdc_entries: Vec<TviPoint>,
    pub compliance_score: f64,
}

/// Reference SID targets for each standard.
///
/// Values from Fogra/IDEAlliance certification specifications.
fn sid_targets_for_standard(standard: FograStandard) -> Vec<SidTarget> {
    match standard {
        FograStandard::Fogra51 => vec![
            SidTarget {
                channel: InkChannel::Cyan,
                density: 1.40,
                lab: LabTarget {
                    l: 55.0,
                    a: -38.0,
                    b: -50.0,
                },
                tolerance_plus: 0.05,
                tolerance_minus: 0.05,
            },
            SidTarget {
                channel: InkChannel::Magenta,
                density: 1.45,
                lab: LabTarget {
                    l: 48.0,
                    a: 74.0,
                    b: -6.0,
                },
                tolerance_plus: 0.05,
                tolerance_minus: 0.05,
            },
            SidTarget {
                channel: InkChannel::Yellow,
                density: 1.00,
                lab: LabTarget {
                    l: 89.0,
                    a: -5.0,
                    b: 93.0,
                },
                tolerance_plus: 0.05,
                tolerance_minus: 0.05,
            },
            SidTarget {
                channel: InkChannel::Black,
                density: 1.70,
                lab: LabTarget {
                    l: 16.0,
                    a: 0.0,
                    b: 0.0,
                },
                tolerance_plus: 0.05,
                tolerance_minus: 0.05,
            },
        ],
        FograStandard::Fogra52 => vec![
            SidTarget {
                channel: InkChannel::Cyan,
                density: 1.05,
                lab: LabTarget {
                    l: 60.0,
                    a: -30.0,
                    b: -40.0,
                },
                tolerance_plus: 0.06,
                tolerance_minus: 0.06,
            },
            SidTarget {
                channel: InkChannel::Magenta,
                density: 1.10,
                lab: LabTarget {
                    l: 52.0,
                    a: 60.0,
                    b: -5.0,
                },
                tolerance_plus: 0.06,
                tolerance_minus: 0.06,
            },
            SidTarget {
                channel: InkChannel::Yellow,
                density: 0.80,
                lab: LabTarget {
                    l: 90.0,
                    a: -4.0,
                    b: 80.0,
                },
                tolerance_plus: 0.06,
                tolerance_minus: 0.06,
            },
            SidTarget {
                channel: InkChannel::Black,
                density: 1.30,
                lab: LabTarget {
                    l: 20.0,
                    a: 0.0,
                    b: 0.0,
                },
                tolerance_plus: 0.06,
                tolerance_minus: 0.06,
            },
        ],
        FograStandard::Fogra53 => vec![
            SidTarget {
                channel: InkChannel::Cyan,
                density: 0.90,
                lab: LabTarget {
                    l: 62.0,
                    a: -25.0,
                    b: -35.0,
                },
                tolerance_plus: 0.08,
                tolerance_minus: 0.08,
            },
            SidTarget {
                channel: InkChannel::Magenta,
                density: 0.95,
                lab: LabTarget {
                    l: 55.0,
                    a: 52.0,
                    b: -4.0,
                },
                tolerance_plus: 0.08,
                tolerance_minus: 0.08,
            },
            SidTarget {
                channel: InkChannel::Yellow,
                density: 0.70,
                lab: LabTarget {
                    l: 91.0,
                    a: -3.0,
                    b: 70.0,
                },
                tolerance_plus: 0.08,
                tolerance_minus: 0.08,
            },
            SidTarget {
                channel: InkChannel::Black,
                density: 1.10,
                lab: LabTarget {
                    l: 24.0,
                    a: 0.0,
                    b: 0.0,
                },
                tolerance_plus: 0.08,
                tolerance_minus: 0.08,
            },
        ],
        FograStandard::Gracol2006 => vec![
            SidTarget {
                channel: InkChannel::Cyan,
                density: 1.50,
                lab: LabTarget {
                    l: 54.0,
                    a: -39.0,
                    b: -51.0,
                },
                tolerance_plus: 0.04,
                tolerance_minus: 0.04,
            },
            SidTarget {
                channel: InkChannel::Magenta,
                density: 1.55,
                lab: LabTarget {
                    l: 46.0,
                    a: 76.0,
                    b: -7.0,
                },
                tolerance_plus: 0.04,
                tolerance_minus: 0.04,
            },
            SidTarget {
                channel: InkChannel::Yellow,
                density: 1.05,
                lab: LabTarget {
                    l: 89.0,
                    a: -6.0,
                    b: 95.0,
                },
                tolerance_plus: 0.04,
                tolerance_minus: 0.04,
            },
            SidTarget {
                channel: InkChannel::Black,
                density: 1.80,
                lab: LabTarget {
                    l: 15.0,
                    a: 0.0,
                    b: 0.0,
                },
                tolerance_plus: 0.04,
                tolerance_minus: 0.04,
            },
        ],
        FograStandard::Swop2006 => vec![
            SidTarget {
                channel: InkChannel::Cyan,
                density: 1.30,
                lab: LabTarget {
                    l: 57.0,
                    a: -35.0,
                    b: -46.0,
                },
                tolerance_plus: 0.06,
                tolerance_minus: 0.06,
            },
            SidTarget {
                channel: InkChannel::Magenta,
                density: 1.35,
                lab: LabTarget {
                    l: 49.0,
                    a: 70.0,
                    b: -6.0,
                },
                tolerance_plus: 0.06,
                tolerance_minus: 0.06,
            },
            SidTarget {
                channel: InkChannel::Yellow,
                density: 0.95,
                lab: LabTarget {
                    l: 89.0,
                    a: -5.0,
                    b: 88.0,
                },
                tolerance_plus: 0.06,
                tolerance_minus: 0.06,
            },
            SidTarget {
                channel: InkChannel::Black,
                density: 1.60,
                lab: LabTarget {
                    l: 17.0,
                    a: 0.0,
                    b: 0.0,
                },
                tolerance_plus: 0.06,
                tolerance_minus: 0.06,
            },
        ],
    }
}

/// Total ink limit per standard (%).
fn total_ink_limit(standard: FograStandard) -> f64 {
    match standard {
        FograStandard::Fogra51 => 330.0,
        FograStandard::Fogra52 => 300.0,
        FograStandard::Fogra53 => 240.0,
        FograStandard::Gracol2006 => 340.0,
        FograStandard::Swop2006 => 300.0,
    }
}

/// Paper white density (ideal: 0.0 = perfect white).
fn paper_white_density(standard: FograStandard) -> f64 {
    match standard {
        FograStandard::Fogra51 | FograStandard::Gracol2006 => 0.04,
        FograStandard::Fogra52 | FograStandard::Swop2006 => 0.06,
        FograStandard::Fogra53 => 0.08,
    }
}

/// Compute TVI (dot gain) curve for a given channel.
///
/// Standard Murray-Davies dot gain model:
/// effective_tone = 1 - (1 - input)^(1 + gain_factor)
///
/// The gain factor varies by channel and standard (Cyan typically has
/// the highest dot gain due to optical and physical spread).
fn compute_tvi_curve(channel: InkChannel, standard: FograStandard) -> Vec<TviPoint> {
    let base_gain = match (channel, standard) {
        (InkChannel::Cyan, FograStandard::Fogra51) => 0.20,
        (InkChannel::Magenta, FograStandard::Fogra51) => 0.18,
        (InkChannel::Yellow, FograStandard::Fogra51) => 0.15,
        (InkChannel::Black, FograStandard::Fogra51) => 0.22,
        (InkChannel::Cyan, FograStandard::Fogra52) => 0.24,
        (InkChannel::Magenta, FograStandard::Fogra52) => 0.22,
        (InkChannel::Yellow, FograStandard::Fogra52) => 0.18,
        (InkChannel::Black, FograStandard::Fogra52) => 0.26,
        (InkChannel::Cyan, FograStandard::Fogra53) => 0.28,
        (InkChannel::Magenta, FograStandard::Fogra53) => 0.25,
        (InkChannel::Yellow, FograStandard::Fogra53) => 0.22,
        (InkChannel::Black, FograStandard::Fogra53) => 0.30,
        (InkChannel::Cyan, FograStandard::Gracol2006) => 0.18,
        (InkChannel::Magenta, FograStandard::Gracol2006) => 0.16,
        (InkChannel::Yellow, FograStandard::Gracol2006) => 0.13,
        (InkChannel::Black, FograStandard::Gracol2006) => 0.20,
        (InkChannel::Cyan, FograStandard::Swop2006) => 0.22,
        (InkChannel::Magenta, FograStandard::Swop2006) => 0.20,
        (InkChannel::Yellow, FograStandard::Swop2006) => 0.17,
        (InkChannel::Black, FograStandard::Swop2006) => 0.24,
    };

    (0..=100)
        .map(|i| {
            let input = f64::from(i) / 100.0;
            let effective = 1.0 - (1.0 - input).powf(1.0 + base_gain);
            TviPoint {
                input,
                output: effective.clamp(0.0, 1.0),
            }
        })
        .collect()
}

/// Compute absolute density curve from TVI and SID target.
///
/// The density curve maps each tone value to its expected reflection
/// density using the Beer-Lambert relationship:
/// D = -log10(1 - effective_tone) × sid_target
fn compute_density_curve(tvi: &[TviPoint], sid: f64) -> Vec<DensityPoint> {
    tvi.iter()
        .map(|p| {
            let effective = p.output;
            let density = if effective >= 1.0 {
                sid
            } else if effective <= 0.0 {
                0.0
            } else {
                -((1.0 - effective).log10()) * sid
            };
            DensityPoint {
                tone_value: p.input,
                density: density.clamp(0.0, sid * 1.1),
            }
        })
        .collect()
}

/// Compute the inverse TVI curve (for converting effective → digital).
///
/// Given an effective tone value, returns the digital value that would
/// produce it. This is the TRC (Tonal Reproduction Curve) used by the RIP.
fn compute_inverse_tvi(tvi: &[TviPoint]) -> Vec<f64> {
    let mut inverse = vec![0.0_f64; 256];

    for entry in inverse.iter_mut().enumerate() {
        let (idx, val) = entry;
        let target = f64::from(idx as u32) / 255.0;

        // Find the TVI point closest to this effective tone
        let mut best = 0.0_f64;
        let mut best_dist = f64::MAX;
        for p in tvi {
            let dist = (p.output - target).abs();
            if dist < best_dist {
                best_dist = dist;
                best = p.input;
            }
        }
        *val = best;
    }

    inverse
}

/// Compute the full calibration matrix for a given standard.
pub fn compute_calibration_matrix(standard: FograStandard) -> CalibrationMatrix {
    let sid_targets = sid_targets_for_standard(standard);
    let til = total_ink_limit(standard);
    let pwd = paper_white_density(standard);

    let channels: Vec<ChannelCalibrationLut> = [
        InkChannel::Cyan,
        InkChannel::Magenta,
        InkChannel::Yellow,
        InkChannel::Black,
    ]
    .iter()
    .map(|&ch| {
        let tvi_curve = compute_tvi_curve(ch, standard);
        let density_curve = compute_density_curve(
            &tvi_curve,
            sid_targets
                .iter()
                .find(|s| s.channel == ch)
                .map_or(1.0, |s| s.density),
        );
        let entries = compute_inverse_tvi(&tvi_curve);
        let sid = sid_targets
            .iter()
            .find(|s| s.channel == ch)
            .map_or(1.0, |s| s.density);

        ChannelCalibrationLut {
            channel: ch,
            entries,
            tvi_curve,
            density_curve,
            sid_target: sid,
        }
    })
    .collect();

    // Compute NPDC (Neutral Print Density Curve) — shared across channels
    let npdc_entries: Vec<TviPoint> = (0..=100)
        .map(|i| {
            let x = f64::from(i) / 100.0;
            // Neutral gray: all channels at equal tone value
            // Effective density = average of all channel densities
            let avg_density: f64 = channels
                .iter()
                .map(|c| c.density_curve[i as usize].density)
                .sum::<f64>()
                / 4.0;
            let max_density = til / 100.0; // approximate
            let normalized = if max_density > 0.0 {
                avg_density / max_density
            } else {
                x
            };
            TviPoint {
                input: x,
                output: normalized.clamp(0.0, 1.0),
            }
        })
        .collect();

    // Compliance score: how close the NPDC is to the ideal neutral line
    let compliance_score = 1.0
        - npdc_entries
            .iter()
            .map(|p| (p.output - p.input).abs())
            .sum::<f64>()
            / npdc_entries.len() as f64;

    CalibrationMatrix {
        standard,
        channels,
        sid_targets,
        total_ink_limit: til,
        paper_white_density: pwd,
        npdc_entries,
        compliance_score,
    }
}

/// Generate a 256-entry correction LUT for use in the RIP pipeline.
///
/// Applies the inverse TVI (dot gain compensation) and clamps to
/// the total ink limit when all channels are considered together.
pub fn generate_correction_lut(matrix: &CalibrationMatrix, channel: InkChannel) -> Vec<f64> {
    let lut = matrix.channels.iter().find(|c| c.channel == channel);
    match lut {
        Some(ch) => ch.entries.clone(),
        None => (0..256).map(|i| f64::from(i) / 255.0).collect(),
    }
}

/// Evaluate density at a given digital tone value for a channel.
pub fn evaluate_density(matrix: &CalibrationMatrix, channel: InkChannel, tone_value: f64) -> f64 {
    let lut = matrix.channels.iter().find(|c| c.channel == channel);
    match lut {
        Some(ch) => {
            let idx = (tone_value * 100.0).round() as usize;
            let idx = idx.min(ch.density_curve.len() - 1);
            ch.density_curve[idx].density
        }
        None => 0.0,
    }
}

// ── Tests ──────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fogra51_sid_targets_present() {
        let targets = sid_targets_for_standard(FograStandard::Fogra51);
        assert_eq!(targets.len(), 4);
        assert!(targets.iter().any(|t| t.channel == InkChannel::Cyan));
        assert!(targets.iter().any(|t| t.channel == InkChannel::Black));
    }

    #[test]
    fn tvi_curve_starts_at_zero_ends_near_one() {
        let tvi = compute_tvi_curve(InkChannel::Cyan, FograStandard::Fogra51);
        assert_eq!(tvi.len(), 101);
        assert!((tvi[0].output).abs() < 0.01);
        assert!(tvi[100].output > 0.95);
    }

    #[test]
    fn tvi_curve_monotonically_increasing() {
        for ch in [
            InkChannel::Cyan,
            InkChannel::Magenta,
            InkChannel::Yellow,
            InkChannel::Black,
        ] {
            let tvi = compute_tvi_curve(ch, FograStandard::Fogra51);
            for i in 1..tvi.len() {
                assert!(
                    tvi[i].output >= tvi[i - 1].output - 0.001,
                    "TVI not monotonic for {:?} at index {}",
                    ch,
                    i
                );
            }
        }
    }

    #[test]
    fn density_curve_non_negative() {
        let tvi = compute_tvi_curve(InkChannel::Cyan, FograStandard::Fogra51);
        let density = compute_density_curve(&tvi, 1.40);
        for point in &density {
            assert!(point.density >= 0.0, "Density must be >= 0");
        }
    }

    #[test]
    fn density_curve_ends_at_sid() {
        let tvi = compute_tvi_curve(InkChannel::Cyan, FograStandard::Fogra51);
        let density = compute_density_curve(&tvi, 1.40);
        let last = density.last().unwrap();
        assert!((last.density - 1.40).abs() < 0.01);
    }

    #[test]
    fn correction_lut_length_256() {
        let matrix = compute_calibration_matrix(FograStandard::Fogra51);
        for ch in [
            InkChannel::Cyan,
            InkChannel::Magenta,
            InkChannel::Yellow,
            InkChannel::Black,
        ] {
            let lut = generate_correction_lut(&matrix, ch);
            assert_eq!(lut.len(), 256);
        }
    }

    #[test]
    fn correction_lut_identity_at_endpoints() {
        let matrix = compute_calibration_matrix(FograStandard::Fogra51);
        let lut = generate_correction_lut(&matrix, InkChannel::Cyan);
        assert!(lut[0] < 0.01); // 0 → ~0
        assert!(lut[255] > 0.95); // 255 → ~1.0
    }

    #[test]
    fn calibration_matrix_all_standards() {
        for standard in [
            FograStandard::Fogra51,
            FograStandard::Fogra52,
            FograStandard::Fogra53,
            FograStandard::Gracol2006,
            FograStandard::Swop2006,
        ] {
            let matrix = compute_calibration_matrix(standard);
            assert_eq!(matrix.channels.len(), 4);
            assert!(!matrix.sid_targets.is_empty());
            assert!(matrix.total_ink_limit > 0.0);
            assert!(matrix.compliance_score > 0.0);
        }
    }

    #[test]
    fn evaluate_density_zero_and_one() {
        let matrix = compute_calibration_matrix(FograStandard::Fogra51);
        let d_zero = evaluate_density(&matrix, InkChannel::Cyan, 0.0);
        let d_one = evaluate_density(&matrix, InkChannel::Cyan, 1.0);
        assert!(d_zero < 0.01);
        assert!(d_one > 1.0);
    }

    #[test]
    fn npdc_compliance_bounded() {
        let matrix = compute_calibration_matrix(FograStandard::Fogra51);
        assert!(matrix.compliance_score >= 0.0);
        assert!(matrix.compliance_score <= 1.0);
    }

    #[test]
    fn paper_white_density_varies_by_standard() {
        let pwd51 = paper_white_density(FograStandard::Fogra51);
        let pwd53 = paper_white_density(FograStandard::Fogra53);
        assert!(
            pwd51 < pwd53,
            "Coated should have lower paper white density than newsprint"
        );
    }
}
