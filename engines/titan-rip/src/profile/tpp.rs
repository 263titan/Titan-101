use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::io::{Read, Seek, Write};
use zip::write::SimpleFileOptions;
use zip::{ZipArchive, ZipWriter};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HeaterTemperatures {
    pub pre_heater_celsius: f32,
    pub print_heater_celsius: f32,
    pub post_heater_celsius: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DropVolumeConfig {
    pub small_pl: f32,
    pub medium_pl: f32,
    pub large_pl: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InkLimitsConfig {
    pub per_channel_max_percent: HashMap<String, u8>,
    pub total_ink_limit_percent: u16,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TppManifest {
    pub version: String,
    pub media_name: String,
    pub ink_type: String,
    pub target_resolution_x: u32,
    pub target_resolution_y: u32,
    pub pass_mode: u32,
    pub head_voltage_offsets: Vec<f32>,
    pub heater_temperatures: HeaterTemperatures,
    pub active_channels: Vec<String>,
}

#[derive(Debug, Clone)]
pub struct TppBundle {
    pub manifest: TppManifest,
    pub ink_limits: InkLimitsConfig,
    pub drop_weights: HashMap<String, DropVolumeConfig>,
    pub linearization_luts: HashMap<String, Vec<u8>>,
    pub icc_profile_bytes: Vec<u8>,
}

impl TppBundle {
    pub fn write_to_archive<W: Write + Seek>(&self, writer: W) -> Result<(), String> {
        let mut zip = ZipWriter::new(writer);
        let options = SimpleFileOptions::default()
            .compression_method(zip::CompressionMethod::Deflated)
            .unix_permissions(0o644);

        zip.start_file("manifest.json", options)
            .map_err(|e| format!("Failed to create manifest.json: {}", e))?;
        let manifest_json = serde_json::to_string_pretty(&self.manifest)
            .map_err(|e| format!("Manifest serialization failed: {}", e))?;
        zip.write_all(manifest_json.as_bytes())
            .map_err(|e| e.to_string())?;

        zip.start_file("ink_limits.json", options)
            .map_err(|e| format!("Failed to create ink_limits.json: {}", e))?;
        let ink_limits_json = serde_json::to_string_pretty(&self.ink_limits)
            .map_err(|e| format!("Ink limits serialization failed: {}", e))?;
        zip.write_all(ink_limits_json.as_bytes())
            .map_err(|e| e.to_string())?;

        zip.start_file("drop_weight_matrix.json", options)
            .map_err(|e| format!("Failed to create drop_weight_matrix.json: {}", e))?;
        let drop_json = serde_json::to_string_pretty(&self.drop_weights)
            .map_err(|e| format!("Drop weights serialization failed: {}", e))?;
        zip.write_all(drop_json.as_bytes())
            .map_err(|e| e.to_string())?;

        zip.start_file("linearization.lut", options)
            .map_err(|e| format!("Failed to create linearization.lut: {}", e))?;
        let mut lut_bytes = Vec::new();
        lut_bytes.push(self.linearization_luts.len() as u8);
        for (channel_name, lut_data) in &self.linearization_luts {
            if lut_data.len() != 256 {
                return Err(format!(
                    "LUT for channel {} must be exactly 256 bytes",
                    channel_name
                ));
            }
            let name_bytes = channel_name.as_bytes();
            lut_bytes.push(name_bytes.len() as u8);
            lut_bytes.extend_from_slice(name_bytes);
            lut_bytes.extend_from_slice(lut_data);
        }
        zip.write_all(&lut_bytes).map_err(|e| e.to_string())?;

        zip.start_file("profile.icc", options)
            .map_err(|e| format!("Failed to create profile.icc: {}", e))?;
        zip.write_all(&self.icc_profile_bytes)
            .map_err(|e| e.to_string())?;

        zip.finish()
            .map_err(|e| format!("Failed to finalize .tpp zip archive: {}", e))?;
        Ok(())
    }

    fn read_entry_to_string(
        archive: &mut ZipArchive<impl Read + Seek>,
        name: &str,
    ) -> Result<String, String> {
        let mut file = archive
            .by_name(name)
            .map_err(|_| format!("Missing {name} in .tpp bundle"))?;
        let mut buf = String::new();
        file.read_to_string(&mut buf).map_err(|e| e.to_string())?;
        drop(file);
        Ok(buf)
    }

    fn read_entry_to_bytes(
        archive: &mut ZipArchive<impl Read + Seek>,
        name: &str,
    ) -> Result<Vec<u8>, String> {
        let mut file = archive
            .by_name(name)
            .map_err(|_| format!("Missing {name} in .tpp bundle"))?;
        let mut buf = Vec::new();
        file.read_to_end(&mut buf).map_err(|e| e.to_string())?;
        drop(file);
        Ok(buf)
    }

    pub fn read_from_archive<R: Read + Seek>(reader: R) -> Result<Self, String> {
        let mut archive = ZipArchive::new(reader)
            .map_err(|e| format!("Invalid .tpp bundle archive: {}", e))?;

        let manifest_str = Self::read_entry_to_string(&mut archive, "manifest.json")?;
        let manifest: TppManifest = serde_json::from_str(&manifest_str)
            .map_err(|e| format!("Failed to parse manifest.json: {}", e))?;

        let limits_str = Self::read_entry_to_string(&mut archive, "ink_limits.json")?;
        let ink_limits: InkLimitsConfig = serde_json::from_str(&limits_str)
            .map_err(|e| format!("Failed to parse ink_limits.json: {}", e))?;

        let drop_str = Self::read_entry_to_string(&mut archive, "drop_weight_matrix.json")?;
        let drop_weights: HashMap<String, DropVolumeConfig> = serde_json::from_str(&drop_str)
            .map_err(|e| format!("Failed to parse drop_weight_matrix.json: {}", e))?;

        let raw_lut_bytes = Self::read_entry_to_bytes(&mut archive, "linearization.lut")?;

        let mut linearization_luts = HashMap::new();
        if !raw_lut_bytes.is_empty() {
            let channel_count = raw_lut_bytes[0] as usize;
            let mut cursor = 1;
            for _ in 0..channel_count {
                if cursor >= raw_lut_bytes.len() {
                    break;
                }
                let name_len = raw_lut_bytes[cursor] as usize;
                cursor += 1;
                if cursor + name_len > raw_lut_bytes.len() {
                    break;
                }
                let name = String::from_utf8_lossy(&raw_lut_bytes[cursor..cursor + name_len])
                    .to_string();
                cursor += name_len;
                if cursor + 256 > raw_lut_bytes.len() {
                    break;
                }
                let lut = raw_lut_bytes[cursor..cursor + 256].to_vec();
                cursor += 256;
                linearization_luts.insert(name, lut);
            }
        }

        let icc_bytes = Self::read_entry_to_bytes(&mut archive, "profile.icc")
            .unwrap_or_default();

        Ok(Self {
            manifest,
            ink_limits,
            drop_weights,
            linearization_luts,
            icc_profile_bytes: icc_bytes,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    #[test]
    fn test_tpp_archive_roundtrip() {
        let mut luts = HashMap::new();
        luts.insert("Cyan".to_string(), (0..=255).collect::<Vec<u8>>());
        luts.insert("Magenta".to_string(), (0..=255).collect::<Vec<u8>>());

        let mut per_channel = HashMap::new();
        per_channel.insert("Cyan".to_string(), 85);
        per_channel.insert("Magenta".to_string(), 80);

        let mut drop_weights = HashMap::new();
        drop_weights.insert(
            "Default".to_string(),
            DropVolumeConfig {
                small_pl: 3.5,
                medium_pl: 7.0,
                large_pl: 14.0,
            },
        );

        let bundle = TppBundle {
            manifest: TppManifest {
                version: "1.0".to_string(),
                media_name: "DTF PET Film".to_string(),
                ink_type: "Textile Pigment".to_string(),
                target_resolution_x: 720,
                target_resolution_y: 1440,
                pass_mode: 4,
                head_voltage_offsets: vec![0.0, 0.0],
                heater_temperatures: HeaterTemperatures {
                    pre_heater_celsius: 40.0,
                    print_heater_celsius: 45.0,
                    post_heater_celsius: 60.0,
                },
                active_channels: vec!["Cyan".to_string(), "Magenta".to_string()],
            },
            ink_limits: InkLimitsConfig {
                per_channel_max_percent: per_channel,
                total_ink_limit_percent: 220,
            },
            drop_weights,
            linearization_luts: luts,
            icc_profile_bytes: vec![0x00, 0x01, 0x02, 0x03],
        };

        let mut buffer = Cursor::new(Vec::new());
        bundle.write_to_archive(&mut buffer).unwrap();

        buffer.set_position(0);
        let unpacked = TppBundle::read_from_archive(buffer).unwrap();

        assert_eq!(unpacked.manifest.media_name, "DTF PET Film");
        assert_eq!(unpacked.linearization_luts.len(), 2);
        assert_eq!(
            unpacked.linearization_luts.get("Cyan").unwrap()[128],
            128
        );
        assert_eq!(unpacked.icc_profile_bytes, vec![0x00, 0x01, 0x02, 0x03]);
    }

    #[test]
    fn test_tpp_empty_lut_channel_count() {
        let bundle = TppBundle {
            manifest: TppManifest {
                version: "1.0".to_string(),
                media_name: "Test".to_string(),
                ink_type: "Eco-Solvent".to_string(),
                target_resolution_x: 1440,
                target_resolution_y: 720,
                pass_mode: 8,
                head_voltage_offsets: vec![],
                heater_temperatures: HeaterTemperatures {
                    pre_heater_celsius: 35.0,
                    print_heater_celsius: 40.0,
                    post_heater_celsius: 55.0,
                },
                active_channels: vec!["Black".to_string()],
            },
            ink_limits: InkLimitsConfig {
                per_channel_max_percent: HashMap::new(),
                total_ink_limit_percent: 200,
            },
            drop_weights: HashMap::new(),
            linearization_luts: HashMap::new(),
            icc_profile_bytes: vec![],
        };

        let mut buffer = Cursor::new(Vec::new());
        bundle.write_to_archive(&mut buffer).unwrap();

        buffer.set_position(0);
        let unpacked = TppBundle::read_from_archive(buffer).unwrap();
        assert_eq!(unpacked.linearization_luts.len(), 0);
        assert_eq!(unpacked.manifest.pass_mode, 8);
    }

    #[test]
    fn test_tpp_invalid_archive() {
        let data = b"not a zip file";
        let result = TppBundle::read_from_archive(Cursor::new(data.as_slice()));
        assert!(result.is_err());
    }

    #[test]
    fn test_tpp_lut_wrong_size_rejects() {
        let mut luts = HashMap::new();
        luts.insert("Cyan".to_string(), vec![0u8; 128]); // wrong size

        let bundle = TppBundle {
            manifest: TppManifest {
                version: "1.0".to_string(),
                media_name: "Bad".to_string(),
                ink_type: "Test".to_string(),
                target_resolution_x: 720,
                target_resolution_y: 1440,
                pass_mode: 4,
                head_voltage_offsets: vec![],
                heater_temperatures: HeaterTemperatures {
                    pre_heater_celsius: 0.0,
                    print_heater_celsius: 0.0,
                    post_heater_celsius: 0.0,
                },
                active_channels: vec!["Cyan".to_string()],
            },
            ink_limits: InkLimitsConfig {
                per_channel_max_percent: HashMap::new(),
                total_ink_limit_percent: 0,
            },
            drop_weights: HashMap::new(),
            linearization_luts: luts,
            icc_profile_bytes: vec![],
        };

        let mut buffer = Cursor::new(Vec::new());
        let result = bundle.write_to_archive(&mut buffer);
        assert!(result.is_err());
        assert!(result.unwrap_err().contains("256 bytes"));
    }
}
