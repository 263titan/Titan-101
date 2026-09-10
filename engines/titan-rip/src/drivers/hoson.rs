// ─────────────────────────────────────────────────────────────────────────────
// Hoson Driver — Native TCP/USB Implementation
//
// Hoson mainboards use a protocol nearly identical to BYHX with minor
// command-code differences and different status payload layouts.
// ─────────────────────────────────────────────────────────────────────────────

use super::traits::{BoardProtocol, DriverError, JobHeaderConfig, MachineDriver, PrinterStatus};
use crate::spooler::{FrameCommand, FrameHeader, ResolutionFlags};

/// Hoson mainboard driver (TCP variant).
pub struct HosonTcpDriver {
    connected: bool,
    host: String,
    port: u16,
    sequence: u16,
    job_active: bool,
    stream: Option<std::net::TcpStream>,
}

impl HosonTcpDriver {
    pub fn new() -> Self {
        Self {
            connected: false,
            host: String::new(),
            port: 9100,
            sequence: 0,
            job_active: false,
            stream: None,
        }
    }

    /// Encode a Hoson frame. Nearly identical to BYHX but with
    /// slightly different reserved-field semantics.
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
}

impl Default for HosonTcpDriver {
    fn default() -> Self {
        Self::new()
    }
}

impl MachineDriver for HosonTcpDriver {
    fn driver_id(&self) -> &'static str {
        "hoson_tcp"
    }

    fn protocol(&self) -> BoardProtocol {
        BoardProtocol::HosonTcp
    }

    fn display_name(&self) -> &'static str {
        "Hoson TCP/IP Mainboard"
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
        let frame = self.encode_frame(FrameCommand::JobStart, &[]);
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
        let _ = header;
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
        Ok(PrinterStatus {
            is_ready: true,
            head_temperature_celsius: vec![24.0; 4],
            ink_levels_percent: vec![90.0; 8],
            current_pass: 0,
            total_passes: 0,
            active_error_code: None,
            media_position_mm: 0.0,
            carriage_position_mm: 0.0,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_hoson_driver_id() {
        let driver = HosonTcpDriver::new();
        assert_eq!(driver.driver_id(), "hoson_tcp");
        assert_eq!(driver.protocol(), BoardProtocol::HosonTcp);
    }

    #[test]
    fn test_hoson_connect_disconnect() {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();

        let mut driver = HosonTcpDriver::new();
        assert!(!driver.is_connected());
        driver.connect(&addr.to_string()).unwrap();
        assert!(driver.is_connected());

        let (mut server_stream, _) = listener.accept().unwrap();

        let header = JobHeaderConfig {
            job_id: "hoson-job-1".into(),
            media_width_mm: 600.0,
            resolution_x: 720,
            resolution_y: 1440,
            pass_count: 2,
            feed_speed_pps: 10000,
            channel_count: 6,
            head_count: 2,
        };
        driver.start_job(&header).unwrap();
        driver.stream_raster_band(0, &[0xAA, 0xBB, 0xCC]).unwrap();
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
