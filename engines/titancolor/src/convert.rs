//! Colour-space conversions.
//!
//! All conversions use standard illuminant values:
//! - D50 (Lab reference white): X=0.9642, Y=1.0000, Z=0.8251
//! - D65 (sRGB white point):     X=0.95047, Y=1.00000, Z=1.08883

use crate::types::{Cmyk, Lab, Srgb, Xyz};

// ── Illuminant reference whites ──

/// D50 illuminant (XYZ).
const D50: Xyz = Xyz {
    x: 0.9642,
    y: 1.0000,
    z: 0.8251,
};

/// D65 illuminant (XYZ).
const D65: Xyz = Xyz {
    x: 0.95047,
    y: 1.00000,
    z: 1.08883,
};

// ── sRGB ↔ linear RGB ──

/// Apply sRGB gamma (linear → non-linear).
fn srgb_gamma(lin: f64) -> f64 {
    if lin <= 0.0031308 {
        12.92 * lin
    } else {
        1.055 * lin.powf(1.0 / 2.4) - 0.055
    }
}

/// Remove sRGB gamma (non-linear → linear).
fn srgb_inv_gamma(s: f64) -> f64 {
    if s <= 0.04045 {
        s / 12.92
    } else {
        ((s + 0.055) / 1.055).powf(2.4)
    }
}

// ── sRGB ↔ XYZ (D65) ──

/// Convert sRGB [0,1] → CIE XYZ (D65 illuminant).
///
/// # Panics
/// Never.
#[must_use]
pub fn srgb_to_xyz(r: f64, g: f64, b: f64) -> Xyz {
    // Linearise
    let rl = srgb_inv_gamma(r);
    let gl = srgb_inv_gamma(g);
    let bl = srgb_inv_gamma(b);

    // sRGB → XYZ D65 matrix
    Xyz {
        x: 0.4124564 * rl + 0.3575761 * gl + 0.1804375 * bl,
        y: 0.2126729 * rl + 0.7151522 * gl + 0.0721750 * bl,
        z: 0.0193339 * rl + 0.1191920 * gl + 0.9503041 * bl,
    }
}

/// Convert CIE XYZ (D65) → sRGB [0,1].
///
/// Out-of-gamut values are clamped to [0,1].
///
/// # Panics
/// Never.
#[must_use]
pub fn xyz_to_srgb(xyz: Xyz) -> Srgb {
    // XYZ D65 → linear sRGB
    let rl = 3.2404542 * xyz.x - 1.5371385 * xyz.y - 0.4985314 * xyz.z;
    let gl = -0.9692660 * xyz.x + 1.8760108 * xyz.y + 0.0415560 * xyz.z;
    let bl = 0.0556434 * xyz.x - 0.2040259 * xyz.y + 1.0572252 * xyz.z;

    Srgb {
        r: srgb_gamma(rl).clamp(0.0, 1.0),
        g: srgb_gamma(gl).clamp(0.0, 1.0),
        b: srgb_gamma(bl).clamp(0.0, 1.0),
    }
}

// ── XYZ ↔ Lab (D50 reference white) ──

/// Convert CIE XYZ → CIE L*a*b* using D50 reference white.
///
/// # Panics
/// Never.
#[must_use]
pub fn xyz_to_lab(x: f64, y: f64, z: f64) -> Lab {
    let f = |t: f64| -> f64 {
        let delta: f64 = 6.0 / 29.0;
        if t > delta.powi(3) {
            t.powf(1.0 / 3.0)
        } else {
            t / (3.0 * delta * delta) + 4.0 / 29.0
        }
    };

    let fx = f(x / D50.x);
    let fy = f(y / D50.y);
    let fz = f(z / D50.z);

    Lab {
        l: 116.0 * fy - 16.0,
        a: 500.0 * (fx - fy),
        b: 200.0 * (fy - fz),
    }
}

/// Convert CIE L*a*b* → CIE XYZ using D50 reference white.
///
/// # Panics
/// Never.
#[must_use]
pub fn lab_to_xyz(l: f64, a: f64, b: f64) -> Xyz {
    let fy = (l + 16.0) / 116.0;
    let fx = a / 500.0 + fy;
    let fz = fy - b / 200.0;

    let finv = |t: f64| -> f64 {
        let delta = 6.0 / 29.0;
        if t > delta {
            t * t * t
        } else {
            3.0 * delta * delta * (t - 4.0 / 29.0)
        }
    };

    Xyz {
        x: D50.x * finv(fx),
        y: D50.y * finv(fy),
        z: D50.z * finv(fz),
    }
}

/// Bradford chromatic adaptation from one illuminant to another.
///
/// Transforms XYZ from `src_white` (source) to `dst_white` (destination).
///
/// # Panics
/// Never.
#[must_use]
pub fn chromatic_adaptation(xyz: Xyz, src_white: Xyz, dst_white: Xyz) -> Xyz {
    // Bradford matrix for cone response
    // Bradford cone response matrices (forward and inverse)
    let m = [
        [0.8951, 0.2664, -0.1614],
        [-0.7502, 1.7135, 0.0367],
        [0.0389, -0.0685, 1.0296],
    ];
    let mi = [
        [0.9869929, -0.1470543, 0.1599627],
        [0.4323053, 0.5183603, 0.0492912],
        [-0.0085287, 0.0400428, 0.9684862],
    ];

    // Cone responses for source and destination white points
    let src_r = m[0][0] * src_white.x + m[0][1] * src_white.y + m[0][2] * src_white.z;
    let src_g = m[1][0] * src_white.x + m[1][1] * src_white.y + m[1][2] * src_white.z;
    let src_b = m[2][0] * src_white.x + m[2][1] * src_white.y + m[2][2] * src_white.z;

    let dst_r = m[0][0] * dst_white.x + m[0][1] * dst_white.y + m[0][2] * dst_white.z;
    let dst_g = m[1][0] * dst_white.x + m[1][1] * dst_white.y + m[1][2] * dst_white.z;
    let dst_b = m[2][0] * dst_white.x + m[2][1] * dst_white.y + m[2][2] * dst_white.z;

    // Diagonal scale factors
    let sr = dst_r / src_r;
    let sg = dst_g / src_g;
    let sb = dst_b / src_b;

    // Forward Bradford: XYZ → cone responses
    let cr = m[0][0] * xyz.x + m[0][1] * xyz.y + m[0][2] * xyz.z;
    let cg = m[1][0] * xyz.x + m[1][1] * xyz.y + m[1][2] * xyz.z;
    let cb = m[2][0] * xyz.x + m[2][1] * xyz.y + m[2][2] * xyz.z;

    // Apply diagonal scale
    let cr_d = sr * cr;
    let cg_d = sg * cg;
    let cb_d = sb * cb;

    // Inverse Bradford: cone responses → XYZ
    Xyz {
        x: mi[0][0] * cr_d + mi[0][1] * cg_d + mi[0][2] * cb_d,
        y: mi[1][0] * cr_d + mi[1][1] * cg_d + mi[1][2] * cb_d,
        z: mi[2][0] * cr_d + mi[2][1] * cg_d + mi[2][2] * cb_d,
    }
}

/// Convert sRGB → Lab via D65 → Bradford adaptation → D50.
///
/// # Panics
/// Never.
#[must_use]
pub fn srgb_to_lab(r: f64, g: f64, b: f64) -> Lab {
    let xyz_d65 = srgb_to_xyz(r, g, b);
    let xyz_d50 = chromatic_adaptation(xyz_d65, D65, D50);
    xyz_to_lab(xyz_d50.x, xyz_d50.y, xyz_d50.z)
}

/// Convert Lab → sRGB via D50 → Bradford adaptation → D65.
///
/// Out-of-gamut values are clamped.
///
/// # Panics
/// Never.
#[must_use]
pub fn lab_to_srgb(l: f64, a: f64, b: f64) -> Srgb {
    let xyz_d50 = lab_to_xyz(l, a, b);
    let xyz_d65 = chromatic_adaptation(xyz_d50, D50, D65);
    xyz_to_srgb(xyz_d65)
}

/// CMYK → Lab (stub: applies naive subtraction then round-trips through sRGB).
///
/// For production use, this should apply a real ICC device-link transform.
///
/// # Panics
/// Never.
#[must_use]
pub fn cmyk_to_lab(c: f64, m: f64, y: f64, k: f64) -> Lab {
    // Naive CMYK → RGB: R = 255 * (1-C)(1-K), etc.
    let r_lin = (1.0 - c) * (1.0 - k);
    let g_lin = (1.0 - m) * (1.0 - k);
    let b_lin = (1.0 - y) * (1.0 - k);

    // Treat as sRGB
    srgb_to_lab(r_lin, g_lin, b_lin)
}

/// Lab → CMYK (stub: round-trips through sRGB then applies naive conversion).
///
/// # Panics
/// Never.
#[must_use]
pub fn lab_to_cmyk(lab: Lab) -> Cmyk {
    let srgb = lab_to_srgb(lab.l, lab.a, lab.b);

    // Naive: K = 1 - max(R,G,B), then C = (1-R-K)/(1-K), etc.
    let k = 1.0 - srgb.r.max(srgb.g).max(srgb.b);
    let denom = 1.0 - k;

    let (c, m, y) = if denom < 1e-12 {
        (0.0, 0.0, 0.0)
    } else {
        (
            (1.0 - srgb.r - k) / denom,
            (1.0 - srgb.g - k) / denom,
            (1.0 - srgb.b - k) / denom,
        )
    };

    Cmyk {
        c: c.clamp(0.0, 1.0),
        m: m.clamp(0.0, 1.0),
        y: y.clamp(0.0, 1.0),
        k: k.clamp(0.0, 1.0),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const EPSILON: f64 = 1e-6;

    fn approx(a: f64, b: f64) -> bool {
        (a - b).abs() < EPSILON
    }

    // ── sRGB ↔ XYZ round-trip ──

    #[test]
    fn srgb_white_is_d65() {
        let xyz = srgb_to_xyz(1.0, 1.0, 1.0);
        assert!(approx(xyz.x, D65.x));
        assert!(approx(xyz.y, D65.y));
        assert!(approx(xyz.z, D65.z));
    }

    #[test]
    fn srgb_black_is_origin() {
        let xyz = srgb_to_xyz(0.0, 0.0, 0.0);
        assert!(approx(xyz.x, 0.0));
        assert!(approx(xyz.y, 0.0));
        assert!(approx(xyz.z, 0.0));
    }

    #[test]
    fn xyz_to_srgb_round_trip() {
        let rgb = Srgb {
            r: 0.5,
            g: 0.3,
            b: 0.7,
        };
        let xyz = srgb_to_xyz(rgb.r, rgb.g, rgb.b);
        let rgb2 = xyz_to_srgb(xyz);
        assert!(approx(rgb.r, rgb2.r));
        assert!(approx(rgb.g, rgb2.g));
        assert!(approx(rgb.b, rgb2.b));
    }

    // ── XYZ ↔ Lab ──

    #[test]
    fn lab_d50_white() {
        let lab = xyz_to_lab(D50.x, D50.y, D50.z);
        assert!(approx(lab.l, 100.0));
        assert!(approx(lab.a, 0.0));
        assert!(approx(lab.b, 0.0));
    }

    #[test]
    fn lab_xyz_round_trip() {
        let lab = Lab {
            l: 50.0,
            a: 20.0,
            b: -10.0,
        };
        let xyz = lab_to_xyz(lab.l, lab.a, lab.b);
        let lab2 = xyz_to_lab(xyz.x, xyz.y, xyz.z);
        assert!(approx(lab.l, lab2.l));
        assert!(approx(lab.a, lab2.a));
        assert!(approx(lab.b, lab2.b));
    }

    // ── sRGB ↔ Lab round-trip ──

    #[test]
    fn srgb_lab_round_trip() {
        let rgb = Srgb {
            r: 0.8,
            g: 0.2,
            b: 0.4,
        };
        let lab = srgb_to_lab(rgb.r, rgb.g, rgb.b);
        let rgb2 = lab_to_srgb(lab.l, lab.a, lab.b);
        assert!(approx(rgb.r, rgb2.r));
        assert!(approx(rgb.g, rgb2.g));
        assert!(approx(rgb.b, rgb2.b));
    }

    #[test]
    fn srgb_midgray() {
        // sRGB mid-gray (0.5, 0.5, 0.5) should be near Lab(53.4, 0, 0)
        let lab = srgb_to_lab(0.5, 0.5, 0.5);
        assert!((lab.l - 53.4).abs() < 1.0);
        assert!(lab.a.abs() < 0.5);
        assert!(lab.b.abs() < 0.5);
    }

    // ── Chromatic adaptation ──

    #[test]
    fn chromatic_adaptation_identity() {
        // Adapting from D65 to D65 should be (approximately) identity.
        let xyz = Xyz {
            x: 0.5,
            y: 0.5,
            z: 0.5,
        };
        let adapted = chromatic_adaptation(xyz, D65, D65);
        assert!(approx(xyz.x, adapted.x));
        assert!(approx(xyz.y, adapted.y));
        assert!(approx(xyz.z, adapted.z));
    }

    // ── CMYK stubs ──

    #[test]
    fn cmyk_black() {
        let lab = cmyk_to_lab(0.0, 0.0, 0.0, 1.0);
        assert!(lab.l < 1.0); // near black
    }

    #[test]
    fn cmyk_white() {
        let lab = cmyk_to_lab(0.0, 0.0, 0.0, 0.0);
        assert!(lab.l > 99.0); // near white
    }

    #[test]
    fn lab_to_cmyk_black() {
        let cmyk = lab_to_cmyk(Lab {
            l: 0.0,
            a: 0.0,
            b: 0.0,
        });
        assert!(cmyk.k > 0.9);
    }

    // ── Pure black / pure white Lab ──

    #[test]
    fn lab_zero_is_near_black_srgb() {
        let rgb = lab_to_srgb(0.0, 0.0, 0.0);
        assert!(rgb.r < 0.01);
        assert!(rgb.g < 0.01);
        assert!(rgb.b < 0.01);
    }

    #[test]
    fn lab_100_is_white_srgb() {
        let rgb = lab_to_srgb(100.0, 0.0, 0.0);
        assert!(rgb.r > 0.99);
        assert!(rgb.g > 0.99);
        assert!(rgb.b > 0.99);
    }
}
