//! Spot colour library — built-in Pantone and HKS colour sets.
//!
//! Provides lookup tables of common spot colours in Lab, and functions
//! for finding the nearest spot colour or mixing two spot colours.

use crate::delta_e::delta_e_2000;
use crate::types::{Lab, SpotColor};

/// Build-in library of 50 common Pantone spot colours.
///
/// Values are approximate Lab coordinates for the specified Pantone
/// solid (uncoated) colours. Hex values are provided for reference.
///
/// # Panics
/// Never.
#[must_use]
pub fn pantone_lab_library() -> Vec<SpotColor> {
    vec![
        SpotColor {
            name: "Process Black".into(),
            family: "Pantone Process".into(),
            lab: Lab {
                l: 15.8,
                a: 0.0,
                b: -0.1,
            },
            hex: "#1A1A1A".into(),
        },
        SpotColor {
            name: "Cool Gray 1".into(),
            family: "Pantone Gray".into(),
            lab: Lab {
                l: 85.0,
                a: -0.1,
                b: -0.3,
            },
            hex: "#D9D9D6".into(),
        },
        SpotColor {
            name: "Cool Gray 2".into(),
            family: "Pantone Gray".into(),
            lab: Lab {
                l: 81.0,
                a: -0.1,
                b: -0.4,
            },
            hex: "#CBCBC8".into(),
        },
        SpotColor {
            name: "Cool Gray 3".into(),
            family: "Pantone Gray".into(),
            lab: Lab {
                l: 76.0,
                a: -0.2,
                b: -0.6,
            },
            hex: "#B8B8B4".into(),
        },
        SpotColor {
            name: "Cool Gray 4".into(),
            family: "Pantone Gray".into(),
            lab: Lab {
                l: 72.0,
                a: -0.2,
                b: -0.8,
            },
            hex: "#ACACAB".into(),
        },
        SpotColor {
            name: "Cool Gray 5".into(),
            family: "Pantone Gray".into(),
            lab: Lab {
                l: 67.0,
                a: -0.3,
                b: -1.0,
            },
            hex: "#A0A0A0".into(),
        },
        SpotColor {
            name: "Cool Gray 6".into(),
            family: "Pantone Gray".into(),
            lab: Lab {
                l: 62.0,
                a: -0.3,
                b: -1.2,
            },
            hex: "#919192".into(),
        },
        SpotColor {
            name: "Cool Gray 7".into(),
            family: "Pantone Gray".into(),
            lab: Lab {
                l: 55.0,
                a: -0.4,
                b: -1.5,
            },
            hex: "#75787B".into(),
        },
        SpotColor {
            name: "Cool Gray 8".into(),
            family: "Pantone Gray".into(),
            lab: Lab {
                l: 48.0,
                a: -0.4,
                b: -1.8,
            },
            hex: "#636A6E".into(),
        },
        SpotColor {
            name: "Cool Gray 9".into(),
            family: "Pantone Gray".into(),
            lab: Lab {
                l: 42.0,
                a: -0.5,
                b: -2.0,
            },
            hex: "#555B5E".into(),
        },
        SpotColor {
            name: "Cool Gray 10".into(),
            family: "Pantone Gray".into(),
            lab: Lab {
                l: 37.0,
                a: -0.5,
                b: -2.2,
            },
            hex: "#474B4E".into(),
        },
        SpotColor {
            name: "Cool Gray 11".into(),
            family: "Pantone Gray".into(),
            lab: Lab {
                l: 33.0,
                a: -0.5,
                b: -2.4,
            },
            hex: "#3D3F42".into(),
        },
        SpotColor {
            name: "Warm Gray 1".into(),
            family: "Pantone Gray".into(),
            lab: Lab {
                l: 85.0,
                a: 0.8,
                b: 1.5,
            },
            hex: "#D7D2CB".into(),
        },
        SpotColor {
            name: "Warm Gray 5".into(),
            family: "Pantone Gray".into(),
            lab: Lab {
                l: 67.0,
                a: 1.2,
                b: 3.0,
            },
            hex: "#9F9990".into(),
        },
        SpotColor {
            name: "Warm Gray 10".into(),
            family: "Pantone Gray".into(),
            lab: Lab {
                l: 37.0,
                a: 1.2,
                b: 3.5,
            },
            hex: "#4F4944".into(),
        },
        SpotColor {
            name: "Pantone 100".into(),
            family: "Pantone Yellow".into(),
            lab: Lab {
                l: 90.0,
                a: -4.0,
                b: 44.0,
            },
            hex: "#F1EA67".into(),
        },
        SpotColor {
            name: "Pantone 101".into(),
            family: "Pantone Yellow".into(),
            lab: Lab {
                l: 89.0,
                a: -7.0,
                b: 50.0,
            },
            hex: "#F1EA4B".into(),
        },
        SpotColor {
            name: "Pantone 102".into(),
            family: "Pantone Yellow".into(),
            lab: Lab {
                l: 87.0,
                a: -10.0,
                b: 56.0,
            },
            hex: "#F6E333".into(),
        },
        SpotColor {
            name: "Pantone 109".into(),
            family: "Pantone Yellow".into(),
            lab: Lab {
                l: 90.0,
                a: -10.0,
                b: 74.0,
            },
            hex: "#F7E852".into(),
        },
        SpotColor {
            name: "Pantone 116".into(),
            family: "Pantone Yellow".into(),
            lab: Lab {
                l: 84.0,
                a: -5.0,
                b: 74.0,
            },
            hex: "#FDDA24".into(),
        },
        SpotColor {
            name: "Pantone 123".into(),
            family: "Pantone Yellow".into(),
            lab: Lab {
                l: 77.0,
                a: 14.0,
                b: 74.0,
            },
            hex: "#FFC72C".into(),
        },
        SpotColor {
            name: "Pantone 130".into(),
            family: "Pantone Orange".into(),
            lab: Lab {
                l: 72.0,
                a: 22.0,
                b: 70.0,
            },
            hex: "#F2A900".into(),
        },
        SpotColor {
            name: "Pantone 144".into(),
            family: "Pantone Orange".into(),
            lab: Lab {
                l: 66.0,
                a: 36.0,
                b: 66.0,
            },
            hex: "#ED8B00".into(),
        },
        SpotColor {
            name: "Pantone 151".into(),
            family: "Pantone Orange".into(),
            lab: Lab {
                l: 65.0,
                a: 36.0,
                b: 64.0,
            },
            hex: "#FF8200".into(),
        },
        SpotColor {
            name: "Pantone 158".into(),
            family: "Pantone Orange".into(),
            lab: Lab {
                l: 60.0,
                a: 40.0,
                b: 60.0,
            },
            hex: "#E87722".into(),
        },
        SpotColor {
            name: "Pantone 165".into(),
            family: "Pantone Orange".into(),
            lab: Lab {
                l: 60.0,
                a: 42.0,
                b: 56.0,
            },
            hex: "#FF6900".into(),
        },
        SpotColor {
            name: "Pantone 186".into(),
            family: "Pantone Red".into(),
            lab: Lab {
                l: 48.0,
                a: 68.0,
                b: 46.0,
            },
            hex: "#C8102E".into(),
        },
        SpotColor {
            name: "Pantone 199".into(),
            family: "Pantone Red".into(),
            lab: Lab {
                l: 46.0,
                a: 70.0,
                b: 40.0,
            },
            hex: "#D50032".into(),
        },
        SpotColor {
            name: "Pantone 200".into(),
            family: "Pantone Red".into(),
            lab: Lab {
                l: 40.0,
                a: 68.0,
                b: 46.0,
            },
            hex: "#BA0C2F".into(),
        },
        SpotColor {
            name: "Pantone 201".into(),
            family: "Pantone Red".into(),
            lab: Lab {
                l: 35.0,
                a: 58.0,
                b: 38.0,
            },
            hex: "#9B2335".into(),
        },
        SpotColor {
            name: "Pantone 202".into(),
            family: "Pantone Red".into(),
            lab: Lab {
                l: 28.0,
                a: 50.0,
                b: 30.0,
            },
            hex: "#862633".into(),
        },
        SpotColor {
            name: "Pantone 208".into(),
            family: "Pantone Red".into(),
            lab: Lab {
                l: 32.0,
                a: 54.0,
                b: 22.0,
            },
            hex: "#7E3240".into(),
        },
        SpotColor {
            name: "Pantone 219".into(),
            family: "Pantone Magenta".into(),
            lab: Lab {
                l: 44.0,
                a: 72.0,
                b: -16.0,
            },
            hex: "#DA1884".into(),
        },
        SpotColor {
            name: "Pantone 226".into(),
            family: "Pantone Magenta".into(),
            lab: Lab {
                l: 40.0,
                a: 76.0,
                b: -42.0,
            },
            hex: "#D0006F".into(),
        },
        SpotColor {
            name: "Pantone 232".into(),
            family: "Pantone Magenta".into(),
            lab: Lab {
                l: 52.0,
                a: 66.0,
                b: -14.0,
            },
            hex: "#F472B0".into(),
        },
        SpotColor {
            name: "Pantone 254".into(),
            family: "Pantone Purple".into(),
            lab: Lab {
                l: 38.0,
                a: 52.0,
                b: -48.0,
            },
            hex: "#A05EB5".into(),
        },
        SpotColor {
            name: "Pantone 2685".into(),
            family: "Pantone Purple".into(),
            lab: Lab {
                l: 28.0,
                a: 48.0,
                b: -52.0,
            },
            hex: "#56368A".into(),
        },
        SpotColor {
            name: "Pantone 2728".into(),
            family: "Pantone Blue".into(),
            lab: Lab {
                l: 50.0,
                a: 22.0,
                b: -62.0,
            },
            hex: "#0047BB".into(),
        },
        SpotColor {
            name: "Pantone 281".into(),
            family: "Pantone Blue".into(),
            lab: Lab {
                l: 20.0,
                a: 18.0,
                b: -46.0,
            },
            hex: "#00205B".into(),
        },
        SpotColor {
            name: "Pantone 286".into(),
            family: "Pantone Blue".into(),
            lab: Lab {
                l: 30.0,
                a: 26.0,
                b: -58.0,
            },
            hex: "#0032A0".into(),
        },
        SpotColor {
            name: "Pantone 2935".into(),
            family: "Pantone Blue".into(),
            lab: Lab {
                l: 32.0,
                a: 22.0,
                b: -54.0,
            },
            hex: "#003DA5".into(),
        },
        SpotColor {
            name: "Pantone 300".into(),
            family: "Pantone Blue".into(),
            lab: Lab {
                l: 38.0,
                a: 8.0,
                b: -44.0,
            },
            hex: "#005EB8".into(),
        },
        SpotColor {
            name: "Pantone 320".into(),
            family: "Pantone Green".into(),
            lab: Lab {
                l: 52.0,
                a: -34.0,
                b: -10.0,
            },
            hex: "#009B74".into(),
        },
        SpotColor {
            name: "Pantone 347".into(),
            family: "Pantone Green".into(),
            lab: Lab {
                l: 48.0,
                a: -48.0,
                b: 24.0,
            },
            hex: "#009A44".into(),
        },
        SpotColor {
            name: "Pantone 349".into(),
            family: "Pantone Green".into(),
            lab: Lab {
                l: 30.0,
                a: -40.0,
                b: 16.0,
            },
            hex: "#046A38".into(),
        },
        SpotColor {
            name: "Pantone 354".into(),
            family: "Pantone Green".into(),
            lab: Lab {
                l: 72.0,
                a: -50.0,
                b: 50.0,
            },
            hex: "#00B140".into(),
        },
        SpotColor {
            name: "Pantone 361".into(),
            family: "Pantone Green".into(),
            lab: Lab {
                l: 58.0,
                a: -52.0,
                b: 40.0,
            },
            hex: "#43B02A".into(),
        },
        SpotColor {
            name: "Pantone 7401".into(),
            family: "Pantone Yellow".into(),
            lab: Lab {
                l: 87.0,
                a: -6.0,
                b: 46.0,
            },
            hex: "#F0DD5E".into(),
        },
        SpotColor {
            name: "Pantone 7408".into(),
            family: "Pantone Yellow".into(),
            lab: Lab {
                l: 74.0,
                a: 10.0,
                b: 70.0,
            },
            hex: "#F2A900".into(),
        },
        SpotColor {
            name: "Pantone 7409".into(),
            family: "Pantone Yellow".into(),
            lab: Lab {
                l: 70.0,
                a: 16.0,
                b: 68.0,
            },
            hex: "#EAAA00".into(),
        },
        SpotColor {
            name: "Pantone 7548".into(),
            family: "Pantone Yellow".into(),
            lab: Lab {
                l: 84.0,
                a: -8.0,
                b: 66.0,
            },
            hex: "#FFC72C".into(),
        },
        SpotColor {
            name: "Pantone 877".into(),
            family: "Pantone Metallic".into(),
            lab: Lab {
                l: 62.0,
                a: 0.0,
                b: -2.0,
            },
            hex: "#848B97".into(),
        },
        SpotColor {
            name: "Pantone 872".into(),
            family: "Pantone Metallic".into(),
            lab: Lab {
                l: 60.0,
                a: 2.0,
                b: 20.0,
            },
            hex: "#84754E".into(),
        },
    ]
}

/// Built-in library of 20 common HKS spot colours.
///
/// HKS values are approximate Lab coordinates for the standard range.
///
/// # Panics
/// Never.
#[must_use]
pub fn hks_lab库() -> Vec<SpotColor> {
    vec![
        SpotColor {
            name: "HKS 1".into(),
            family: "HKS K".into(),
            lab: Lab {
                l: 37.0,
                a: 50.0,
                b: 50.0,
            },
            hex: "#C1122A".into(),
        },
        SpotColor {
            name: "HKS 2".into(),
            family: "HKS K".into(),
            lab: Lab {
                l: 42.0,
                a: 56.0,
                b: 46.0,
            },
            hex: "#D0342C".into(),
        },
        SpotColor {
            name: "HKS 3".into(),
            family: "HKS K".into(),
            lab: Lab {
                l: 52.0,
                a: 46.0,
                b: 40.0,
            },
            hex: "#E55B3B".into(),
        },
        SpotColor {
            name: "HKS 4".into(),
            family: "HKS K".into(),
            lab: Lab {
                l: 62.0,
                a: 30.0,
                b: 50.0,
            },
            hex: "#F08A24".into(),
        },
        SpotColor {
            name: "HKS 5".into(),
            family: "HKS K".into(),
            lab: Lab {
                l: 68.0,
                a: 10.0,
                b: 58.0,
            },
            hex: "#F7A826".into(),
        },
        SpotColor {
            name: "HKS 6".into(),
            family: "HKS K".into(),
            lab: Lab {
                l: 82.0,
                a: -4.0,
                b: 58.0,
            },
            hex: "#FBC83E".into(),
        },
        SpotColor {
            name: "HKS 7".into(),
            family: "HKS K".into(),
            lab: Lab {
                l: 66.0,
                a: -28.0,
                b: 48.0,
            },
            hex: "#49A54E".into(),
        },
        SpotColor {
            name: "HKS 8".into(),
            family: "HKS K".into(),
            lab: Lab {
                l: 48.0,
                a: -42.0,
                b: 28.0,
            },
            hex: "#00843D".into(),
        },
        SpotColor {
            name: "HKS 9".into(),
            family: "HKS K".into(),
            lab: Lab {
                l: 28.0,
                a: 12.0,
                b: -44.0,
            },
            hex: "#004B87".into(),
        },
        SpotColor {
            name: "HKS 10".into(),
            family: "HKS K".into(),
            lab: Lab {
                l: 22.0,
                a: 18.0,
                b: -50.0,
            },
            hex: "#003A70".into(),
        },
        SpotColor {
            name: "HKS 11".into(),
            family: "HKS K".into(),
            lab: Lab {
                l: 32.0,
                a: 28.0,
                b: -48.0,
            },
            hex: "#1D3F8B".into(),
        },
        SpotColor {
            name: "HKS 12".into(),
            family: "HKS K".into(),
            lab: Lab {
                l: 38.0,
                a: 10.0,
                b: -38.0,
            },
            hex: "#327AB8".into(),
        },
        SpotColor {
            name: "HKS 13".into(),
            family: "HKS K".into(),
            lab: Lab {
                l: 32.0,
                a: 38.0,
                b: -40.0,
            },
            hex: "#4B2C83".into(),
        },
        SpotColor {
            name: "HKS 14".into(),
            family: "HKS K".into(),
            lab: Lab {
                l: 24.0,
                a: 36.0,
                b: -30.0,
            },
            hex: "#5D2B87".into(),
        },
        SpotColor {
            name: "HKS N1".into(),
            family: "HKS N".into(),
            lab: Lab {
                l: 16.0,
                a: 0.0,
                b: -0.5,
            },
            hex: "#1C1C1C".into(),
        },
        SpotColor {
            name: "HKS N3".into(),
            family: "HKS N".into(),
            lab: Lab {
                l: 40.0,
                a: 0.0,
                b: -1.0,
            },
            hex: "#666666".into(),
        },
        SpotColor {
            name: "HKS N5".into(),
            family: "HKS N".into(),
            lab: Lab {
                l: 62.0,
                a: 0.0,
                b: -0.5,
            },
            hex: "#9F9F9F".into(),
        },
        SpotColor {
            name: "HKS N7".into(),
            family: "HKS N".into(),
            lab: Lab {
                l: 80.0,
                a: 0.0,
                b: -0.3,
            },
            hex: "#CBCBCB".into(),
        },
        SpotColor {
            name: "HKS N9".into(),
            family: "HKS N".into(),
            lab: Lab {
                l: 90.0,
                a: 0.0,
                b: -0.2,
            },
            hex: "#E8E8E8".into(),
        },
        SpotColor {
            name: "HKS Z1".into(),
            family: "HKS Z".into(),
            lab: Lab {
                l: 88.0,
                a: -2.0,
                b: 42.0,
            },
            hex: "#EFD04E".into(),
        },
    ]
}

/// Find the nearest spot colour in the given library using Delta-E 2000.
///
/// Returns the best-matching colour and its ΔE*00 distance.
///
/// # Panics
/// Panics if the library is empty.
#[must_use]
pub fn nearest_spot_color(target: Lab, library: &[SpotColor]) -> (&SpotColor, f64) {
    assert!(!library.is_empty(), "spot colour library must not be empty");

    let mut best = &library[0];
    let mut best_de = f64::MAX;

    for sc in library {
        let de = delta_e_2000(target.l, target.a, target.b, sc.lab.l, sc.lab.a, sc.lab.b);
        if de < best_de {
            best_de = de;
            best = sc;
        }
    }

    (best, best_de)
}

/// Linear interpolation between two spot colours in Lab space.
///
/// `ratio` of 0.0 returns `c1`, 1.0 returns `c2`.
///
/// # Panics
/// Never.
#[must_use]
pub fn mixture_spot_colors(c1: &SpotColor, c2: &SpotColor, ratio: f64) -> Lab {
    let t = ratio.clamp(0.0, 1.0);
    Lab {
        l: c1.lab.l + t * (c2.lab.l - c1.lab.l),
        a: c1.lab.a + t * (c2.lab.a - c1.lab.a),
        b: c1.lab.b + t * (c2.lab.b - c1.lab.b),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pantone_library_nonempty() {
        let lib = pantone_lab_library();
        assert!(lib.len() >= 50);
    }

    #[test]
    fn hks_library_nonempty() {
        let lib = hks_lab库();
        assert!(lib.len() >= 20);
    }

    #[test]
    fn pantone_names_unique() {
        let lib = pantone_lab_library();
        let names: Vec<_> = lib.iter().map(|s| &s.name).collect();
        let mut sorted = names.clone();
        sorted.sort();
        sorted.dedup();
        assert_eq!(names.len(), sorted.len());
    }

    #[test]
    fn nearest_spot_exact_match() {
        let lib = pantone_lab_library();
        let target = lib[0].lab.clone();
        let (nearest, de) = nearest_spot_color(target, &lib);
        assert!(de < 0.001);
        assert_eq!(nearest.name, lib[0].name);
    }

    #[test]
    fn nearest_spot_somewhere() {
        let lib = pantone_lab_library();
        let target = Lab {
            l: 50.0,
            a: 20.0,
            b: -30.0,
        };
        let (nearest, de) = nearest_spot_color(target, &lib);
        assert!(de >= 0.0);
        assert!(!nearest.name.is_empty());
    }

    #[test]
    fn mixture_50_50() {
        let lib = pantone_lab_library();
        let mix = mixture_spot_colors(&lib[0], &lib[1], 0.5);
        assert!(mix.l > 0.0);
    }

    #[test]
    fn mixture_ratio_0_returns_first() {
        let lib = pantone_lab_library();
        let mix = mixture_spot_colors(&lib[0], &lib[5], 0.0);
        assert!((mix.l - lib[0].lab.l).abs() < 0.01);
    }

    #[test]
    fn mixture_ratio_1_returns_second() {
        let lib = pantone_lab_library();
        let mix = mixture_spot_colors(&lib[0], &lib[5], 1.0);
        assert!((mix.l - lib[5].lab.l).abs() < 0.01);
    }

    #[test]
    fn mixture_clamps_ratio() {
        let lib = pantone_lab_library();
        let mix_neg = mixture_spot_colors(&lib[0], &lib[1], -0.5);
        let mix_over = mixture_spot_colors(&lib[0], &lib[1], 1.5);
        // Should clamp to endpoints
        assert!((mix_neg.l - lib[0].lab.l).abs() < 0.01);
        assert!((mix_over.l - lib[1].lab.l).abs() < 0.01);
    }
}
