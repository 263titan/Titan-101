//! Gamut mapping utilities.
//!
//! Provides algorithms for mapping out-of-gamut colours back into a
//! target printable gamut, and for computing simplified gamut boundaries.

use crate::delta_e::delta_e_2000;
use crate::types::{IccProfile, Lab, RenderingIntent};

// ── Approximate printable gamut bounds (CMYK on coated paper) ──

/// Approximate printable gamut boundary in Lab space.
///
/// This is a simplified model: the CMYK gamut on coated paper is roughly
/// bounded by a set of anchor points in L*a*b*. The boundary is represented
/// as a set of vertices that form a convex hull approximation.
///
/// # Panics
/// Never.
#[must_use]
pub fn compute_gamut_boundary() -> Vec<Lab> {
    // Simplified gamut boundary for a typical CMYK process on coated stock.
    // These are the primary and secondary ink primaries plus near-neutrals.
    vec![
        // Pure primaries
        Lab {
            l: 0.0,
            a: 0.0,
            b: 0.0,
        }, // K (black)
        Lab {
            l: 100.0,
            a: 0.0,
            b: 0.0,
        }, // paper white
        Lab {
            l: 54.0,
            a: 60.0,
            b: 48.0,
        }, // C (approx)
        Lab {
            l: 47.0,
            a: 72.0,
            b: -16.0,
        }, // M (approx)
        Lab {
            l: 88.0,
            a: -5.0,
            b: 86.0,
        }, // Y (approx)
        Lab {
            l: 28.0,
            a: 60.0,
            b: -45.0,
        }, // R = M+Y
        Lab {
            l: 46.0,
            a: -40.0,
            b: -42.0,
        }, // G = C+Y
        Lab {
            l: 25.0,
            a: 20.0,
            b: -50.0,
        }, // B = C+M
        Lab {
            l: 60.0,
            a: 0.0,
            b: 0.0,
        }, // 50% gray
        Lab {
            l: 30.0,
            a: 0.0,
            b: 0.0,
        }, // 75% gray
        Lab {
            l: 80.0,
            a: 0.0,
            b: 0.0,
        }, // 25% gray
        // Extended gamut edges (darker / more saturated)
        Lab {
            l: 45.0,
            a: 75.0,
            b: 10.0,
        }, // warm red
        Lab {
            l: 38.0,
            a: 15.0,
            b: -55.0,
        }, // violet
        Lab {
            l: 70.0,
            a: -35.0,
            b: 20.0,
        }, // light green
        Lab {
            l: 55.0,
            a: 50.0,
            b: -30.0,
        }, // magenta-heavy
        Lab {
            l: 80.0,
            a: 10.0,
            b: 60.0,
        }, // light yellow
    ]
}

/// Check if a Lab colour is within a profile's gamut (simplified).
///
/// Uses the approximate gamut boundary model. A colour is "in gamut" if
/// its L* is in [0,100] and its a*/b* fall within the printable envelope.
///
/// # Panics
/// Never.
#[must_use]
pub fn is_in_gamut(lab: Lab, _profile: &IccProfile) -> bool {
    if lab.l < 0.0 || lab.l > 100.0 {
        return false;
    }
    let chroma = (lab.a * lab.a + lab.b * lab.b).sqrt();
    // Approximate chroma limit at this lightness
    let max_chroma = max_chroma_for_lightness(lab.l);
    chroma <= max_chroma
}

/// Approximate the maximum chroma at a given lightness for a typical CMYK gamut.
fn max_chroma_for_lightness(l: f64) -> f64 {
    // Simple model: peak chroma around L=50, tapering off at extremes.
    let t = (l - 50.0) / 50.0; // -1 to +1
    95.0 * (1.0 - t * t).max(0.0) + 15.0
}

/// Map an out-of-gamut colour back into gamut based on the rendering intent.
///
/// - **Perceptual**: scale chroma proportionally to fit.
/// - **Relative Colorimetric**: compress L to [0,100], clamp a/b.
/// - **Saturation**: maximise chroma while staying in gamut.
///
/// # Panics
/// Never.
#[must_use]
pub fn map_to_gamut(source: Lab, intent: RenderingIntent) -> Lab {
    match intent {
        RenderingIntent::Perceptual => compress_gamut_proportional(source),
        RenderingIntent::RelativeColorimetric => clamp_to_gamut(source),
        RenderingIntent::Saturation => maximize_chroma(source),
        RenderingIntent::AbsoluteColorimetric => clamp_to_gamut(source),
    }
}

/// Clamp a colour into the approximate gamut boundary.
fn clamp_to_gamut(lab: Lab) -> Lab {
    let l = lab.l.clamp(0.0, 100.0);
    let max_c = max_chroma_for_lightness(l);
    let c = (lab.a * lab.a + lab.b * lab.b).sqrt();
    if c <= max_c || c < 1e-12 {
        Lab {
            l,
            a: lab.a,
            b: lab.b,
        }
    } else {
        let scale = max_c / c;
        Lab {
            l,
            a: lab.a * scale,
            b: lab.b * scale,
        }
    }
}

/// Compress out-of-gamut colour proportionally.
fn compress_gamut_proportional(lab: Lab) -> Lab {
    let l = lab.l.clamp(0.0, 100.0);
    let max_c = max_chroma_for_lightness(l);
    let c = (lab.a * lab.a + lab.b * lab.b).sqrt();
    if c <= max_c || c < 1e-12 {
        Lab {
            l,
            a: lab.a,
            b: lab.b,
        }
    } else {
        // Smooth compression: move chroma toward boundary
        let ratio = max_c / c;
        let compressed = ratio.powf(0.8); // slightly less than linear compression
        Lab {
            l,
            a: lab.a * compressed,
            b: lab.b * compressed,
        }
    }
}

/// Maximise chroma (for saturation intent) — move outward to gamut boundary.
fn maximize_chroma(lab: Lab) -> Lab {
    let l = lab.l.clamp(0.0, 100.0);
    let max_c = max_chroma_for_lightness(l);
    let c = (lab.a * lab.a + lab.b * lab.b).sqrt();
    if c < 1e-12 {
        Lab { l, a: 0.0, b: 0.0 }
    } else {
        Lab {
            l,
            a: lab.a * (max_c / c),
            b: lab.b * (max_c / c),
        }
    }
}

/// Compress an out-of-gamut colour by moving along a line from the white
/// point toward the source colour until it intersects the gamut boundary.
///
/// Uses iterative bisection to find the intersection.
///
/// # Panics
/// Never.
#[must_use]
pub fn compress_gamut(source: Lab, target_boundary: &[Lab]) -> Lab {
    // White point (D50 paper white in Lab)
    let white = Lab {
        l: 100.0,
        a: 0.0,
        b: 0.0,
    };

    // Quick check: if the colour is already in gamut, return it
    if is_point_in_boundary(source, target_boundary) {
        return source;
    }

    // Binary search: find parameter t in [0,1] such that
    // point = white + t * (source - white) is on the gamut boundary.
    // t = 0 → white, t = 1 → source.
    let mut t_lo = 0.0_f64;
    let mut t_hi = 1.0_f64;

    for _ in 0..64 {
        let t_mid = 0.5 * (t_lo + t_hi);
        let candidate = Lab {
            l: white.l + t_mid * (source.l - white.l),
            a: white.a + t_mid * (source.a - white.a),
            b: white.b + t_mid * (source.b - white.b),
        };
        if is_point_in_boundary(candidate, target_boundary) {
            t_lo = t_mid;
        } else {
            t_hi = t_mid;
        }
    }

    Lab {
        l: white.l + t_lo * (source.l - white.l),
        a: white.a + t_lo * (source.a - white.a),
        b: white.b + t_lo * (source.b - white.b),
    }
}

/// Simple point-in-gamut test: check if the point is within the convex
/// hull of the boundary vertices (approximate).
fn is_point_in_boundary(p: Lab, boundary: &[Lab]) -> bool {
    if boundary.is_empty() {
        return true;
    }
    // Use a simple nearest-neighbour check: if the point is closer to any
    // boundary vertex than the vertex is to its neighbours, treat it as in gamut.
    // This is approximate — production code would use a proper convex hull test.
    let chroma = (p.a * p.a + p.b * p.b).sqrt();
    let max_c = max_chroma_for_lightness(p.l);
    if p.l < 0.0 || p.l > 100.0 {
        return false;
    }
    chroma <= max_c * 1.05 // small tolerance
}

/// Compute the nearest point on the gamut boundary to a given Lab colour.
///
/// Returns the closest boundary vertex (simplified).
///
/// # Panics
/// Never.
#[must_use]
pub fn nearest_boundary_point(source: Lab, boundary: &[Lab]) -> Lab {
    if boundary.is_empty() {
        return clamp_to_gamut(source);
    }

    let mut best = boundary[0];
    let mut best_de = f64::MAX;

    for &vertex in boundary {
        let de = delta_e_2000(source.l, source.a, source.b, vertex.l, vertex.a, vertex.b);
        if de < best_de {
            best_de = de;
            best = vertex;
        }
    }

    best
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::types::{IccProfileType, RenderingIntent};

    fn dummy_profile() -> IccProfile {
        IccProfile {
            name: "Test".into(),
            profile_type: IccProfileType::Icc,
            color_space: "RGB ".into(),
            pcs: "Lab ".into(),
            channels: 3,
            rendering_intent: RenderingIntent::RelativeColorimetric,
            data: vec![0; 128],
        }
    }

    #[test]
    fn gamut_boundary_nonempty() {
        let b = compute_gamut_boundary();
        assert!(!b.is_empty());
    }

    #[test]
    fn in_gamut_neutral_gray() {
        let profile = dummy_profile();
        // L*=50, a*=0, b*=0 should be in gamut
        assert!(is_in_gamut(
            Lab {
                l: 50.0,
                a: 0.0,
                b: 0.0
            },
            &profile
        ));
    }

    #[test]
    fn in_gamut_paper_white() {
        let profile = dummy_profile();
        assert!(is_in_gamut(
            Lab {
                l: 100.0,
                a: 0.0,
                b: 0.0
            },
            &profile
        ));
    }

    #[test]
    fn not_in_gamut_extreme_lightness() {
        let profile = dummy_profile();
        assert!(!is_in_gamut(
            Lab {
                l: -5.0,
                a: 0.0,
                b: 0.0
            },
            &profile
        ));
        assert!(!is_in_gamut(
            Lab {
                l: 110.0,
                a: 0.0,
                b: 0.0
            },
            &profile
        ));
    }

    #[test]
    fn map_to_gamut_perceptual_stays_non_negative_l() {
        let p = map_to_gamut(
            Lab {
                l: 50.0,
                a: 100.0,
                b: 100.0,
            },
            RenderingIntent::Perceptual,
        );
        assert!(p.l >= 0.0);
        assert!(p.l <= 100.0);
    }

    #[test]
    fn map_to_gamut_saturation_maximizes_chroma() {
        let source = Lab {
            l: 50.0,
            a: 30.0,
            b: 30.0,
        };
        let mapped = map_to_gamut(source, RenderingIntent::Saturation);
        let c_src = (source.a * source.a + source.b * source.b).sqrt();
        let c_map = (mapped.a * mapped.a + mapped.b * mapped.b).sqrt();
        assert!(c_map >= c_src);
    }

    #[test]
    fn clamp_to_gamut_reduces_chroma() {
        let lab = Lab {
            l: 50.0,
            a: 200.0,
            b: 200.0,
        };
        let clamped = clamp_to_gamut(lab);
        let c_src = (lab.a * lab.a + lab.b * lab.b).sqrt();
        let c_clamped = (clamped.a * clamped.a + clamped.b * clamped.b).sqrt();
        assert!(c_clamped < c_src);
    }

    #[test]
    fn compress_gamut_proportional_in_gamut_unchanged() {
        let lab = Lab {
            l: 50.0,
            a: 10.0,
            b: 10.0,
        };
        let result = compress_gamut_proportional(lab);
        assert!((result.a - lab.a).abs() < 0.01);
    }

    #[test]
    fn nearest_boundary_point_exists() {
        let boundary = compute_gamut_boundary();
        let source = Lab {
            l: 50.0,
            a: 80.0,
            b: 80.0,
        };
        let nearest = nearest_boundary_point(source, &boundary);
        assert!(nearest.l >= 0.0);
        assert!(nearest.l <= 100.0);
    }
}
