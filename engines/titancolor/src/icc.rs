//! Minimal ICC profile header parser.
//!
//! Parses only the 128-byte ICC profile header (tag-free).

use crate::types::{IccProfile, IccProfileType, RenderingIntent};

/// ICC header errors.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum IccError {
    /// Data is shorter than 128 bytes.
    TooShort,
    /// Magic bytes at offset 36..40 are not `b"acsp"`.
    InvalidMagic,
    /// Profile size in header doesn't match `data.len()`.
    SizeMismatch,
    /// Profile version is neither 2.x nor 4.x.
    UnsupportedVersion(u32),
}

impl core::fmt::Display for IccError {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        match self {
            Self::TooShort => write!(f, "ICC data too short (<128 bytes)"),
            Self::InvalidMagic => write!(f, "Invalid ICC magic bytes (expected \"acsp\")"),
            Self::SizeMismatch => write!(f, "ICC header size does not match data length"),
            Self::UnsupportedVersion(v) => write!(f, "Unsupported ICC version: {v:#010x}"),
        }
    }
}

impl core::error::Error for IccError {}

const ICC_HEADER_SIZE: usize = 128;

/// Extract the 4-char colour-space signature from bytes 16–19.
///
/// # Panics
/// Never — returns `"Unkn"` for truncated data.
#[must_use]
pub fn icc_color_space(data: &[u8]) -> String {
    if data.len() < 20 {
        return String::from("Unkn");
    }
    String::from_utf8_lossy(&data[16..20]).into_owned()
}

/// Extract the Profile Connection Space from bytes 20–23.
///
/// # Panics
/// Never.
#[must_use]
pub fn icc_pcs(data: &[u8]) -> String {
    if data.len() < 24 {
        return String::from("Unkn");
    }
    String::from_utf8_lossy(&data[20..24]).into_owned()
}

/// Parse the ICC profile header (first 128 bytes).
///
/// Returns an `IccProfile` with populated metadata fields.
///
/// # Errors
/// Returns `IccError` if the data is malformed.
///
/// # Panics
/// Never.
pub fn parse_icc_header(data: &[u8]) -> Result<IccProfile, IccError> {
    validate_icc(data)?;

    let _cmm = fourcc(&data[4..8]);

    let profile_class = fourcc(&data[12..16]);
    let profile_type = match profile_class.as_str() {
        "mntr" | "scnr" | "ptnr" | "link" | "abst" => {
            if profile_class == "link" {
                IccProfileType::DeviceLink
            } else if profile_class == "abst" {
                IccProfileType::Abstract
            } else {
                IccProfileType::Icc
            }
        }
        _ => IccProfileType::Icc,
    };

    let color_space = icc_color_space(data);
    let pcs = icc_pcs(data);

    let rendering_intent_raw = u32::from_be_bytes([data[64], data[65], data[66], data[67]]);
    let rendering_intent = match rendering_intent_raw & 0x3 {
        0 => RenderingIntent::Perceptual,
        1 => RenderingIntent::RelativeColorimetric,
        2 => RenderingIntent::Saturation,
        _ => RenderingIntent::AbsoluteColorimetric,
    };

    // Bytes 40-43: profile creator signature
    let creator = fourcc(&data[44..48]);

    Ok(IccProfile {
        name: creator,
        profile_type,
        channels: color_space_bytes_to_channels(&color_space),
        color_space,
        pcs,
        rendering_intent,
        data: data[..data.len().min(ICC_HEADER_SIZE)].to_vec(),
    })
}

/// Validate ICC profile data.
///
/// Checks:
/// - Minimum length of 128 bytes
/// - Magic signature `b"acsp"` at offset 36..40
/// - Profile size matches `data.len()`
/// - Version is 2.x or 4.x
///
/// # Errors
/// Returns the first `IccError` encountered.
///
/// # Panics
/// Never.
pub fn validate_icc(data: &[u8]) -> Result<(), IccError> {
    if data.len() < ICC_HEADER_SIZE {
        return Err(IccError::TooShort);
    }

    // Magic bytes at offset 36..40 = "acsp"
    if &data[36..40] != b"acsp" {
        return Err(IccError::InvalidMagic);
    }

    let size = u32::from_be_bytes([data[0], data[1], data[2], data[3]]);
    if size as usize != data.len() {
        return Err(IccError::SizeMismatch);
    }

    let version_raw = u32::from_be_bytes([data[8], data[9], data[10], data[11]]);
    let major = version_raw >> 24;
    if major != 2 && major != 4 {
        return Err(IccError::UnsupportedVersion(version_raw));
    }

    Ok(())
}

/// Read a 4-byte ASCII tag.
fn fourcc(bytes: &[u8]) -> String {
    String::from_utf8_lossy(bytes).into_owned()
}

/// Determine the number of channels from a 4-char colour-space tag.
fn color_space_bytes_to_channels(cs: &str) -> u32 {
    match cs {
        "RGB " => 3,
        "CMYK" => 4,
        "GRAY" => 1,
        "Lab " => 3,
        "XYZ " => 3,
        "LUV " => 3,
        "Yxy " => 3,
        "HSV " => 3,
        "HLS " => 3,
        "CMY " => 3,
        _ => 3,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Build a minimal 128-byte ICC profile for testing.
    fn make_test_icc(cs: &str, pcs_tag: &str, version: u32) -> Vec<u8> {
        let mut data = vec![0u8; 128];

        // Profile size = 128
        data[0..4].copy_from_slice(&128u32.to_be_bytes());

        // Version (bytes 8-11)
        data[8..12].copy_from_slice(&version.to_be_bytes());

        // Colour space (bytes 16-19)
        data[16..20].copy_from_slice(cs.as_bytes());

        // PCS (bytes 20-23) — per ICC.1 spec
        data[20..24].copy_from_slice(pcs_tag.as_bytes());

        // Magic "acsp" (bytes 36-40)
        data[36..40].copy_from_slice(b"acsp");

        // Rendering intent (bytes 64-67): 0 = perceptual
        data[64..68].copy_from_slice(&0u32.to_be_bytes());

        data
    }

    #[test]
    fn validate_valid_icc() {
        let data = make_test_icc("RGB ", "Lab ", 0x02040000);
        assert!(validate_icc(&data).is_ok());
    }

    #[test]
    fn validate_too_short() {
        let data = vec![0u8; 64];
        assert_eq!(validate_icc(&data), Err(IccError::TooShort));
    }

    #[test]
    fn validate_bad_magic() {
        let mut data = make_test_icc("RGB ", "Lab ", 0x02040000);
        data[36..40].copy_from_slice(b"NOPE");
        assert_eq!(validate_icc(&data), Err(IccError::InvalidMagic));
    }

    #[test]
    fn validate_size_mismatch() {
        let mut data = make_test_icc("RGB ", "Lab ", 0x02040000);
        data[0..4].copy_from_slice(&256u32.to_be_bytes());
        assert_eq!(validate_icc(&data), Err(IccError::SizeMismatch));
    }

    #[test]
    fn validate_unsupported_version() {
        let data = make_test_icc("RGB ", "Lab ", 0x01000000);
        assert_eq!(
            validate_icc(&data),
            Err(IccError::UnsupportedVersion(0x01000000))
        );
    }

    #[test]
    fn parse_header_color_space() {
        let data = make_test_icc("CMYK", "Lab ", 0x04000000);
        let profile = parse_icc_header(&data).unwrap();
        assert_eq!(profile.color_space, "CMYK");
        assert_eq!(profile.channels, 4);
    }

    #[test]
    fn parse_header_pcs() {
        let data = make_test_icc("RGB ", "XYZ ", 0x02040000);
        let profile = parse_icc_header(&data).unwrap();
        assert_eq!(profile.pcs, "XYZ ");
    }

    #[test]
    fn parse_header_rendering_intent_perceptual() {
        let data = make_test_icc("RGB ", "Lab ", 0x02040000);
        let profile = parse_icc_header(&data).unwrap();
        assert_eq!(profile.rendering_intent, RenderingIntent::Perceptual);
    }

    #[test]
    fn parse_header_rendering_intent_saturation() {
        let mut data = make_test_icc("RGB ", "Lab ", 0x02040000);
        data[64..68].copy_from_slice(&2u32.to_be_bytes());
        let profile = parse_icc_header(&data).unwrap();
        assert_eq!(profile.rendering_intent, RenderingIntent::Saturation);
    }

    #[test]
    fn parse_header_profile_type_device_link() {
        let mut data = make_test_icc("RGB ", "Lab ", 0x02040000);
        data[12..16].copy_from_slice(b"link");
        let profile = parse_icc_header(&data).unwrap();
        assert!(matches!(profile.profile_type, IccProfileType::DeviceLink));
    }

    #[test]
    fn parse_header_version_4() {
        let data = make_test_icc("RGB ", "Lab ", 0x04000000);
        let profile = parse_icc_header(&data).unwrap();
        assert_eq!(profile.data.len(), 128);
    }

    #[test]
    fn color_space_rgb_channels() {
        assert_eq!(color_space_bytes_to_channels("RGB "), 3);
    }

    #[test]
    fn color_space_cmyk_channels() {
        assert_eq!(color_space_bytes_to_channels("CMYK"), 4);
    }

    #[test]
    fn color_space_gray_channels() {
        assert_eq!(color_space_bytes_to_channels("GRAY"), 1);
    }
}
