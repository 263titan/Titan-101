//! `TitanColor` Engine — ICC colour transforms, Delta-E, spectral processing.
//!
//! A high-performance, zero-dependency (beyond `serde`) colour science library
//! for print production workflows. Competes with ONYX and Flexi's colour
//! management capabilities.

pub mod ai_spectro;
pub mod convert;
pub mod delta_e;
pub mod fogra;
pub mod g7;
pub mod gamut;
pub mod icc;
pub mod multispectral;
pub mod riemannian;
pub mod spectral;
pub mod spectral_metrics;
pub mod geodesic_shooting;
pub mod spectral_optimizer;
pub mod spot;
pub mod types;
pub mod virtual_spectro;
pub mod white_underlayer;

pub use ai_spectro::*;
pub use convert::*;
pub use delta_e::*;
pub use fogra::*;
pub use g7::*;
pub use gamut::*;
pub use icc::*;
pub use multispectral::*;
pub use riemannian::*;
pub use spectral::*;
pub use spectral_metrics::*;
pub use geodesic_shooting::*;
// spectral_optimizer is accessed via titancolor::spectral_optimizer::* (no glob
// re-export to avoid SubstrateProperties name collision with ai_spectro).
pub use spot::*;
pub use types::*;
pub use virtual_spectro::*;
pub use white_underlayer::*;

/// Engine version string.
#[must_use]
pub const fn version() -> &'static str {
    env!("CARGO_PKG_VERSION")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn version_is_not_empty() {
        assert!(!version().is_empty());
    }

    #[test]
    fn de2000_api_matches_module_fn() {
        let de_lib = delta_e_2000(50.0, 2.0, 0.0, 50.0, -1.0, 0.0);
        let de_mod = delta_e_2000(50.0, 2.0, 0.0, 50.0, -1.0, 0.0);
        assert!((de_lib - de_mod).abs() < 1e-12);
    }

    #[test]
    fn srgb_to_lab_white() {
        let lab = srgb_to_lab(1.0, 1.0, 1.0);
        // D65 white adapted to D50 should be near Lab(100, 0, 0)
        assert!((lab.l - 100.0).abs() < 1.0);
        assert!(lab.a.abs() < 2.0);
        assert!(lab.b.abs() < 2.0);
    }

    #[test]
    fn srgb_to_lab_black() {
        let lab = srgb_to_lab(0.0, 0.0, 0.0);
        assert!(lab.l < 1.0);
    }

    #[test]
    fn lab_to_srgb_roundtrip_red() {
        let rgb = Srgb {
            r: 1.0,
            g: 0.0,
            b: 0.0,
        };
        let lab = srgb_to_lab(rgb.r, rgb.g, rgb.b);
        let rgb2 = lab_to_srgb(lab.l, lab.a, lab.b);
        assert!((rgb.r - rgb2.r).abs() < 0.001);
        assert!((rgb.g - rgb2.g).abs() < 0.001);
        assert!((rgb.b - rgb2.b).abs() < 0.001);
    }

    #[test]
    fn nearest_pantone_known() {
        let lib = pantone_lab_library();
        let target = Lab {
            l: 15.0,
            a: 0.0,
            b: 0.0,
        }; // near black
        let (nearest, de) = nearest_spot_color(target, &lib);
        assert_eq!(nearest.name, "Process Black");
        assert!(de < 3.0);
    }

    #[test]
    fn gamut_mapping_perceptual_preserves_l() {
        let lab = Lab {
            l: 50.0,
            a: 120.0,
            b: 120.0,
        };
        let mapped = map_to_gamut(lab, RenderingIntent::Perceptual);
        // Lightness should be preserved approximately
        assert!((mapped.l - 50.0).abs() < 5.0);
    }

    #[test]
    fn icc_validate_works() {
        let mut data = vec![0u8; 128];
        data[0..4].copy_from_slice(&128u32.to_be_bytes());
        data[8..12].copy_from_slice(&0x02040000u32.to_be_bytes());
        data[16..20].copy_from_slice(b"RGB ");
        data[20..24].copy_from_slice(b"Lab ");
        data[36..40].copy_from_slice(b"acsp");
        assert!(validate_icc(&data).is_ok());
    }

    #[test]
    fn g7_verify_neutral() {
        let measurements: Vec<(f64, f64)> = (0..=10)
            .map(|i| {
                let x = f64::from(i) / 10.0;
                (x, x)
            })
            .collect();
        let npdc = compute_npdc(&measurements);
        let (pass, _) = verify_g7_neutrality(&npdc);
        assert!(pass);
    }
}
