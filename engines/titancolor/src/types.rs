//! Core color science types used throughout TitanColor.

/// CIE L*a*b* color.
#[derive(Debug, Clone, Copy, serde::Serialize, serde::Deserialize)]
pub struct Lab {
    pub l: f64,
    pub a: f64,
    pub b: f64,
}

/// CIE XYZ tristimulus values.
#[derive(Debug, Clone, Copy, serde::Serialize, serde::Deserialize)]
pub struct Xyz {
    pub x: f64,
    pub y: f64,
    pub z: f64,
}

/// Linear or gamma-encoded sRGB color.
#[derive(Debug, Clone, Copy, serde::Serialize, serde::Deserialize)]
pub struct Srgb {
    pub r: f64,
    pub g: f64,
    pub b: f64,
}

/// CMYK process color.
#[derive(Debug, Clone, Copy, serde::Serialize, serde::Deserialize)]
pub struct Cmyk {
    pub c: f64,
    pub m: f64,
    pub y: f64,
    pub k: f64,
}

/// ICC rendering intent stored in the profile header.
#[derive(Debug, Clone, Copy, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
pub enum RenderingIntent {
    Perceptual,
    RelativeColorimetric,
    Saturation,
    AbsoluteColorimetric,
}

/// Simplified ICC profile metadata.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct IccProfile {
    pub name: String,
    pub profile_type: IccProfileType,
    pub color_space: String,
    /// Profile Connection Space: `"Lab"` or `"XYZ"`.
    pub pcs: String,
    pub channels: u32,
    pub rendering_intent: RenderingIntent,
    /// Raw ICC profile data.
    pub data: Vec<u8>,
}

/// ICC profile classification.
#[derive(Debug, Clone, Copy, serde::Serialize, serde::Deserialize)]
pub enum IccProfileType {
    Icc,
    DeviceLink,
    Abstract,
}

/// A named spot color (e.g. Pantone, HKS).
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct SpotColor {
    pub name: String,
    pub family: String,
    pub lab: Lab,
    pub hex: String,
}
