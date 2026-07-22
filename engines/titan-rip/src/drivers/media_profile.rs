// ─────────────────────────────────────────────────────────────────────────────
// Titan Print Profile (.tpp) Parser
//
// Unifies all calibration data into a single structured format:
//   manifest.json        — Media name, printhead voltage, heater temps
//   linearization.lut    — 1D density LUT (256 entries per channel)
//   drop_weight_matrix   — Exact pL drop sizes (Small/Med/Large)
//   ink_limits           — Max channel saturation & total ink limit
//
// .tpp files are serialized as JSON. In production they would be ZIP
// archives, but for now we use a flat JSON representation that maps
// directly to the Rust structs.
// ─────────────────────────────────────────────────────────────────────────────

use serde::{Deserialize, Serialize};
use std::collections::HashMap;

/// Top-level Titan Print Profile.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TitanPrintProfile {
    /// Schema version.
    pub tpp_version: String,
    /// Human-readable media name.
    pub media_name: String,
    /// Ink chemistry type.
    pub ink_type: String,
    /// Target resolution (e.g. "720x1440").
    pub target_resolution: String,
    /// Pass mode (2, 4, 8, 16).
    pub pass_mode: u32,
    /// Printhead voltage offsets per head (volts).
    pub head_voltage_offsets: Vec<f32>,
    /// Heater temperature settings.
    pub heater_temperatures: HeaterTemps,
    /// Per-channel and total ink limits.
    pub ink_limits: InkLimits,
    /// Drop volume specifications per channel.
    pub drop_volumes: HashMap<String, DropVolumes>,
    /// 1D linearization LUTs keyed by channel name.
    /// Each LUT is a 256-entry array mapping input → corrected output.
    pub linearization_luts: HashMap<String, Vec<f32>>,
    /// Printhead model this profile targets.
    pub printhead_model: String,
    /// Board protocol this profile is tuned for.
    pub board_protocol: String,
    /// Media width in mm.
    pub media_width_mm: f32,
    /// Optional notes from the calibration session.
    pub notes: Option<String>,
}

/// Heater temperature configuration.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HeaterTemps {
    pub pre_heater_celsius: f32,
    pub print_heater_celsius: f32,
    pub post_heater_celsius: f32,
}

/// Ink limit configuration.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InkLimits {
    /// Per-channel maximum ink percentage (0–100).
    pub per_channel_max_percent: HashMap<String, f32>,
    /// Total ink limit across all channels (0–100).
    pub total_ink_limit_percent: f32,
}

/// Drop volume specification for a single channel.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DropVolumes {
    pub small_picoliters: f32,
    pub medium_picoliters: f32,
    pub large_picoliters: f32,
}

impl TitanPrintProfile {
    /// Creates a default profile for a given printhead model.
    pub fn default_for_head(head_model: &str) -> Self {
        let mut drop_volumes = HashMap::new();
        let default_drops = match head_model {
            "Epson_I3200_A1" => DropVolumes {
                small_picoliters: 3.8,
                medium_picoliters: 6.1,
                large_picoliters: 9.4,
            },
            "Epson_I3200_E1" => DropVolumes {
                small_picoliters: 3.8,
                medium_picoliters: 5.5,
                large_picoliters: 8.7,
            },
            "Epson_I3200_U1" => DropVolumes {
                small_picoliters: 3.8,
                medium_picoliters: 6.2,
                large_picoliters: 9.3,
            },
            "Epson_XP600" => DropVolumes {
                small_picoliters: 4.5,
                medium_picoliters: 9.0,
                large_picoliters: 20.0,
            },
            "Ricoh_GEN6" => DropVolumes {
                small_picoliters: 5.0,
                medium_picoliters: 10.0,
                large_picoliters: 15.0,
            },
            "Konica_KM512i" => DropVolumes {
                small_picoliters: 14.0,
                medium_picoliters: 35.0,
                large_picoliters: 42.0,
            },
            "Konica_KM1024i" => DropVolumes {
                small_picoliters: 14.0,
                medium_picoliters: 35.0,
                large_picoliters: 42.0,
            },
            "Toshiba_CE4M" => DropVolumes {
                small_picoliters: 5.0,
                medium_picoliters: 18.0,
                large_picoliters: 35.0,
            },
            "Xaar_1003_GS12" => DropVolumes {
                small_picoliters: 12.0,
                medium_picoliters: 42.0,
                large_picoliters: 84.0,
            },
            _ => DropVolumes {
                small_picoliters: 5.0,
                medium_picoliters: 10.0,
                large_picoliters: 20.0,
            },
        };

        // Create a default identity LUT for each CMYK+White channel
        let identity_lut: Vec<f32> = (0..256).map(|i| i as f32 / 255.0).collect();
        for ch in &["Cyan", "Magenta", "Yellow", "Black", "White"] {
            drop_volumes.insert(ch.to_string(), default_drops.clone());
            let mut luts = HashMap::new();
            luts.insert(ch.to_string(), identity_lut.clone());
        }

        let mut ink_limits_per_channel = HashMap::new();
        for ch in &["Cyan", "Magenta", "Yellow", "Black"] {
            ink_limits_per_channel.insert(ch.to_string(), 100.0);
        }
        ink_limits_per_channel.insert("White".to_string(), 160.0);

        Self {
            tpp_version: "1.0".into(),
            media_name: "Default Media".into(),
            ink_type: "Unknown".into(),
            target_resolution: "720x1440".into(),
            pass_mode: 4,
            head_voltage_offsets: vec![0.0; 4],
            heater_temperatures: HeaterTemps {
                pre_heater_celsius: 35.0,
                print_heater_celsius: 40.0,
                post_heater_celsius: 50.0,
            },
            ink_limits: InkLimits {
                per_channel_max_percent: ink_limits_per_channel,
                total_ink_limit_percent: 240.0,
            },
            drop_volumes,
            linearization_luts: HashMap::new(),
            printhead_model: head_model.to_string(),
            board_protocol: "hoson_tcp".into(),
            media_width_mm: 600.0,
            notes: None,
        }
    }

    /// Get the linearization LUT for a channel, or return an identity LUT.
    pub fn get_lut(&self, channel: &str) -> Vec<f32> {
        self.linearization_luts
            .get(channel)
            .cloned()
            .unwrap_or_else(|| (0..256).map(|i| i as f32 / 255.0).collect())
    }

    /// Get the total ink limit percentage.
    pub fn total_ink_limit(&self) -> f32 {
        self.ink_limits.total_ink_limit_percent
    }

    /// Get per-channel ink limit.
    pub fn channel_ink_limit(&self, channel: &str) -> f32 {
        self.ink_limits
            .per_channel_max_percent
            .get(channel)
            .copied()
            .unwrap_or(100.0)
    }

    /// Serialize to JSON string.
    pub fn to_json(&self) -> Result<String, String> {
        serde_json::to_string_pretty(self).map_err(|e| e.to_string())
    }

    /// Deserialize from JSON string.
    pub fn from_json(json: &str) -> Result<Self, String> {
        serde_json::from_str(json).map_err(|e| e.to_string())
    }
}

/// Validation result for a profile.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProfileValidation {
    pub valid: bool,
    pub errors: Vec<String>,
    pub warnings: Vec<String>,
}

impl TitanPrintProfile {
    /// Validate the profile for common issues.
    pub fn validate(&self) -> ProfileValidation {
        let mut errors = Vec::new();
        let mut warnings = Vec::new();

        if self.pass_mode == 0 || self.pass_mode > 16 {
            errors.push(format!("Invalid pass_mode: {}", self.pass_mode));
        }

        if self.ink_limits.total_ink_limit_percent > 400.0 {
            warnings.push(format!(
                "Total ink limit {}% is unusually high",
                self.ink_limits.total_ink_limit_percent
            ));
        }

        for (ch, limit) in &self.ink_limits.per_channel_max_percent {
            if *limit > 200.0 {
                warnings.push(format!(
                    "Channel '{ch}' ink limit {}% is very high",
                    limit
                ));
            }
        }

        if self.heater_temperatures.post_heater_celsius > 80.0 {
            warnings.push(format!(
                "Post-heater {}°C may damage some media types",
                self.heater_temperatures.post_heater_celsius
            ));
        }

        if self.head_voltage_offsets.iter().any(|v| v.abs() > 1.0) {
            warnings.push("Voltage offset > 1.0V detected — verify printhead safety".into());
        }

        ProfileValidation {
            valid: errors.is_empty(),
            errors,
            warnings,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_default_profile_i3200() {
        let profile = TitanPrintProfile::default_for_head("Epson_I3200_A1");
        assert_eq!(profile.tpp_version, "1.0");
        assert_eq!(profile.printhead_model, "Epson_I3200_A1");
        assert_eq!(profile.pass_mode, 4);

        let drops = profile.drop_volumes.get("Cyan").unwrap();
        assert!((drops.small_picoliters - 3.8).abs() < 0.01);
        assert!((drops.large_picoliters - 9.4).abs() < 0.01);
    }

    #[test]
    fn test_default_profile_xp600() {
        let profile = TitanPrintProfile::default_for_head("Epson_XP600");
        let drops = profile.drop_volumes.get("Cyan").unwrap();
        assert!((drops.small_picoliters - 4.5).abs() < 0.01);
    }

    #[test]
    fn test_profile_serialization_roundtrip() {
        let profile = TitanPrintProfile::default_for_head("Epson_I3200_A1");
        let json = profile.to_json().unwrap();
        let restored = TitanPrintProfile::from_json(&json).unwrap();
        assert_eq!(restored.printhead_model, "Epson_I3200_A1");
        assert_eq!(restored.pass_mode, 4);
    }

    #[test]
    fn test_profile_validation() {
        let mut profile = TitanPrintProfile::default_for_head("Epson_I3200_A1");
        let result = profile.validate();
        assert!(result.valid);
        assert!(result.errors.is_empty());

        profile.pass_mode = 0;
        let result = profile.validate();
        assert!(!result.valid);
        assert!(!result.errors.is_empty());
    }

    #[test]
    fn test_identity_lut() {
        let profile = TitanPrintProfile::default_for_head("Epson_I3200_A1");
        let lut = profile.get_lut("Cyan");
        assert_eq!(lut.len(), 256);
        assert!((lut[0] - 0.0).abs() < 0.001);
        assert!((lut[255] - 1.0).abs() < 0.001);
    }

    #[test]
    fn test_ink_limits() {
        let profile = TitanPrintProfile::default_for_head("Epson_I3200_A1");
        assert_eq!(profile.channel_ink_limit("Cyan"), 100.0);
        assert_eq!(profile.channel_ink_limit("White"), 160.0);
        assert_eq!(profile.total_ink_limit(), 240.0);
    }
}
