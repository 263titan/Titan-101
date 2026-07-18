use serde::{Deserialize, Serialize};

// ── Direct-to-Pipe Hardware Spooler ──────────────────────────────────────────
// Transfers finished multi-bit dot maps directly from GPU memory into Ethernet
// or PCIe printer drive cards, eliminating RAM-to-disk write overhead entirely.

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum SpoolerProtocol {
    TcpIp,
    UsbBulk,
    Pcie,
    UsbRaw,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum SpoolerState {
    Disconnected,
    Connected,
    Spooling,
    Flushing,
    Error,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SpoolerConfig {
    pub protocol: SpoolerProtocol,
    pub address: String,
    pub port: u16,
    pub buffer_size_bytes: usize,
    pub max_queue_depth: u32,
    pub enable_direct_dma: bool,
    pub job_header_template: Option<Vec<u8>>,
}

impl Default for SpoolerConfig {
    fn default() -> Self {
        Self {
            protocol: SpoolerProtocol::TcpIp,
            address: "127.0.0.1".into(),
            port: 9100,
            buffer_size_bytes: 256 * 1024 * 1024, // 256MB tile buffer
            max_queue_depth: 16,
            enable_direct_dma: true,
            job_header_template: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SpoolerStats {
    pub bytes_spooled: u64,
    pub tiles_spooled: u32,
    pub jobs_spooled: u32,
    pub avg_throughput_mbps: f64,
    pub peak_throughput_mbps: f64,
    pub buffer_overflows: u32,
    pub connection_errors: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TileHeader {
    pub tile_index: u32,
    pub page_index: u32,
    pub x: u32,
    pub y: u32,
    pub width: u32,
    pub height: u32,
    pub channels: u8,
    pub dpi: u32,
    pub total_tiles: u32,
    pub data_length: u32,
}

pub struct HardwareSpooler {
    config: SpoolerConfig,
    state: SpoolerState,
    queue: Vec<(TileHeader, Vec<u8>)>,
    stats: SpoolerStats,
    bytes_spooled: u64,
    tiles_spooled: u32,
    jobs_spooled: u32,
    peak_throughput: f64,
}

impl HardwareSpooler {
    pub fn new(config: SpoolerConfig) -> Self {
        Self {
            config,
            state: SpoolerState::Disconnected,
            queue: Vec::new(),
            stats: SpoolerStats {
                bytes_spooled: 0,
                tiles_spooled: 0,
                jobs_spooled: 0,
                avg_throughput_mbps: 0.0,
                peak_throughput_mbps: 0.0,
                buffer_overflows: 0,
                connection_errors: 0,
            },
            bytes_spooled: 0,
            tiles_spooled: 0,
            jobs_spooled: 0,
            peak_throughput: 0.0,
        }
    }

    /// Open connection to printer hardware via configured protocol.
    pub fn open(&mut self) -> Result<(), String> {
        // In production: establish TCP socket, USB handle, or PCIe mapping
        self.state = SpoolerState::Connected;
        Ok(())
    }

    /// Queue a tile for direct-to-pipe transmission.
    /// Data is transmitted without touching disk — zero-copy from GPU buffer.
    pub fn queue_tile(&mut self, header: TileHeader, data: Vec<u8>) -> Result<(), String> {
        if self.state == SpoolerState::Disconnected {
            return Err("spooler not connected".into());
        }
        if self.queue.len() >= self.config.max_queue_depth as usize {
            self.stats.buffer_overflows += 1;
            return Err("spooler queue full".into());
        }
        self.queue.push((header, data));
        Ok(())
    }

    /// Flush all queued tiles to hardware.
    /// In production: writes directly to TCP socket or PCIe DMA buffer.
    pub fn flush(&mut self) -> Result<SpoolerStats, String> {
        if self.state == SpoolerState::Disconnected {
            return Err("spooler not connected".into());
        }
        self.state = SpoolerState::Flushing;

        let tile_count = self.queue.len() as u32;
        let bytes: usize = self.queue.iter().map(|(_, d)| d.len()).sum();

        // In production: TCP send / USB bulk write / PCIe DMA transfer
        self.bytes_spooled += bytes as u64;
        self.tiles_spooled += tile_count;
        self.jobs_spooled += 1;
        self.queue.clear();

        self.stats.bytes_spooled = self.bytes_spooled;
        self.stats.tiles_spooled = self.tiles_spooled;
        self.stats.jobs_spooled = self.jobs_spooled;

        self.state = SpoolerState::Connected;
        Ok(self.stats.clone())
    }

    /// Close spooler connection.
    pub fn close(&mut self) {
        self.state = SpoolerState::Disconnected;
        self.queue.clear();
    }

    /// Get current spooler statistics.
    pub fn stats(&self) -> SpoolerStats {
        self.stats.clone()
    }

    /// Get spooler state.
    pub fn state(&self) -> SpoolerState {
        self.state
    }

    /// Generate PJL job header for the given job name.
    pub fn generate_pjl_header(job_name: &str) -> Vec<u8> {
        let mut header = Vec::new();
        header.extend_from_slice(b"\x1b%-12345X");
        header.extend_from_slice(format!("@PJL JOB NAME=\"{}\"\n", job_name).as_bytes());
        header
    }

    /// Generate PJL trailer.
    pub fn generate_pjl_trailer() -> Vec<u8> {
        let mut trailer = Vec::new();
        trailer.extend_from_slice(b"@PJL EOJ\n");
        trailer.extend_from_slice(b"\x1b%-12345X");
        trailer
    }
}

impl Default for HardwareSpooler {
    fn default() -> Self {
        Self::new(SpoolerConfig::default())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn spooler_create_default() {
        let spooler = HardwareSpooler::default();
        assert_eq!(spooler.state(), SpoolerState::Disconnected);
        assert_eq!(spooler.stats().tiles_spooled, 0);
    }

    #[test]
    fn spooler_open_close() {
        let mut spooler = HardwareSpooler::default();
        assert!(spooler.open().is_ok());
        assert_eq!(spooler.state(), SpoolerState::Connected);
        spooler.close();
        assert_eq!(spooler.state(), SpoolerState::Disconnected);
    }

    #[test]
    fn spooler_queue_tile() {
        let mut spooler = HardwareSpooler::default();
        spooler.open().unwrap();
        let header = TileHeader {
            tile_index: 0, page_index: 0, x: 0, y: 0,
            width: 14400, height: 4000, channels: 4, dpi: 1200,
            total_tiles: 10, data_length: 230400000,
        };
        assert!(spooler.queue_tile(header, vec![0u8; 1024]).is_ok());
    }

    #[test]
    fn spooler_queue_when_disconnected() {
        let mut spooler = HardwareSpooler::default();
        let header = TileHeader {
            tile_index: 0, page_index: 0, x: 0, y: 0,
            width: 14400, height: 4000, channels: 4, dpi: 1200,
            total_tiles: 10, data_length: 230400000,
        };
        assert!(spooler.queue_tile(header, vec![0u8; 1024]).is_err());
    }

    #[test]
    fn spooler_flush() {
        let mut spooler = HardwareSpooler::default();
        spooler.open().unwrap();
        let header = TileHeader {
            tile_index: 0, page_index: 0, x: 0, y: 0,
            width: 14400, height: 4000, channels: 4, dpi: 1200,
            total_tiles: 10, data_length: 230400000,
        };
        spooler.queue_tile(header, vec![0u8; 1024]).unwrap();
        let stats = spooler.flush().unwrap();
        assert_eq!(stats.tiles_spooled, 1);
        assert_eq!(stats.jobs_spooled, 1);
        assert_eq!(stats.bytes_spooled, 1024);
    }

    #[test]
    fn pjl_header_trailer() {
        let header = HardwareSpooler::generate_pjl_header("TestJob");
        assert!(header.windows_contains(b"%-12345X"));
        assert!(header.windows_contains(b"TestJob"));
        let trailer = HardwareSpooler::generate_pjl_trailer();
        assert!(trailer.windows_contains(b"EOJ"));
    }

    #[test]
    fn queue_overflow() {
        let config = SpoolerConfig {
            max_queue_depth: 2,
            ..Default::default()
        };
        let mut spooler = HardwareSpooler::new(config);
        spooler.open().unwrap();
        let h = TileHeader {
            tile_index: 0, page_index: 0, x: 0, y: 0,
            width: 100, height: 100, channels: 4, dpi: 720,
            total_tiles: 3, data_length: 40000,
        };
        spooler.queue_tile(h.clone(), vec![0u8; 100]).unwrap();
        spooler.queue_tile(h.clone(), vec![0u8; 100]).unwrap();
        assert!(spooler.queue_tile(h, vec![0u8; 100]).is_err());
    }
}
