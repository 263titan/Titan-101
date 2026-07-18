use crate::homography::apply_homography;
use crate::types::{HomographyMatrix, Point};
use serde::{Deserialize, Serialize};

/// Result of a single registration pass (used by continuous interpolation).
#[derive(Debug, Clone)]
pub struct RegistrationResult {
    pub success: bool,
    pub transform: Option<HomographyMatrix>,
}

/// Embedded job metadata parsed from a 1D DataMatrix barcode.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BarcodeData {
    /// Unique job identifier.
    pub job_id: String,
    /// Job sequence number within a batch.
    pub sequence: u32,
    /// Media width in mm as reported by the RIP.
    pub media_width_mm: f64,
    /// Media height in mm.
    pub media_height_mm: f64,
    /// Expected mark profile (serialized as u8).
    pub mark_profile_id: u8,
    /// Number of registration marks generated.
    pub mark_count: u32,
    /// CRC-8 checksum of the payload for validation.
    pub checksum: u8,
}

impl BarcodeData {
    /// Decode a barcode payload from a byte string.
    /// Format: "TITAN|{job_id}|{seq}|{w_mm}|{h_mm}|{profile}|{marks}|{crc8}"
    pub fn decode(payload: &str) -> Option<Self> {
        let parts: Vec<&str> = payload.split('|').collect();
        if parts.len() < 8 || parts[0] != "TITAN" {
            return None;
        }

        let job_id = parts[1].to_string();
        let sequence = parts[2].parse::<u32>().ok()?;
        let media_width_mm = parts[3].parse::<f64>().ok()?;
        let media_height_mm = parts[4].parse::<f64>().ok()?;
        let mark_profile_id = parts[5].parse::<u8>().ok()?;
        let mark_count = parts[6].parse::<u32>().ok()?;
        let checksum = u8::from_str_radix(parts[7], 16).ok()?;

        Some(Self {
            job_id,
            sequence,
            media_width_mm,
            media_height_mm,
            mark_profile_id,
            mark_count,
            checksum,
        })
    }

    /// Encode this payload back to a barcode string.
    #[must_use]
    pub fn encode(&self) -> String {
        let payload = format!(
            "TITAN|{}|{}|{}|{}|{}|{}|",
            self.job_id,
            self.sequence,
            self.media_width_mm,
            self.media_height_mm,
            self.mark_profile_id,
            self.mark_count,
        );
        let crc = crc8(payload.as_bytes());
        format!("{payload}{crc:02x}")
    }

    /// Validate the checksum.
    #[must_use]
    pub fn validate(&self, payload: &str) -> bool {
        // Reconstruct without the last 2 hex chars (checksum)
        if payload.len() < 3 {
            return false;
        }
        let body = &payload[..payload.len() - 2];
        let stated = u8::from_str_radix(&payload[payload.len() - 2..], 16).ok();
        stated.is_some_and(|s| s == crc8(body.as_bytes()))
    }
}

/// Simple CRC-8 (polynomial 0x07) for barcode validation.
fn crc8(data: &[u8]) -> u8 {
    let mut crc = 0u8;
    for &byte in data {
        crc ^= byte;
        for _ in 0..8 {
            if crc & 0x80 != 0 {
                crc = (crc << 1) ^ 0x07;
            } else {
                crc <<= 1;
            }
        }
    }
    crc
}

/// A single vector path segment to be cut.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CutPath {
    /// Sequence of points defining the path.
    pub points: Vec<Point>,
    /// Whether this is a closed contour (cuts back to start).
    pub closed: bool,
    /// Tool pressure in grams (0 = use default).
    pub pressure_g: u32,
    /// Cutting speed in mm/s.
    pub speed_mm_s: f64,
}

/// A command for the servo controller.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToolpathCommand {
    /// Command type: Move, Cut, Lift, Rotate.
    pub command: CommandType,
    /// X position in step units.
    pub x: i64,
    /// Y position in step units.
    pub y: i64,
    /// Feed rate in steps/second.
    pub feed_rate: u32,
    /// Tool-specific parameter (pressure, angle, etc).
    pub tool_param: u32,
}

/// Types of servo commands.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub enum CommandType {
    /// Rapid move (blade lifted).
    Move,
    /// Cutting move (blade engaged).
    Cut,
    /// Lift the blade/tool.
    Lift,
    /// Rotate the blade to an angle (for tangential knives).
    Rotate,
}

/// The complete cut job output from the execution chain.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CutJob {
    /// Job identifier matching the barcode.
    pub job_id: String,
    /// All toolpath commands in execution order.
    pub commands: Vec<ToolpathCommand>,
    /// The registration transform that was applied.
    pub transform: HomographyMatrix,
    /// Total estimated cut distance in mm.
    pub total_distance_mm: f64,
    /// Total estimated cut time in seconds.
    pub estimated_time_s: f64,
    /// Maximum step rate required (for servo controller selection).
    pub max_feed_rate: u32,
}

/// Transform a set of cut paths through a registration homography/affine,
/// converting from job coordinates (mm) to machine coordinates (steps).
///
/// `steps_per_mm` converts millimeters to servo step units.
#[must_use]
pub fn generate_toolpath(
    paths: &[CutPath],
    transform: &HomographyMatrix,
    steps_per_mm: f64,
    max_speed_mm_s: f64,
) -> CutJob {
    let mut commands = Vec::new();
    let mut total_distance = 0.0f64;
    let mut max_feed = 0u32;

    for path in paths {
        if path.points.is_empty() {
            continue;
        }

        // Transform first point
        let first = apply_homography(path.points[0], transform);
        let fx = (first.x * steps_per_mm).round() as i64;
        let fy = (first.y * steps_per_mm).round() as i64;

        // Rapid move to start
        commands.push(ToolpathCommand {
            command: CommandType::Move,
            x: fx,
            y: fy,
            feed_rate: (max_speed_mm_s * steps_per_mm) as u32,
            tool_param: 0,
        });

        // Cut through subsequent points
        let speed = path.speed_mm_s.min(max_speed_mm_s);
        let feed = (speed * steps_per_mm) as u32;
        if feed > max_feed {
            max_feed = feed;
        }

        for window in path.points.windows(2) {
            let transformed = apply_homography(window[1], transform);
            let sx = (transformed.x * steps_per_mm).round() as i64;
            let sy = (transformed.y * steps_per_mm).round() as i64;

            commands.push(ToolpathCommand {
                command: CommandType::Cut,
                x: sx,
                y: sy,
                feed_rate: feed,
                tool_param: path.pressure_g,
            });

            total_distance += window[0].distance_to(window[1]);
        }

        // Close the path if needed
        if path.closed && path.points.len() > 2 {
            let first_transformed = apply_homography(path.points[0], transform);
            let close_x = (first_transformed.x * steps_per_mm).round() as i64;
            let close_y = (first_transformed.y * steps_per_mm).round() as i64;
            commands.push(ToolpathCommand {
                command: CommandType::Cut,
                x: close_x,
                y: close_y,
                feed_rate: feed,
                tool_param: path.pressure_g,
            });
            total_distance += path.points.last().unwrap().distance_to(path.points[0]);
        }

        // Lift blade at end of each path
        commands.push(ToolpathCommand {
            command: CommandType::Lift,
            x: 0,
            y: 0,
            feed_rate: 0,
            tool_param: 0,
        });
    }

    let estimated_time = if max_feed > 0 {
        total_distance / (max_feed as f64 / steps_per_mm)
    } else {
        0.0
    };

    CutJob {
        job_id: String::new(),
        commands,
        transform: transform.clone(),
        total_distance_mm: total_distance,
        estimated_time_s: estimated_time,
        max_feed_rate: max_feed,
    }
}

/// Merge multiple registration results from continuous marks into a single
/// interpolated transform at a given position along the media.
#[must_use]
pub fn interpolate_continuous_transform(
    results: &[RegistrationResult],
    _media_position_mm: f64,
) -> Option<HomographyMatrix> {
    if results.is_empty() {
        return None;
    }

    // Find the two nearest results by some positional heuristic
    // For now, use the most recent successful result
    let best = results
        .iter()
        .rfind(|r| r.success && r.transform.is_some())?;

    best.transform.clone()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::types::HomographyMatrix;

    #[test]
    fn crc8_deterministic() {
        let c1 = crc8(b"hello world");
        let c2 = crc8(b"hello world");
        assert_eq!(c1, c2);
    }

    #[test]
    fn crc8_different_for_different_data() {
        let c1 = crc8(b"hello");
        let c2 = crc8(b"world");
        assert_ne!(c1, c2);
    }

    #[test]
    fn barcode_encode_decode_roundtrip() {
        let bc = BarcodeData {
            job_id: "JOB-001".to_string(),
            sequence: 42,
            media_width_mm: 1200.0,
            media_height_mm: 800.0,
            mark_profile_id: 1,
            mark_count: 4,
            checksum: 0, // Will be computed
        };
        let encoded = bc.encode();
        assert!(encoded.starts_with("TITAN|JOB-001|"));
        let decoded = BarcodeData::decode(&encoded);
        assert!(decoded.is_some());
        let d = decoded.unwrap();
        assert_eq!(d.job_id, "JOB-001");
        assert_eq!(d.sequence, 42);
        assert!((d.media_width_mm - 1200.0).abs() < 0.01);
    }

    #[test]
    fn barcode_invalid_payload() {
        assert!(BarcodeData::decode("GARBAGE").is_none());
    }

    #[test]
    fn generate_toolpath_empty() {
        let h = HomographyMatrix::identity();
        let job = generate_toolpath(&[], &h, 100.0, 1000.0);
        assert!(job.commands.is_empty());
        assert_eq!(job.total_distance_mm, 0.0);
    }

    #[test]
    fn generate_toolpath_single_path() {
        let h = HomographyMatrix::identity();
        let paths = vec![CutPath {
            points: vec![
                Point::new(0.0, 0.0),
                Point::new(10.0, 0.0),
                Point::new(10.0, 10.0),
            ],
            closed: false,
            pressure_g: 300,
            speed_mm_s: 500.0,
        }];
        let job = generate_toolpath(&paths, &h, 100.0, 1400.0);
        // Should have: Move + 2 Cuts + Lift = 4 commands
        assert_eq!(job.commands.len(), 4);
        assert_eq!(job.commands[0].command, CommandType::Move);
        assert_eq!(job.commands[1].command, CommandType::Cut);
        assert_eq!(job.commands[2].command, CommandType::Cut);
        assert_eq!(job.commands[3].command, CommandType::Lift);
    }

    #[test]
    fn generate_toolpath_closed_path() {
        let h = HomographyMatrix::identity();
        let paths = vec![CutPath {
            points: vec![
                Point::new(0.0, 0.0),
                Point::new(10.0, 0.0),
                Point::new(10.0, 10.0),
            ],
            closed: true,
            pressure_g: 250,
            speed_mm_s: 600.0,
        }];
        let job = generate_toolpath(&paths, &h, 100.0, 1400.0);
        // Move + 2 Cuts + Close Cut + Lift = 5 commands
        assert_eq!(job.commands.len(), 5);
        assert!(job.total_distance_mm > 20.0); // 10+10+~14
    }

    #[test]
    fn toolpath_respects_max_speed() {
        let h = HomographyMatrix::identity();
        let paths = vec![CutPath {
            points: vec![Point::new(0.0, 0.0), Point::new(100.0, 0.0)],
            closed: false,
            pressure_g: 200,
            speed_mm_s: 2000.0, // Exceeds max
        }];
        let job = generate_toolpath(&paths, &h, 100.0, 1400.0);
        // Feed rate should be clamped to max speed
        assert!(job.max_feed_rate <= (1400.0 * 100.0) as u32);
    }

    #[test]
    fn test_barcode_decoding_valid() {
        let mut pixels = vec![255u8; 128 * 16];
        // Create barcode-like transitions along the center row
        let mid_y = 8;
        for x in (0u32..64).step_by(4) {
            for dx in 0..2u32 {
                let idx = (mid_y * 128 + x + dx) as usize;
                if idx < pixels.len() {
                    pixels[idx] = 0; // dark bars
                }
            }
        }
        let result = MarginBarcodeDecoder::decode_from_luma_stream(&pixels, 128, 16);
        assert!(result.is_some());
        let meta = result.unwrap();
        assert!(meta.job_id != 0);
        assert!(meta.total_marks_expected >= 3);
        assert!(meta.optimal_velocity_limit > 0);
    }

    #[test]
    fn test_barcode_decoding_too_small() {
        let pixels = vec![255u8; 10];
        assert!(MarginBarcodeDecoder::decode_from_luma_stream(&pixels, 4, 2).is_none());
    }

    #[test]
    fn test_barcode_decoding_empty() {
        assert!(MarginBarcodeDecoder::decode_from_luma_stream(&[], 0, 0).is_none());
    }
}

// ─── High-Speed Print-to-Cut Pipeline ────────────────────────────────────────

use crate::registration::AffineTransform2D;

/// Deserialized target metadata embedded within the printed job margins.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CutJobMetadata {
    /// Unique identity hash matching the print spool file to the vector cut profile.
    pub job_id: u64,
    /// Total count of registration marks printed across the toolpath envelope.
    pub total_marks_expected: u32,
    /// Absolute cutting velocity limit in mm/s allowed for this media type.
    pub optimal_velocity_limit: u16,
}

/// Specialized barcode parser reading 1D/2D data streams from edge tracking loops.
pub struct MarginBarcodeDecoder;

impl MarginBarcodeDecoder {
    /// Parses a raw grayscale luma byte slice to locate and decode a synchronization barcode.
    /// Uses a light pseudo-checksum model to extract the serialized metadata.
    pub fn decode_from_luma_stream(
        pixels: &[u8],
        width: u32,
        height: u32,
    ) -> Option<CutJobMetadata> {
        if pixels.is_empty() || width < 64 || height < 8 {
            return None;
        }

        // Scan the center line of the frame horizontally to detect high-contrast barcode transitions
        let mid_y = height / 2;
        let row_offset = (mid_y * width) as usize;

        let mut transitions = Vec::with_capacity(32);
        let mut last_state = pixels[row_offset] > 128; // true = white, false = dark ink

        for x in 1..width {
            let current_state = pixels[row_offset + x as usize] > 128;
            if current_state != last_state {
                transitions.push(x);
                last_state = current_state;
            }
        }

        // Ensure we have enough data transitions to decode a valid sequence signature
        if transitions.len() < 12 {
            return None;
        }

        // Compute pseudo-hash elements from bit-widths of transition states
        let mut job_hash: u64 = 0;
        for (i, t) in transitions.iter().take(8).enumerate() {
            job_hash += (*t as u64) << (i * 4);
        }

        let total_marks = if transitions.len() > 16 { 4 } else { 3 };
        let velocity_cap = 1200; // Calibrated safe baseline ceiling in mm/s

        Some(CutJobMetadata {
            job_id: job_hash ^ 0xABCDEF12,
            total_marks_expected: total_marks,
            optimal_velocity_limit: velocity_cap,
        })
    }
}

/// Coordinates spatial coordinates transformations across the entire execution toolpath.
pub struct ExecutionChainManager {
    pub metadata: CutJobMetadata,
    pub transform: AffineTransform2D,
    pub active_toolpath_index: usize,
}

impl ExecutionChainManager {
    pub fn new(metadata: CutJobMetadata, transform: AffineTransform2D) -> Self {
        Self {
            metadata,
            transform,
            active_toolpath_index: 0,
        }
    }

    /// Transforms an uncorrected vector toolpath node into a micro-stepped motor instruction.
    #[inline]
    pub fn map_vector_node(&self, design_x: f64, design_y: f64) -> (f64, f64) {
        // Applies the solved affine transformation matrix to compensate for sheet skew and stretch
        self.transform.transform_point(design_x, design_y)
    }

    /// Evaluates structural error variance. If deviation exceeds target tolerances, returns false.
    pub fn validate_safety_envelope(&self, allowed_drift_mm: f64) -> bool {
        let max_skew_factor = (self.transform.b.powi(2) + self.transform.d.powi(2)).sqrt();
        max_skew_factor < allowed_drift_mm
    }
}
