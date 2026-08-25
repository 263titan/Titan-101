// ─────────────────────────────────────────────────────────────────────────────
// Motion HAL — USB Serial Bridge Auto-Discovery
// Enumerates serial ports and classifies their USB bridges (FTDI, SiLabs,
// Prolific, WCH, STMicro) so PlotSync can auto-match vinyl cutters that ship
// with FTDI/CP210x/PL2303/CH340 USB-serial interfaces.
// ─────────────────────────────────────────────────────────────────────────────

use serde::{Deserialize, Serialize};

/// USB vendor IDs of the common USB-to-UART bridge silicon families.
pub const VENDOR_ID_FTDI: u16 = 0x0403;
pub const VENDOR_ID_SILABS: u16 = 0x10C4;
pub const VENDOR_ID_PROLIFIC: u16 = 0x067B;
pub const VENDOR_ID_WCH: u16 = 0x1A86;
pub const VENDOR_ID_STMICRO: u16 = 0x0483;

/// Recognised USB-to-UART bridge chip families.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum UsbSerialChip {
    /// FTDI FT232 / FT245 single-channel UART — the dominant cutter interface.
    Ftdi232,
    /// FTDI FT2232C/D/H dual-channel.
    Ftdi2232,
    /// FTDI FT4232H quad-channel.
    Ftdi4232,
    /// FTDI FT232H single-channel high-speed.
    Ftdi232h,
    /// FTDI FT-X series (FT230X / FT231X / FT234X).
    FtdiFx,
    /// Silicon Labs CP210x series.
    Cp210x,
    /// Prolific PL2303 and compatible.
    Pl2303,
    /// WCH CH340 / CH341 — ubiquitous on budget cutters and adapters.
    Ch34x,
    /// STMicroelectronics Virtual COM Port (USB CDC on STM32 MCUs).
    StmVirtualCom,
    /// A recognised vendor family with an unmapped product ID.
    KnownVendorUnknownProduct,
    /// No known USB bridge identified.
    Unknown,
}

impl UsbSerialChip {
    pub fn label(self) -> &'static str {
        match self {
            Self::Ftdi232 => "FTDI FT232",
            Self::Ftdi2232 => "FTDI FT2232",
            Self::Ftdi4232 => "FTDI FT4232",
            Self::Ftdi232h => "FTDI FT232H",
            Self::FtdiFx => "FTDI FT-X",
            Self::Cp210x => "Silicon Labs CP210x",
            Self::Pl2303 => "Prolific PL2303",
            Self::Ch34x => "WCH CH340/CH341",
            Self::StmVirtualCom => "STMicroelectronics VCP",
            Self::KnownVendorUnknownProduct => "Known bridge vendor, unknown product",
            Self::Unknown => "Unidentified USB serial device",
        }
    }
}

/// Classify a USB VID/PID pair into a bridge chip family.
pub fn classify_chip(vendor_id: u16, product_id: u16) -> UsbSerialChip {
    match vendor_id {
        VENDOR_ID_FTDI => match product_id {
            0x6001 | 0x6005 | 0x6006 | 0x6007 => UsbSerialChip::Ftdi232,
            0x6010 | 0x6012 => UsbSerialChip::Ftdi2232,
            0x6011 => UsbSerialChip::Ftdi4232,
            0x6014 => UsbSerialChip::Ftdi232h,
            0x6015 => UsbSerialChip::FtdiFx,
            _ => UsbSerialChip::KnownVendorUnknownProduct,
        },
        VENDOR_ID_SILABS => match product_id {
            0xEA60 | 0xEA61 | 0xEA70 | 0xEA71 => UsbSerialChip::Cp210x,
            _ => UsbSerialChip::KnownVendorUnknownProduct,
        },
        VENDOR_ID_PROLIFIC => match product_id {
            0x2303 | 0x23A3 | 0x23B3 | 0x23C3 | 0x23D3 => UsbSerialChip::Pl2303,
            _ => UsbSerialChip::KnownVendorUnknownProduct,
        },
        VENDOR_ID_WCH => match product_id {
            0x7522 | 0x7523 => UsbSerialChip::Ch34x,
            0x5523 => UsbSerialChip::Ch34x,
            _ => UsbSerialChip::KnownVendorUnknownProduct,
        },
        VENDOR_ID_STMICRO => match product_id {
            0x5740 | 0x5741 => UsbSerialChip::StmVirtualCom,
            _ => UsbSerialChip::KnownVendorUnknownProduct,
        },
        _ => UsbSerialChip::Unknown,
    }
}

/// True when the VID/PID belongs to a recognised USB-to-UART bridge family.
pub fn is_known_usb_serial_bridge(vendor_id: u16, product_id: u16) -> bool {
    !matches!(classify_chip(vendor_id, product_id), UsbSerialChip::Unknown)
}

/// One USB serial port discovered on this machine.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiscoveredUsbSerialPort {
    /// OS device name: COM6 on Windows, /dev/ttyUSB0 on Linux, /dev/tty.usbserial-* on macOS.
    pub port_name: String,
    pub chip: UsbSerialChip,
    pub chip_label: String,
    pub vendor_id: u16,
    pub product_id: u16,
    pub manufacturer: Option<String>,
    pub product: Option<String>,
    pub serial_number: Option<String>,
}

/// Discovery failure surfaced by the platform serial enumerator.
#[derive(Debug, Clone, thiserror::Error)]
pub enum DiscoveryError {
    #[error("serial port enumeration failed: {0}")]
    Enumeration(String),
}

impl From<serialport::Error> for DiscoveryError {
    fn from(error: serialport::Error) -> Self {
        Self::Enumeration(error.to_string())
    }
}

/// Enumerate every serial port whose USB bridge we can identify.
///
/// Ports without USB metadata (legacy motherboards, Bluetooth SPP) are skipped:
/// they cannot be attributed to a pluggable cutter.
pub fn discover_usb_serial_ports() -> Result<Vec<DiscoveredUsbSerialPort>, DiscoveryError> {
    let ports = serialport::available_ports()?;
    Ok(ports
        .into_iter()
        .filter_map(|port| {
            let serialport::SerialPortType::UsbPort(info) = port.port_type else {
                return None;
            };
            let chip = classify_chip(info.vid, info.pid);
            if matches!(chip, UsbSerialChip::Unknown) {
                return None;
            }
            Some(DiscoveredUsbSerialPort {
                port_name: port.port_name,
                chip,
                chip_label: chip.label().to_owned(),
                vendor_id: info.vid,
                product_id: info.pid,
                manufacturer: info.manufacturer,
                product: info.product,
                serial_number: info.serial_number,
            })
        })
        .collect())
}

/// Convenience filter: only FTDI-bridged ports (most pro vinyl cutters).
pub fn discover_ftdi_ports() -> Result<Vec<DiscoveredUsbSerialPort>, DiscoveryError> {
    Ok(discover_usb_serial_ports()?
        .into_iter()
        .filter(|port| {
            matches!(
                port.chip,
                UsbSerialChip::Ftdi232
                    | UsbSerialChip::Ftdi2232
                    | UsbSerialChip::Ftdi4232
                    | UsbSerialChip::Ftdi232h
                    | UsbSerialChip::FtdiFx
            )
        })
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classifies_all_ftdi_product_families() {
        assert_eq!(classify_chip(0x0403, 0x6001), UsbSerialChip::Ftdi232);
        assert_eq!(classify_chip(0x0403, 0x6006), UsbSerialChip::Ftdi232);
        assert_eq!(classify_chip(0x0403, 0x6010), UsbSerialChip::Ftdi2232);
        assert_eq!(classify_chip(0x0403, 0x6011), UsbSerialChip::Ftdi4232);
        assert_eq!(classify_chip(0x0403, 0x6014), UsbSerialChip::Ftdi232h);
        assert_eq!(classify_chip(0x0403, 0x6015), UsbSerialChip::FtdiFx);
    }

    #[test]
    fn classifies_other_bridge_vendors() {
        assert_eq!(classify_chip(0x10C4, 0xEA60), UsbSerialChip::Cp210x);
        assert_eq!(classify_chip(0x067B, 0x2303), UsbSerialChip::Pl2303);
        assert_eq!(classify_chip(0x1A86, 0x7523), UsbSerialChip::Ch34x);
        assert_eq!(classify_chip(0x0483, 0x5740), UsbSerialChip::StmVirtualCom);
    }

    #[test]
    fn unknown_vendor_is_unknown_but_known_vendor_flags_unknown_product() {
        assert_eq!(classify_chip(0x1234, 0x5678), UsbSerialChip::Unknown);
        assert_eq!(
            classify_chip(VENDOR_ID_FTDI, 0xDEAD),
            UsbSerialChip::KnownVendorUnknownProduct
        );
        assert!(!is_known_usb_serial_bridge(0x1234, 0x5678));
        assert!(is_known_usb_serial_bridge(VENDOR_ID_FTDI, 0xDEAD));
        assert!(is_known_usb_serial_bridge(VENDOR_ID_WCH, 0x5523));
    }

    #[test]
    fn ftdi_filter_keeps_only_ftdi_family() {
        let sample = |chip: UsbSerialChip, name: &str| DiscoveredUsbSerialPort {
            port_name: name.to_owned(),
            chip,
            chip_label: chip.label().to_owned(),
            vendor_id: 0,
            product_id: 0,
            manufacturer: None,
            product: None,
            serial_number: None,
        };
        let ports = vec![
            sample(UsbSerialChip::Ftdi232, "COM3"),
            sample(UsbSerialChip::Cp210x, "COM4"),
            sample(UsbSerialChip::FtdiFx, "COM5"),
        ];
        let ftdi: Vec<_> = ports
            .into_iter()
            .filter(|p| {
                matches!(
                    p.chip,
                    UsbSerialChip::Ftdi232
                        | UsbSerialChip::Ftdi2232
                        | UsbSerialChip::Ftdi4232
                        | UsbSerialChip::Ftdi232h
                        | UsbSerialChip::FtdiFx
                )
            })
            .collect();
        assert_eq!(ftdi.len(), 2);
        assert_eq!(ftdi[0].port_name, "COM3");
        assert_eq!(ftdi[1].port_name, "COM5");
    }

    #[test]
    fn chip_labels_are_populated() {
        assert_eq!(UsbSerialChip::Ftdi232.label(), "FTDI FT232");
        assert!(!UsbSerialChip::Unknown.label().is_empty());
    }
}
