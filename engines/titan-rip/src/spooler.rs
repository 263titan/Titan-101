//! Hoson/BYHX Printhead Controller Frame Protocol
//!
//! Implements the binary framing used by Hoson and BYHX ethernet printhead
//! controller boards. These boards accept raster data over raw TCP with a
//! 16-byte binary frame header followed by the dot-raster payload.
//!
//! # Frame Layout (16 bytes)
//!
//! ```text
//! Offset  Size  Field            Description
//! ──────  ────  ───────────────  ────────────────────────────────────────────
//!   0       1   stx              Start-of-frame marker (0x02)
//!   1       1   command          Command type (0x01 = data, 0x02 = status, ...)
//!   2       2   sequence         Little-endian u16 sequence counter
//!   4       4   data_length      Little-endian u32 payload length in bytes
//!   8       1   channel_id       Ink channel (0=C, 1=M, 2=Y, 3=K, 4=W)
//!   9       1   resolution       Resolution flags: bit0=600dpi, bit1=1200dpi
//!  10       2   pass_number      Little-endian u16 current print pass
//!  12       4   reserved         Reserved / padding (0x00)
//! ```
//!
//! # Checksum
//!
//! The frame checksum is XOR of all 16 header bytes plus XOR of every
//! byte in the payload. Appended as a single trailing byte after the payload.

/// Start-of-frame marker.
pub const STX: u8 = 0x02;

/// Command types for the frame header.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[repr(u8)]
pub enum FrameCommand {
    /// Raster data packet (C → printer).
    Data = 0x01,
    /// Status query (C → printer).
    StatusQuery = 0x02,
    /// Status response (printer → C).
    StatusResponse = 0x03,
    /// Start print job.
    JobStart = 0x10,
    /// End print job.
    JobEnd = 0x11,
    /// Abort current job.
    JobAbort = 0x12,
    /// Ink purge / cleaning cycle.
    Purge = 0x20,
    /// Head strike check.
    HeadStrike = 0x21,
}

impl FrameCommand {
    /// Convert from raw byte.
    pub fn from_u8(v: u8) -> Option<Self> {
        match v {
            0x01 => Some(Self::Data),
            0x02 => Some(Self::StatusQuery),
            0x03 => Some(Self::StatusResponse),
            0x10 => Some(Self::JobStart),
            0x11 => Some(Self::JobEnd),
            0x12 => Some(Self::JobAbort),
            0x20 => Some(Self::Purge),
            0x21 => Some(Self::HeadStrike),
            _ => None,
        }
    }
}

/// Resolution flags for the header.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ResolutionFlags(pub u8);

impl ResolutionFlags {
    pub const DPI_600: Self = Self(0x01);
    pub const DPI_1200: Self = Self(0x02);
    pub const DPI_2400: Self = Self(0x04);

    pub fn from_dpi(dpi: u32) -> Self {
        match dpi {
            0..=600 => Self::DPI_600,
            601..=1200 => Self::DPI_1200,
            _ => Self::DPI_2400,
        }
    }
}

/// A fully decoded Hoson/BYHX frame header (16 bytes).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FrameHeader {
    pub command: FrameCommand,
    pub sequence: u16,
    pub data_length: u32,
    pub channel_id: u8,
    pub resolution: ResolutionFlags,
    pub pass_number: u16,
}

impl FrameHeader {
    /// Encode this header into a 16-byte buffer.
    #[must_use]
    pub fn encode(&self) -> [u8; 16] {
        let mut buf = [0u8; 16];
        buf[0] = STX;
        buf[1] = self.command as u8;
        buf[2..4].copy_from_slice(&self.sequence.to_le_bytes());
        buf[4..8].copy_from_slice(&self.data_length.to_le_bytes());
        buf[8] = self.channel_id;
        buf[9] = self.resolution.0;
        buf[10..12].copy_from_slice(&self.pass_number.to_le_bytes());
        // buf[12..16] reserved = 0x00
        buf
    }

    /// Decode a 16-byte buffer into a frame header.
    pub fn decode(buf: &[u8; 16]) -> Option<Self> {
        if buf[0] != STX {
            return None;
        }
        let command = FrameCommand::from_u8(buf[1])?;
        let sequence = u16::from_le_bytes([buf[2], buf[3]]);
        let data_length = u32::from_le_bytes([buf[4], buf[5], buf[6], buf[7]]);
        let channel_id = buf[8];
        let resolution = ResolutionFlags(buf[9]);
        let pass_number = u16::from_le_bytes([buf[10], buf[11]]);

        Some(Self {
            command,
            sequence,
            data_length,
            channel_id,
            resolution,
            pass_number,
        })
    }

    /// Compute the checksum byte: XOR of all 16 header bytes XOR payload bytes.
    #[must_use]
    pub fn checksum(header: &[u8; 16], payload: &[u8]) -> u8 {
        let mut acc: u8 = 0;
        for &b in header.iter() {
            acc ^= b;
        }
        for &b in payload.iter() {
            acc ^= b;
        }
        acc
    }
}

/// A complete frame: header + payload + checksum byte.
#[derive(Debug, Clone)]
pub struct Frame {
    pub header: FrameHeader,
    pub payload: Vec<u8>,
}

impl Frame {
    /// Encode the full frame (header + payload + checksum) into a byte vector.
    #[must_use]
    pub fn encode_to_bytes(&self) -> Vec<u8> {
        let header_buf = self.header.encode();
        let checksum = FrameHeader::checksum(&header_buf, &self.payload);

        let mut out = Vec::with_capacity(16 + self.payload.len() + 1);
        out.extend_from_slice(&header_buf);
        out.extend_from_slice(&self.payload);
        out.push(checksum);
        out
    }

    /// Decode a frame from a byte buffer. Returns (frame, bytes_consumed).
    pub fn decode_from_bytes(buf: &[u8]) -> Option<(Self, usize)> {
        if buf.len() < 17 {
            // 16 header + 1 checksum minimum
            return None;
        }

        let mut header_buf = [0u8; 16];
        header_buf.copy_from_slice(&buf[..16]);
        let header = FrameHeader::decode(&header_buf)?;

        let data_len = header.data_length as usize;
        let total_len = 16 + data_len + 1; // header + payload + checksum
        if buf.len() < total_len {
            return None;
        }

        let payload = buf[16..16 + data_len].to_vec();
        let expected_checksum = buf[16 + data_len];
        let actual_checksum = FrameHeader::checksum(&header_buf, &payload);

        if expected_checksum != actual_checksum {
            return None;
        }

        Some((Self { header, payload }, total_len))
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
// Convenience Builders
// ═══════════════════════════════════════════════════════════════════════════════

/// Build a data frame carrying one scanline of dot raster for a single channel.
///
/// `raster_bits` is a packed bit array: each bit = 1 nozzle fire, MSB-first.
/// Width must match the physical head width (e.g. 1080 nozzles = 135 bytes).
#[must_use]
pub fn build_data_frame(
    sequence: u16,
    channel_id: u8,
    resolution: ResolutionFlags,
    pass_number: u16,
    raster_bits: &[u8],
) -> Frame {
    Frame {
        header: FrameHeader {
            command: FrameCommand::Data,
            sequence,
            data_length: raster_bits.len() as u32,
            channel_id,
            resolution,
            pass_number,
        },
        payload: raster_bits.to_vec(),
    }
}

/// Build a CMYK band frame: interleaves 4 single-channel raster bit-arrays
/// into one payload prefixed by a 4-byte channel-width header.
///
/// Output payload layout:
/// ```text
/// [0..4]   channel widths (u16 LE × 4 channels)
/// [4..]    interleaved raster bits (C, M, Y, K)
/// ```
#[must_use]
pub fn build_cmyk_band_frame(
    sequence: u16,
    resolution: ResolutionFlags,
    pass_number: u16,
    channel_rasters: [&[u8]; 4],
    widths: [u16; 4],
) -> Frame {
    let total_payload: usize = 8 + channel_rasters.iter().map(|r| r.len()).sum::<usize>();
    let mut payload = Vec::with_capacity(total_payload);

    // 4-byte channel width header
    for &w in &widths {
        payload.extend_from_slice(&w.to_le_bytes());
    }
    // Concatenate channel raster data
    for raster in &channel_rasters {
        payload.extend_from_slice(raster);
    }

    Frame {
        header: FrameHeader {
            command: FrameCommand::Data,
            sequence,
            data_length: payload.len() as u32,
            channel_id: 0xFF, // 0xFF = CMYK composite
            resolution,
            pass_number,
        },
        payload,
    }
}

/// Build a job-start frame.
#[must_use]
pub fn build_job_start_frame(
    sequence: u16,
    resolution: ResolutionFlags,
    total_passes: u16,
    width_nozzles: u16,
) -> Frame {
    let mut payload = Vec::with_capacity(8);
    payload.extend_from_slice(&total_passes.to_le_bytes());
    payload.extend_from_slice(&width_nozzles.to_le_bytes());
    payload.extend_from_slice(&[0u8; 4]); // reserved

    Frame {
        header: FrameHeader {
            command: FrameCommand::JobStart,
            sequence,
            data_length: payload.len() as u32,
            channel_id: 0,
            resolution,
            pass_number: 0,
        },
        payload,
    }
}

/// Build a job-end frame.
#[must_use]
pub fn build_job_end_frame(sequence: u16) -> Frame {
    Frame {
        header: FrameHeader {
            command: FrameCommand::JobEnd,
            sequence,
            data_length: 0,
            channel_id: 0,
            resolution: ResolutionFlags(0),
            pass_number: 0,
        },
        payload: Vec::new(),
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
// Printer Status Parsing
// ═══════════════════════════════════════════════════════════════════════════════

/// Decoded printer status from a StatusResponse frame.
#[derive(Debug, Clone)]
pub struct PrinterStatus {
    /// Ink levels per channel (0-100%).
    pub ink_levels: [u8; 6],
    /// Head temperature in Celsius.
    pub head_temp_c: f32,
    /// Media advance encoder position.
    pub media_position_mm: f64,
    /// Current status flags.
    pub flags: StatusFlags,
}

/// Printer status flags.
#[derive(Debug, Clone, Copy)]
pub struct StatusFlags(pub u8);

impl StatusFlags {
    pub const READY: Self = Self(0x00);
    pub const PRINTING: Self = Self(0x01);
    pub const PAUSED: Self = Self(0x02);
    pub const ERROR: Self = Self(0x04);
    pub const HEAD_CLEAN: Self = Self(0x08);
    pub const LOW_INK: Self = Self(0x10);

    pub fn is_ready(&self) -> bool {
        self.0 & Self::PRINTING.0 == 0 && self.0 & Self::ERROR.0 == 0
    }

    pub fn is_printing(&self) -> bool {
        self.0 & Self::PRINTING.0 != 0
    }

    pub fn has_error(&self) -> bool {
        self.0 & Self::ERROR.0 != 0
    }
}

impl PrinterStatus {
    /// Parse a status response payload (variable length).
    pub fn from_payload(payload: &[u8]) -> Option<Self> {
        if payload.len() < 16 {
            return None;
        }

        let ink_levels = [
            payload[0], payload[1], payload[2], payload[3], payload[4], payload[5],
        ];

        let head_temp_raw = u16::from_le_bytes([payload[6], payload[7]]);
        let head_temp_c = head_temp_raw as f32 / 10.0;

        let media_raw = u32::from_le_bytes([payload[8], payload[9], payload[10], payload[11]]);
        let media_position_mm = media_raw as f64 / 100.0;

        let flags = StatusFlags(payload[12]);

        Some(Self {
            ink_levels,
            head_temp_c,
            media_position_mm,
            flags,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn header_roundtrip() {
        let header = FrameHeader {
            command: FrameCommand::Data,
            sequence: 42,
            data_length: 256,
            channel_id: 0,
            resolution: ResolutionFlags::DPI_1200,
            pass_number: 3,
        };
        let encoded = header.encode();
        let decoded = FrameHeader::decode(&encoded).unwrap();
        assert_eq!(header, decoded);
    }

    #[test]
    fn stx_must_be_0x02() {
        let mut buf = [0u8; 16];
        buf[0] = STX;
        buf[1] = FrameCommand::Data as u8;
        assert!(FrameHeader::decode(&buf).is_some());

        buf[0] = 0xFF;
        assert!(FrameHeader::decode(&buf).is_none());
    }

    #[test]
    fn frame_encode_decode_roundtrip() {
        let frame = build_data_frame(1, 0, ResolutionFlags::DPI_600, 0, &[0xFF; 135]);
        let bytes = frame.encode_to_bytes();
        assert_eq!(bytes.len(), 16 + 135 + 1); // header + payload + checksum
        assert_eq!(bytes[0], STX);

        let (decoded, consumed) = Frame::decode_from_bytes(&bytes).unwrap();
        assert_eq!(consumed, bytes.len());
        assert_eq!(decoded.header.command, FrameCommand::Data);
        assert_eq!(decoded.header.sequence, 1);
        assert_eq!(decoded.payload, vec![0xFF; 135]);
    }

    #[test]
    fn frame_checksum_detection() {
        let frame = build_data_frame(1, 0, ResolutionFlags::DPI_600, 0, &[0xAA; 10]);
        let mut bytes = frame.encode_to_bytes();
        // Corrupt a payload byte
        bytes[16] ^= 0xFF;
        assert!(
            Frame::decode_from_bytes(&bytes).is_none(),
            "corrupted frame should fail checksum"
        );
    }

    #[test]
    fn cmyk_band_frame_payload_layout() {
        let c_raster = vec![0xFF; 10];
        let m_raster = vec![0x0F; 10];
        let y_raster = vec![0xF0; 10];
        let k_raster = vec![0x00; 10];

        let frame = build_cmyk_band_frame(
            1,
            ResolutionFlags::DPI_1200,
            0,
            [&c_raster, &m_raster, &y_raster, &k_raster],
            [80, 80, 80, 80],
        );

        // Payload = 8 bytes width header + 4×10 bytes = 48
        assert_eq!(frame.payload.len(), 48);
        assert_eq!(frame.header.channel_id, 0xFF); // CMYK composite

        // Verify width header
        let w0 = u16::from_le_bytes([frame.payload[0], frame.payload[1]]);
        assert_eq!(w0, 80);
    }

    #[test]
    fn job_start_frame() {
        let frame = build_job_start_frame(0, ResolutionFlags::DPI_1200, 4, 1080);
        assert_eq!(frame.header.command, FrameCommand::JobStart);
        assert_eq!(frame.payload.len(), 8);
        let passes = u16::from_le_bytes([frame.payload[0], frame.payload[1]]);
        assert_eq!(passes, 4);
    }

    #[test]
    fn job_end_frame() {
        let frame = build_job_end_frame(100);
        assert_eq!(frame.header.command, FrameCommand::JobEnd);
        assert_eq!(frame.payload.len(), 0);
        assert_eq!(frame.header.sequence, 100);
    }

    #[test]
    fn printer_status_parse() {
        let mut payload = vec![0u8; 20];
        payload[0] = 85; // C ink
        payload[1] = 90; // M ink
        payload[2] = 75; // Y ink
        payload[3] = 95; // K ink
        payload[4] = 100; // White
        payload[5] = 50; // Varnish
        let temp_raw = (42.5_f32 * 10.0) as u16;
        payload[6..8].copy_from_slice(&temp_raw.to_le_bytes());
        let pos_raw = (150.00_f64 * 100.0) as u32;
        payload[8..12].copy_from_slice(&pos_raw.to_le_bytes());
        payload[12] = StatusFlags::PRINTING.0;

        let status = PrinterStatus::from_payload(&payload).unwrap();
        assert_eq!(status.ink_levels[0], 85);
        assert!((status.head_temp_c - 42.5).abs() < 0.1);
        assert!((status.media_position_mm - 150.0).abs() < 0.1);
        assert!(status.flags.is_printing());
        assert!(!status.flags.is_ready());
    }

    #[test]
    fn resolution_from_dpi() {
        assert_eq!(ResolutionFlags::from_dpi(300), ResolutionFlags::DPI_600);
        assert_eq!(ResolutionFlags::from_dpi(600), ResolutionFlags::DPI_600);
        assert_eq!(ResolutionFlags::from_dpi(601), ResolutionFlags::DPI_1200);
        assert_eq!(ResolutionFlags::from_dpi(1200), ResolutionFlags::DPI_1200);
        assert_eq!(ResolutionFlags::from_dpi(1201), ResolutionFlags::DPI_2400);
    }

    #[test]
    fn command_from_u8_all_variants() {
        assert_eq!(FrameCommand::from_u8(0x01), Some(FrameCommand::Data));
        assert_eq!(FrameCommand::from_u8(0x02), Some(FrameCommand::StatusQuery));
        assert_eq!(
            FrameCommand::from_u8(0x03),
            Some(FrameCommand::StatusResponse)
        );
        assert_eq!(FrameCommand::from_u8(0x10), Some(FrameCommand::JobStart));
        assert_eq!(FrameCommand::from_u8(0x11), Some(FrameCommand::JobEnd));
        assert_eq!(FrameCommand::from_u8(0x12), Some(FrameCommand::JobAbort));
        assert_eq!(FrameCommand::from_u8(0x20), Some(FrameCommand::Purge));
        assert_eq!(FrameCommand::from_u8(0x21), Some(FrameCommand::HeadStrike));
        assert_eq!(FrameCommand::from_u8(0xFF), None);
    }

    #[test]
    fn insufficient_buffer_returns_none() {
        let short = [0u8; 10];
        assert!(Frame::decode_from_bytes(&short).is_none());
    }
}
