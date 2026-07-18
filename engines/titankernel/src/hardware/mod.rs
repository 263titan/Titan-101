use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum HardwareKind {
    Printer,
    Cutter,
    PrinterCutter,
    Laminator,
    Embroidery,
    Engraver,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum HardwareState {
    Disconnected,
    Connected,
    Idle,
    Printing,
    Cutting,
    Error,
    Maintenance,
    Paused,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Protocol {
    Usb,
    TcpIp,
    Serial,
    Bluetooth,
    UsbRaw,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HardwareInfo {
    pub id: u64,
    pub name: String,
    pub kind: HardwareKind,
    pub protocol: Protocol,
    pub state: HardwareState,
    pub firmware_version: String,
    pub dpi: u32,
    pub max_width_mm: f64,
    pub max_height_mm: f64,
    pub supports_cmyk: bool,
    pub supports_rgb: bool,
    pub supports_grayscale: bool,
    pub color_channels: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeviceCommand {
    pub device_id: u64,
    pub command: CommandKind,
    pub data: Vec<u8>,
    pub priority: u8,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum CommandKind {
    Initialize,
    StartJob,
    EndJob,
    PrintRaster,
    CutPath,
    SetMedia,
    SetSpeed,
    SetPressure,
    Pause,
    Resume,
    Abort,
    QueryStatus,
    Calibrate,
    Home,
    Park,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeviceStatus {
    pub device_id: u64,
    pub state: HardwareState,
    pub ink_levels: Vec<f64>,
    pub media_remaining_mm: Option<f64>,
    pub temperature_c: Option<f64>,
    pub humidity_pct: Option<f64>,
    pub job_progress: f64,
    pub current_job_id: Option<u64>,
    pub error_code: Option<u32>,
    pub error_message: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PrintJob {
    pub id: u64,
    pub device_id: u64,
    pub name: String,
    pub width_mm: f64,
    pub height_mm: f64,
    pub raster_data: Vec<u8>,
    pub dpi: u32,
    pub copies: u32,
    pub mirror: bool,
    pub bidirectional: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CutJob {
    pub id: u64,
    pub device_id: u64,
    pub name: String,
    pub paths: Vec<CutPath>,
    pub speed_mm_s: f64,
    pub pressure_g: f64,
    pub passes: u32,
    pub weed_border: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CutPath {
    pub points: Vec<(f64, f64)>,
    pub closed: bool,
    pub is_weed_line: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HardwareStats {
    pub devices_tracked: u32,
    pub jobs_sent: u64,
    pub total_bytes_sent: u64,
    pub avg_job_latency_ms: f64,
    pub errors: u64,
}

pub struct HardwareManager {
    devices: HashMap<u64, HardwareInfo>,
    job_history: Vec<u64>,
    bytes_sent: u64,
    errors: u64,
    next_device_id: u64,
}

impl HardwareManager {
    pub fn new() -> Self {
        Self {
            devices: HashMap::new(),
            job_history: Vec::new(),
            bytes_sent: 0,
            errors: 0,
            next_device_id: 1,
        }
    }

    pub fn register_device(&mut self, info: HardwareInfo) -> u64 {
        let id = self.next_device_id;
        self.next_device_id += 1;
        let mut info = info;
        info.id = id;
        self.devices.insert(id, info);
        id
    }

    pub fn unregister_device(&mut self, id: u64) -> Result<(), String> {
        self.devices
            .remove(&id)
            .map(|_| ())
            .ok_or_else(|| format!("device {id} not found"))
    }

    pub fn get_device(&self, id: u64) -> Option<&HardwareInfo> {
        self.devices.get(&id)
    }

    pub fn get_device_mut(&mut self, id: u64) -> Option<&mut HardwareInfo> {
        self.devices.get_mut(&id)
    }

    pub fn list_devices(&self) -> Vec<&HardwareInfo> {
        self.devices.values().collect()
    }

    pub fn list_by_state(&self, state: HardwareState) -> Vec<&HardwareInfo> {
        self.devices.values().filter(|d| d.state == state).collect()
    }

    pub fn list_by_kind(&self, kind: HardwareKind) -> Vec<&HardwareInfo> {
        self.devices.values().filter(|d| d.kind == kind).collect()
    }

    pub fn send_command(&mut self, cmd: &DeviceCommand) -> Result<(), String> {
        let device = self
            .devices
            .get_mut(&cmd.device_id)
            .ok_or_else(|| format!("device {} not found", cmd.device_id))?;

        match cmd.command {
            CommandKind::Initialize => {
                device.state = HardwareState::Idle;
            }
            CommandKind::StartJob => {
                device.state = HardwareState::Printing;
            }
            CommandKind::Pause => {
                if device.state == HardwareState::Printing || device.state == HardwareState::Cutting
                {
                    device.state = HardwareState::Paused;
                }
            }
            CommandKind::Resume => {
                if device.state == HardwareState::Paused {
                    device.state = HardwareState::Printing;
                }
            }
            CommandKind::Abort => {
                device.state = HardwareState::Idle;
                self.errors += 1;
            }
            CommandKind::Home => {
                device.state = HardwareState::Idle;
            }
            _ => {}
        }

        self.bytes_sent += cmd.data.len() as u64;
        Ok(())
    }

    pub fn send_print_job(&mut self, job: &PrintJob) -> Result<(), String> {
        let device = self
            .devices
            .get(&job.device_id)
            .ok_or_else(|| format!("device {} not found", job.device_id))?;

        if device.state == HardwareState::Disconnected {
            return Err("device disconnected".into());
        }

        let bytes = job.raster_data.len() as u64;
        self.bytes_sent += bytes;
        self.job_history.push(job.id);

        let device = self.devices.get_mut(&job.device_id).ok_or_else(|| {
            format!(
                "device {} disappeared during send_raster_job",
                job.device_id
            )
        })?;
        device.state = HardwareState::Printing;
        Ok(())
    }

    pub fn send_cut_job(&mut self, job: &CutJob) -> Result<(), String> {
        let device = self
            .devices
            .get_mut(&job.device_id)
            .ok_or_else(|| format!("device {} not found", job.device_id))?;

        if device.state == HardwareState::Disconnected {
            return Err("device disconnected".into());
        }

        let path_bytes: usize = job.paths.iter().map(|p| p.points.len() * 16).sum();
        self.bytes_sent += path_bytes as u64;
        self.job_history.push(job.id);
        device.state = HardwareState::Cutting;
        Ok(())
    }

    pub fn query_status(&self, device_id: u64) -> Result<DeviceStatus, String> {
        let device = self
            .devices
            .get(&device_id)
            .ok_or_else(|| format!("device {device_id} not found"))?;

        Ok(DeviceStatus {
            device_id,
            state: device.state,
            ink_levels: vec![1.0; device.color_channels as usize],
            media_remaining_mm: Some(5000.0),
            temperature_c: Some(23.5),
            humidity_pct: Some(45.0),
            job_progress: 0.0,
            current_job_id: None,
            error_code: None,
            error_message: None,
        })
    }

    pub fn stats(&self) -> HardwareStats {
        HardwareStats {
            devices_tracked: self.devices.len() as u32,
            jobs_sent: self.job_history.len() as u64,
            total_bytes_sent: self.bytes_sent,
            avg_job_latency_ms: 0.0,
            errors: self.errors,
        }
    }
}

impl Default for HardwareManager {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_printer(name: &str) -> HardwareInfo {
        HardwareInfo {
            id: 0,
            name: name.into(),
            kind: HardwareKind::Printer,
            protocol: Protocol::Usb,
            state: HardwareState::Connected,
            firmware_version: "1.0.0".into(),
            dpi: 1440,
            max_width_mm: 640.0,
            max_height_mm: 2500.0,
            supports_cmyk: true,
            supports_rgb: false,
            supports_grayscale: true,
            color_channels: 4,
        }
    }

    fn make_cutter(name: &str) -> HardwareInfo {
        HardwareInfo {
            id: 0,
            name: name.into(),
            kind: HardwareKind::Cutter,
            protocol: Protocol::TcpIp,
            state: HardwareState::Idle,
            firmware_version: "2.1.0".into(),
            dpi: 0,
            max_width_mm: 1200.0,
            max_height_mm: 5000.0,
            supports_cmyk: false,
            supports_rgb: false,
            supports_grayscale: false,
            color_channels: 0,
        }
    }

    #[test]
    fn register_and_list() {
        let mut mgr = HardwareManager::new();
        let id1 = mgr.register_device(make_printer("HP Latex"));
        let id2 = mgr.register_device(make_cutter("Graphtec"));
        assert_ne!(id1, id2);
        assert_eq!(mgr.list_devices().len(), 2);
    }

    #[test]
    fn unregister() {
        let mut mgr = HardwareManager::new();
        let id = mgr.register_device(make_printer("Test"));
        assert!(mgr.unregister_device(id).is_ok());
        assert!(mgr.unregister_device(id).is_err());
    }

    #[test]
    fn list_by_state() {
        let mut mgr = HardwareManager::new();
        let mut p = make_printer("P1");
        p.state = HardwareState::Printing;
        mgr.register_device(p);
        mgr.register_device(make_printer("P2"));

        let printing = mgr.list_by_state(HardwareState::Printing);
        assert_eq!(printing.len(), 1);
    }

    #[test]
    fn send_command_pause_resume() {
        let mut mgr = HardwareManager::new();
        let id = mgr.register_device(make_printer("P1"));

        mgr.send_command(&DeviceCommand {
            device_id: id,
            command: CommandKind::StartJob,
            data: vec![],
            priority: 0,
        })
        .unwrap();
        assert_eq!(mgr.get_device(id).unwrap().state, HardwareState::Printing);

        mgr.send_command(&DeviceCommand {
            device_id: id,
            command: CommandKind::Pause,
            data: vec![],
            priority: 0,
        })
        .unwrap();
        assert_eq!(mgr.get_device(id).unwrap().state, HardwareState::Paused);

        mgr.send_command(&DeviceCommand {
            device_id: id,
            command: CommandKind::Resume,
            data: vec![],
            priority: 0,
        })
        .unwrap();
        assert_eq!(mgr.get_device(id).unwrap().state, HardwareState::Printing);
    }

    #[test]
    fn send_print_job() {
        let mut mgr = HardwareManager::new();
        let id = mgr.register_device(make_printer("P1"));
        let job = PrintJob {
            id: 1,
            device_id: id,
            name: "test".into(),
            width_mm: 100.0,
            height_mm: 200.0,
            raster_data: vec![0; 1024],
            dpi: 720,
            copies: 1,
            mirror: false,
            bidirectional: true,
        };
        assert!(mgr.send_print_job(&job).is_ok());
        assert_eq!(mgr.get_device(id).unwrap().state, HardwareState::Printing);
        assert!(mgr.stats().jobs_sent >= 1);
    }

    #[test]
    fn send_job_to_disconnected_device() {
        let mut mgr = HardwareManager::new();
        let mut p = make_printer("P1");
        p.state = HardwareState::Disconnected;
        let id = mgr.register_device(p);
        let job = PrintJob {
            id: 1,
            device_id: id,
            name: "test".into(),
            width_mm: 100.0,
            height_mm: 200.0,
            raster_data: vec![0; 128],
            dpi: 300,
            copies: 1,
            mirror: false,
            bidirectional: false,
        };
        assert!(mgr.send_print_job(&job).is_err());
    }

    #[test]
    fn send_cut_job() {
        let mut mgr = HardwareManager::new();
        let id = mgr.register_device(make_cutter("C1"));
        let job = CutJob {
            id: 1,
            device_id: id,
            name: "cut1".into(),
            paths: vec![CutPath {
                points: vec![(0.0, 0.0), (100.0, 0.0), (100.0, 100.0)],
                closed: true,
                is_weed_line: false,
            }],
            speed_mm_s: 300.0,
            pressure_g: 300.0,
            passes: 1,
            weed_border: true,
        };
        assert!(mgr.send_cut_job(&job).is_ok());
        assert_eq!(mgr.get_device(id).unwrap().state, HardwareState::Cutting);
    }

    #[test]
    fn query_status() {
        let mut mgr = HardwareManager::new();
        let id = mgr.register_device(make_printer("P1"));
        let status = mgr.query_status(id).unwrap();
        assert_eq!(status.device_id, id);
        assert!(status.ink_levels.iter().all(|&l| l == 1.0));
    }

    #[test]
    fn stats() {
        let mut mgr = HardwareManager::new();
        mgr.register_device(make_printer("P1"));
        mgr.register_device(make_cutter("C1"));
        let s = mgr.stats();
        assert_eq!(s.devices_tracked, 2);
        assert_eq!(s.jobs_sent, 0);
    }
}
