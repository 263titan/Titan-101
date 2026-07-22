// ─────────────────────────────────────────────────────────────────────────────
// MachineDriver Trait — Unified Hardware Abstraction Layer
//
// Every board protocol (BYHX, Hoson, Hansen, Meteor) implements this trait.
// The rest of Titan PrintSync talks to hardware exclusively through this
// interface, making the RIP completely board-agnostic.
// ─────────────────────────────────────────────────────────────────────────────

use serde::{Deserialize, Serialize};

/// Real-time printer status returned by any board.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PrinterStatus {
    pub is_ready: bool,
    pub head_temperature_celsius: Vec<f32>,
    pub ink_levels_percent: Vec<f32>,
    pub current_pass: u32,
    pub total_passes: u32,
    pub active_error_code: Option<u32>,
    pub media_position_mm: f32,
    pub carriage_position_mm: f32,
}

/// Job start parameters sent to the mainboard before raster streaming.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JobHeaderConfig {
    pub job_id: String,
    pub media_width_mm: f32,
    pub resolution_x: u32,
    pub resolution_y: u32,
    pub pass_count: u32,
    pub feed_speed_pps: u32,
    pub channel_count: u32,
    pub head_count: u32,
}

/// Error type for driver operations.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub enum DriverError {
    ConnectionFailed(String),
    ProtocolError(String),
    HardwareError { code: u32, message: String },
    Timeout(String),
    NotConnected,
    InvalidData(String),
}

impl std::fmt::Display for DriverError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::ConnectionFailed(msg) => write!(f, "Connection failed: {msg}"),
            Self::ProtocolError(msg) => write!(f, "Protocol error: {msg}"),
            Self::HardwareError { code, message } => {
                write!(f, "Hardware error 0x{code:04X}: {message}")
            }
            Self::Timeout(msg) => write!(f, "Timeout: {msg}"),
            Self::NotConnected => write!(f, "Not connected to hardware"),
            Self::InvalidData(msg) => write!(f, "Invalid data: {msg}"),
        }
    }
}

impl std::error::Error for DriverError {}

/// Board protocol family — used for dynamic driver selection.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum BoardProtocol {
    ByhxTcp,
    ByhxUsb,
    HosonTcp,
    HosonUsb,
    HansenUsb,
    MeteorPcie,
    MeteorTcp,
    MimakiNative,
    FloraNative,
    GenericSdk,
}

impl BoardProtocol {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::ByhxTcp => "byhx_tcp",
            Self::ByhxUsb => "byhx_usb",
            Self::HosonTcp => "hoson_tcp",
            Self::HosonUsb => "hoson_usb",
            Self::HansenUsb => "hansen_usb",
            Self::MeteorPcie => "meteor_pcie",
            Self::MeteorTcp => "meteor_tcp",
            Self::MimakiNative => "mimaki_native",
            Self::FloraNative => "flora_native",
            Self::GenericSdk => "generic_sdk",
        }
    }

    #[allow(clippy::should_implement_trait)]
    pub fn from_str(s: &str) -> Option<Self> {
        match s {
            "byhx_tcp" => Some(Self::ByhxTcp),
            "byhx_usb" => Some(Self::ByhxUsb),
            "hoson_tcp" => Some(Self::HosonTcp),
            "hoson_usb" => Some(Self::HosonUsb),
            "hansen_usb" => Some(Self::HansenUsb),
            "meteor_pcie" => Some(Self::MeteorPcie),
            "meteor_tcp" => Some(Self::MeteorTcp),
            "mimaki_native" => Some(Self::MimakiNative),
            "flora_native" => Some(Self::FloraNative),
            "generic_sdk" => Some(Self::GenericSdk),
            _ => None,
        }
    }

    pub fn default_port(&self) -> u16 {
        match self {
            Self::ByhxTcp | Self::HosonTcp | Self::MeteorTcp => 9100,
            _ => 0,
        }
    }
}

/// The core trait every hardware driver must implement.
///
/// Implementations live in `byhx.rs`, `hoson.rs`, etc. The rest of Titan
/// PrintSync — including the N-API bridge and Electron IPC — only ever
/// interacts with this trait via trait objects.
pub trait MachineDriver: Send + Sync {
    /// Unique driver identifier (e.g. "byhx_tcp", "hoson_usb").
    fn driver_id(&self) -> &'static str;

    /// Board protocol family.
    fn protocol(&self) -> BoardProtocol;

    /// Human-readable name for UI display.
    fn display_name(&self) -> &'static str;

    /// Connects to the mainboard over TCP, USB, or PCIe.
    fn connect(&mut self, endpoint: &str) -> Result<(), DriverError>;

    /// Disconnects gracefully.
    fn disconnect(&mut self) -> Result<(), DriverError>;

    /// Whether currently connected.
    fn is_connected(&self) -> bool;

    /// Sends job parameters and warms up motion controller.
    fn start_job(&mut self, header: &JobHeaderConfig) -> Result<(), DriverError>;

    /// Streams an interleaved 2-bit dot raster band.
    fn stream_raster_band(
        &mut self,
        pass_index: u32,
        band_data: &[u8],
    ) -> Result<(), DriverError>;

    /// Finalizes job and initiates media cut / auto-rewind.
    fn end_job(&mut self) -> Result<(), DriverError>;

    /// Queries real-time board metrics.
    fn query_status(&mut self) -> Result<PrinterStatus, DriverError>;
}
