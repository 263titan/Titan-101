//! Substrate reflectance lookup tables for spectral estimation.
//!
//! Returns per-band (36-band, 380–730nm) baseline reflectance for known substrates.

use titancolor::spectral::SPECTRAL_BANDS;

/// Get baseline reflectance curve for a named substrate.
///
/// Falls back to generic coated paper if `id` is unknown or empty.
#[must_use]
pub fn get_substrate_reflectance(id: &str) -> [f32; SPECTRAL_BANDS] {
    match id {
        "coated_white" | "c1s" | "c2s" => COATED_WHITE,
        "uncoated_white" | "u1" => UNCOATED_WHITE,
        "matte_white" | "matte" => MATTE_WHITE,
        "clear_acrylic" | "clear" => CLEAR_ACRYLIC,
        "dark_cardboard" | "kraft" | "corrugated" => DARK_CARDBOARD,
        "silver_met" | "silver" | "metallized" => SILVER_METALLIC,
        _ => COATED_WHITE,
    }
}

/// Generic coated white paper — high reflectance, slight OBA kick in UV.
const COATED_WHITE: [f32; SPECTRAL_BANDS] = [
    0.88, 0.89, 0.91, 0.92, 0.93, 0.94, 0.95, 0.95, 0.95, 0.95, 0.95, 0.95, 0.95, 0.95, 0.95, 0.95,
    0.95, 0.95, 0.95, 0.95, 0.95, 0.95, 0.95, 0.95, 0.94, 0.94, 0.94, 0.94, 0.93, 0.93, 0.93, 0.92,
    0.92, 0.92, 0.92, 0.91,
];

/// Uncoated white paper — slightly lower reflectance, no OBA.
const UNCOATED_WHITE: [f32; SPECTRAL_BANDS] = [
    0.80, 0.81, 0.83, 0.85, 0.87, 0.88, 0.89, 0.90, 0.90, 0.90, 0.90, 0.90, 0.90, 0.90, 0.90, 0.90,
    0.90, 0.90, 0.90, 0.90, 0.90, 0.90, 0.90, 0.90, 0.89, 0.89, 0.89, 0.89, 0.88, 0.88, 0.88, 0.88,
    0.87, 0.87, 0.87, 0.87,
];

/// Matte white — flat finish, high lightness, diffuse scattering.
const MATTE_WHITE: [f32; SPECTRAL_BANDS] = [
    0.84, 0.85, 0.87, 0.89, 0.90, 0.91, 0.92, 0.92, 0.92, 0.92, 0.92, 0.92, 0.92, 0.92, 0.92, 0.92,
    0.92, 0.92, 0.92, 0.92, 0.92, 0.92, 0.92, 0.92, 0.91, 0.91, 0.91, 0.91, 0.90, 0.90, 0.90, 0.90,
    0.89, 0.89, 0.89, 0.89,
];

/// Clear acrylic — high transmittance, low visible absorption.
const CLEAR_ACRYLIC: [f32; SPECTRAL_BANDS] = [
    0.92, 0.92, 0.93, 0.93, 0.93, 0.93, 0.93, 0.93, 0.93, 0.93, 0.93, 0.93, 0.93, 0.93, 0.93, 0.93,
    0.93, 0.93, 0.93, 0.93, 0.93, 0.93, 0.93, 0.93, 0.93, 0.93, 0.93, 0.93, 0.93, 0.93, 0.92, 0.92,
    0.92, 0.92, 0.92, 0.92,
];

/// Dark brown cardboard — low reflectance across spectrum.
const DARK_CARDBOARD: [f32; SPECTRAL_BANDS] = [
    0.25, 0.26, 0.28, 0.30, 0.32, 0.34, 0.36, 0.37, 0.38, 0.38, 0.38, 0.38, 0.38, 0.38, 0.38, 0.38,
    0.38, 0.38, 0.38, 0.38, 0.38, 0.37, 0.37, 0.37, 0.36, 0.36, 0.35, 0.35, 0.34, 0.34, 0.33, 0.33,
    0.32, 0.32, 0.31, 0.31,
];

/// Silver metallized film — specular, high mid-spectrum reflectance.
const SILVER_METALLIC: [f32; SPECTRAL_BANDS] = [
    0.60, 0.62, 0.65, 0.68, 0.72, 0.76, 0.80, 0.83, 0.85, 0.86, 0.87, 0.88, 0.88, 0.88, 0.88, 0.88,
    0.88, 0.88, 0.88, 0.88, 0.87, 0.87, 0.87, 0.86, 0.86, 0.85, 0.84, 0.83, 0.82, 0.81, 0.80, 0.79,
    0.78, 0.77, 0.76, 0.75,
];

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn all_tables_correct_length() {
        assert_eq!(COATED_WHITE.len(), SPECTRAL_BANDS);
        assert_eq!(UNCOATED_WHITE.len(), SPECTRAL_BANDS);
        assert_eq!(MATTE_WHITE.len(), SPECTRAL_BANDS);
        assert_eq!(CLEAR_ACRYLIC.len(), SPECTRAL_BANDS);
        assert_eq!(DARK_CARDBOARD.len(), SPECTRAL_BANDS);
        assert_eq!(SILVER_METALLIC.len(), SPECTRAL_BANDS);
    }

    #[test]
    fn unknown_substrate_falls_back_to_coated() {
        let expected = get_substrate_reflectance("coated_white");
        let fallback = get_substrate_reflectance("unknown_thing");
        assert_eq!(expected, fallback);
    }

    #[test]
    fn empty_substrate_falls_back_to_coated() {
        let expected = get_substrate_reflectance("coated_white");
        let fallback = get_substrate_reflectance("");
        assert_eq!(expected, fallback);
    }

    #[test]
    fn coated_white_is_bright() {
        let avg: f32 = COATED_WHITE.iter().sum::<f32>() / SPECTRAL_BANDS as f32;
        assert!(avg > 0.85);
    }

    #[test]
    fn dark_cardboard_is_dark() {
        let avg: f32 = DARK_CARDBOARD.iter().sum::<f32>() / SPECTRAL_BANDS as f32;
        assert!(avg < 0.45);
    }

    #[test]
    fn clear_acrylic_is_very_bright() {
        let avg: f32 = CLEAR_ACRYLIC.iter().sum::<f32>() / SPECTRAL_BANDS as f32;
        assert!(avg > 0.90);
    }

    #[test]
    fn metal_has_more_spectral_contrast_than_paper() {
        let metal_range: f32 = SILVER_METALLIC[18] - SILVER_METALLIC[0];
        let paper_range: f32 = UNCOATED_WHITE[18] - UNCOATED_WHITE[0];
        assert!(
            metal_range > paper_range,
            "metal contrast {metal_range} should exceed paper contrast {paper_range}"
        );
    }
}
