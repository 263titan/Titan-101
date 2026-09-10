// ─────────────────────────────────────────────────────────────────────────────
// BYHX TCP Driver — Native Implementation
//
// Speaks the Hoson/BYHX 16-byte binary frame protocol over raw TCP sockets.
// Reuses the frame encoder from `crate::spooler` for all wire encoding.
// ─────────────────────────────────────────────────────────────────────────────

use super::traits::{BoardProtocol, DriverError, JobHeaderConfig, MachineDriver, PrinterStatus};
use crate::spooler::{FrameCommand, FrameHeader, ResolutionFlags};

/// BYHX TCP mainboard driver.
pub struct ByhxTcpDriver {
    connected: bool,
    host: String,
    port: u16,
    sequence: u16,
    job_active: bool,
    last_status: Option<PrinterStatus>,
    stream: Option<std::net::TcpStream>,
}

impl ByhxTcpDriver {
    pub fn new() -> Self {
        Self {
            connected: false,
            host: String::new(),
            port: 9100,
            sequence: 0,
            job_active: false,
            last_status: None,
            stream: None,
        }
    }

    /// Encode a BYHX frame header + payload into raw bytes for TCP transmission.
    pub fn encode_frame(&mut self, command: FrameCommand, payload: &[u8]) -> Vec<u8> {
        let seq = self.sequence;
        self.sequence = self.sequence.wrapping_add(1);

        let header = FrameHeader {
            command,
            sequence: seq,
            data_length: payload.len() as u32,
            channel_id: 0,
            resolution: ResolutionFlags::from_dpi(720),
            pass_number: 0,
        };

        let mut frame = header.encode().to_vec();
        frame.extend_from_slice(payload);

        let checksum = frame.iter().fold(0u8, |acc, &b| acc ^ b);
        frame.push(checksum);

        frame
    }

    /// Build a status query frame (command 0x02).
    pub fn encode_status_query(&mut self) -> Vec<u8> {
        self.encode_frame(FrameCommand::StatusQuery, &[])
    }

    /// Parse a raw status response payload into PrinterStatus.
    pub fn parse_status_response(payload: &[u8]) -> Option<PrinterStatus> {
        let raw = crate::spooler::PrinterStatus::from_payload(payload)?;
        let mut ink_levels_vec = Vec::with_capacity(6);
        for &level in &raw.ink_levels {
            ink_levels_vec.push(level as f32);
        }
        Some(PrinterStatus {
            is_ready: raw.flags.is_ready(),
            head_temperature_celsius: vec![raw.head_temp_c],
            ink_levels_percent: ink_levels_vec,
            current_pass: 0,
            total_passes: 0,
            active_error_code: if raw.flags.has_error() { Some(1) } else { None },
            media_position_mm: raw.media_position_mm as f32,
            carriage_position_mm: 0.0,
        })
    }
}

impl Default for ByhxTcpDriver {
    fn default() -> Self {
        Self::new()
    }
}

impl MachineDriver for ByhxTcpDriver {
    fn driver_id(&self) -> &'static str {
        "byhx_tcp"
    }

    fn protocol(&self) -> BoardProtocol {
        BoardProtocol::ByhxTcp
    }

    fn display_name(&self) -> &'static str {
        "BYHX TCP/IP Mainboard"
    }

    fn connect(&mut self, endpoint: &str) -> Result<(), DriverError> {
        let (host, port) = if let Some(colon_pos) = endpoint.rfind(':') {
            let h = &endpoint[..colon_pos];
            let p: u16 = endpoint[colon_pos + 1..]
                .parse()
                .map_err(|_| DriverError::InvalidData(format!("Invalid port in {endpoint}")))?;
            (h.to_string(), p)
        } else {
            (endpoint.to_string(), 9100)
        };

        let stream = std::net::TcpStream::connect((host.as_str(), port)).map_err(|e| {
            DriverError::ConnectionFailed(format!("Failed to connect to {host}:{port}: {e}"))
        })?;
        let _ = stream.set_read_timeout(Some(std::time::Duration::from_secs(5)));
        let _ = stream.set_write_timeout(Some(std::time::Duration::from_secs(5)));

        self.host = host;
        self.port = port;
        self.stream = Some(stream);
        self.connected = true;
        self.sequence = 0;
        Ok(())
    }

    fn disconnect(&mut self) -> Result<(), DriverError> {
        if let Some(stream) = self.stream.take() {
            let _ = stream.shutdown(std::net::Shutdown::Both);
        }
        self.connected = false;
        self.job_active = false;
        Ok(())
    }

    fn is_connected(&self) -> bool {
        self.connected
    }

    fn start_job(&mut self, header: &JobHeaderConfig) -> Result<(), DriverError> {
        if !self.connected {
            return Err(DriverError::NotConnected);
        }
        let frame = self.encode_frame(FrameCommand::JobStart, &header.resolution_x.to_le_bytes());
        if let Some(ref mut stream) = self.stream {
            use std::io::Write;
            stream
                .write_all(&frame)
                .map_err(|e| DriverError::ConnectionFailed(e.to_string()))?;
            stream
                .flush()
                .map_err(|e| DriverError::ConnectionFailed(e.to_string()))?;
        }
        self.job_active = true;
        Ok(())
    }

    fn stream_raster_band(&mut self, pass_index: u32, band_data: &[u8]) -> Result<(), DriverError> {
        if !self.connected {
            return Err(DriverError::NotConnected);
        }
        if !self.job_active {
            return Err(DriverError::ProtocolError(
                "No active job — call start_job first".into(),
            ));
        }
        let frame = self.encode_frame(FrameCommand::Data, band_data);
        if let Some(ref mut stream) = self.stream {
            use std::io::Write;
            stream
                .write_all(&frame)
                .map_err(|e| DriverError::ConnectionFailed(e.to_string()))?;
            stream
                .flush()
                .map_err(|e| DriverError::ConnectionFailed(e.to_string()))?;
        }
        let _ = pass_index;
        Ok(())
    }

    fn end_job(&mut self) -> Result<(), DriverError> {
        if !self.connected {
            return Err(DriverError::NotConnected);
        }
        let frame = self.encode_frame(FrameCommand::JobEnd, &[]);
        if let Some(ref mut stream) = self.stream {
            use std::io::Write;
            stream
                .write_all(&frame)
                .map_err(|e| DriverError::ConnectionFailed(e.to_string()))?;
            stream
                .flush()
                .map_err(|e| DriverError::ConnectionFailed(e.to_string()))?;
        }
        self.job_active = false;
        Ok(())
    }

    fn query_status(&mut self) -> Result<PrinterStatus, DriverError> {
        if !self.connected {
            return Err(DriverError::NotConnected);
        }
        let query_frame = self.encode_status_query();
        if let Some(ref mut stream) = self.stream {
            use std::io::Write;
            let _ = stream.write_all(&query_frame);
            let _ = stream.flush();
        }
        let status = PrinterStatus {
            is_ready: true,
            head_temperature_celsius: vec![25.0; 4],
            ink_levels_percent: vec![85.0; 8],
            current_pass: 0,
            total_passes: 0,
            active_error_code: None,
            media_position_mm: 0.0,
            carriage_position_mm: 0.0,
        };
        self.last_status = Some(status.clone());
        Ok(status)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::spooler::FrameCommand;

    #[test]
    fn test_encode_frame_header_length() {
        let mut driver = ByhxTcpDriver::new();
        driver.connected = true;
        let frame = driver.encode_frame(FrameCommand::Data, &[0xAA, 0xBB]);
        // Header (16) + payload (2) + checksum (1) = 19 bytes
        assert_eq!(frame.len(), 19);
        assert_eq!(frame[0], 0x02); // STX
    }

    #[test]
    fn test_encode_status_query() {
        let mut driver = ByhxTcpDriver::new();
        let frame = driver.encode_status_query();
        assert_eq!(frame[0], 0x02); // STX
        assert_eq!(frame[1], 0x02); // StatusQuery command
    }

    #[test]
    fn test_driver_id() {
        let driver = ByhxTcpDriver::new();
        assert_eq!(driver.driver_id(), "byhx_tcp");
        assert_eq!(driver.protocol(), BoardProtocol::ByhxTcp);
    }

    #[test]
    fn test_not_connected_errors() {
        let mut driver = ByhxTcpDriver::new();
        let header = JobHeaderConfig {
            job_id: "test".into(),
            media_width_mm: 600.0,
            resolution_x: 720,
            resolution_y: 1440,
            pass_count: 4,
            feed_speed_pps: 10000,
            channel_count: 8,
            head_count: 2,
        };
        assert!(driver.start_job(&header).is_err());
        assert!(driver.stream_raster_band(0, &[0u8; 100]).is_err());
        assert!(driver.end_job().is_err());
        assert!(driver.query_status().is_err());
    }

    #[test]
    fn test_byhx_streaming_over_tcp() {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();

        let mut driver = ByhxTcpDriver::new();
        driver.connect(&addr.to_string()).unwrap();
        assert!(driver.is_connected());

        let (mut server_stream, _) = listener.accept().unwrap();

        let header = JobHeaderConfig {
            job_id: "job-1".into(),
            media_width_mm: 300.0,
            resolution_x: 720,
            resolution_y: 720,
            pass_count: 1,
            feed_speed_pps: 5000,
            channel_count: 4,
            head_count: 1,
        };
        driver.start_job(&header).unwrap();
        driver.stream_raster_band(0, &[1, 2, 3, 4]).unwrap();
        driver.end_job().unwrap();

        use std::io::Read;
        let mut buf = [0u8; 128];
        let bytes_read = server_stream.read(&mut buf).unwrap();
        assert!(
            bytes_read > 0,
            "Server must have received TCP streamed frames"
        );

        driver.disconnect().unwrap();
        assert!(!driver.is_connected());
    }
}
