// ─────────────────────────────────────────────────────────────────────────────
// Dynamic Channel Router — Logical-to-Physical Nozzle Remapping
//
// Solves the legacy RIP problem of rigid channel mapping. Operators can
// re-route any logical color (C, M, Y, K, W1–W4, Varnish) to any physical
// nozzle row on any printhead without buying new software modules.
//
// ARCHITECTURE:
//   Artwork CMYK+ → ChannelRouter → Physical nozzle row buffers → Driver
//
// EXAMPLE (DTF 2-head I3200):
//   Head 0: [C→Row0, M→Row1, Y→Row2, K→Row3]
//   Head 1: [W1→Row0, W2→Row1, W3→Row2, W4→Row3]
//
// If White clogs on Head 2 Row 0, remap W1 → Head 2 Row 3 in 1 click.
// ─────────────────────────────────────────────────────────────────────────────

use serde::{Deserialize, Serialize};
use std::collections::HashMap;

/// A single logical-to-physical channel mapping.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChannelMapping {
    /// Logical color name (e.g. "Cyan", "White_1", "Varnish").
    pub logical_color: String,
    /// Physical head index (0-based).
    pub head_index: u32,
    /// Physical nozzle row on the head (0-based).
    pub physical_nozzle_row: u32,
    /// Ink limit override for this channel (0.0–1.0, None = use profile default).
    pub ink_limit_override: Option<f32>,
    /// Whether this channel is active (allows disabling a clogged head).
    pub enabled: bool,
}

/// Complete head layout for a machine configuration.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HeadLayout {
    /// Head index (0-based position on carriage).
    pub head_index: u32,
    /// Printhead model identifier (e.g. "Epson_I3200_A1").
    pub model: String,
    /// Number of nozzle rows on this head.
    pub nozzle_rows: u32,
    /// Nozzles per row.
    pub nozzles_per_row: u32,
    /// Channel mappings for this head.
    pub channels: Vec<ChannelMapping>,
}

/// Machine profile — complete hardware configuration.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MachineProfile {
    /// Profile identifier (e.g. "Audley_60cm_DTF_2xI3200").
    pub profile_id: String,
    /// Human-readable name.
    pub display_name: String,
    /// Board protocol string (e.g. "hoson_tcp").
    pub board_protocol: String,
    /// Total printhead count.
    pub head_count: u32,
    /// Head layout array.
    pub head_layouts: Vec<HeadLayout>,
    /// Total number of logical color channels.
    pub total_channels: u32,
    /// Supported ink types.
    pub ink_types: Vec<String>,
    /// Maximum media width in mm.
    pub max_media_width_mm: f32,
}

/// The Dynamic Channel Router Engine.
///
/// Maintains a mapping from logical color names to physical (head, row) pairs
/// and can remap artwork channel buffers to physical nozzle row buffers.
pub struct ChannelRouter {
    profile: MachineProfile,
    /// Fast lookup: logical_color → (head_index, nozzle_row)
    routing_table: HashMap<String, (u32, u32)>,
    /// Active channel count (only enabled channels).
    active_channels: u32,
}

impl ChannelRouter {
    /// Creates a new router from a machine profile.
    pub fn new(profile: MachineProfile) -> Self {
        let mut routing_table = HashMap::new();
        let mut active_channels = 0u32;

        for head in &profile.head_layouts {
            for ch in &head.channels {
                if ch.enabled {
                    routing_table.insert(
                        ch.logical_color.clone(),
                        (head.head_index, ch.physical_nozzle_row),
                    );
                    active_channels += 1;
                }
            }
        }

        Self {
            profile,
            routing_table,
            active_channels,
        }
    }

    /// Returns the physical (head_index, nozzle_row) for a logical color.
    pub fn resolve_channel(&self, logical_color: &str) -> Option<(u32, u32)> {
        self.routing_table.get(logical_color).copied()
    }

    /// Returns all active logical color names in order.
    pub fn active_logical_colors(&self) -> Vec<String> {
        let mut colors = Vec::new();
        for head in &self.profile.head_layouts {
            for ch in &head.channels {
                if ch.enabled {
                    colors.push(ch.logical_color.clone());
                }
            }
        }
        colors
    }

    /// Remap a logical color to a new physical position.
    pub fn remap_channel(
        &mut self,
        logical_color: &str,
        new_head_index: u32,
        new_nozzle_row: u32,
    ) -> Result<(), String> {
        // Validate head index
        if new_head_index >= self.profile.head_count {
            return Err(format!(
                "Head index {} out of range (max {})",
                new_head_index,
                self.profile.head_count - 1
            ));
        }

        // Validate nozzle row
        let head = self
            .profile
            .head_layouts
            .iter()
            .find(|h| h.head_index == new_head_index);
        let max_rows = head.map(|h| h.nozzle_rows).unwrap_or(0);
        if new_nozzle_row >= max_rows {
            return Err(format!(
                "Nozzle row {} out of range for head {} (max {})",
                new_nozzle_row,
                new_head_index,
                max_rows - 1
            ));
        }

        // Check if target slot is already occupied
        for head in &self.profile.head_layouts {
            for ch in &head.channels {
                if ch.head_index == new_head_index
                    && ch.physical_nozzle_row == new_nozzle_row
                    && ch.enabled
                    && ch.logical_color != logical_color
                {
                    return Err(format!(
                        "Nozzle row {} on head {} is already occupied by '{}'",
                        new_nozzle_row, new_head_index, ch.logical_color
                    ));
                }
            }
        }

        // Update the mapping
        self.routing_table
            .insert(logical_color.to_string(), (new_head_index, new_nozzle_row));

        // Update the profile
        for head in &mut self.profile.head_layouts {
            for ch in &mut head.channels {
                if ch.logical_color == logical_color {
                    ch.head_index = new_head_index;
                    ch.physical_nozzle_row = new_nozzle_row;
                }
            }
        }

        Ok(())
    }

    /// Enable or disable a channel (e.g. when a head is removed for cleaning).
    pub fn set_channel_enabled(&mut self, logical_color: &str, enabled: bool) {
        for head in &mut self.profile.head_layouts {
            for ch in &mut head.channels {
                if ch.logical_color == logical_color {
                    ch.enabled = enabled;
                }
            }
        }

        // Rebuild routing table
        self.routing_table.clear();
        self.active_channels = 0;
        for head in &self.profile.head_layouts {
            for ch in &head.channels {
                if ch.enabled {
                    self.routing_table.insert(
                        ch.logical_color.clone(),
                        (head.head_index, ch.physical_nozzle_row),
                    );
                    self.active_channels += 1;
                }
            }
        }
    }

    /// Returns the number of active channels.
    pub fn active_channel_count(&self) -> u32 {
        self.active_channels
    }

    /// Returns a reference to the machine profile.
    pub fn profile(&self) -> &MachineProfile {
        &self.profile
    }

    /// Serialize the current routing table to JSON (for UI display).
    pub fn export_routing_table(&self) -> Vec<ChannelMapping> {
        let mut mappings = Vec::new();
        for head in &self.profile.head_layouts {
            for ch in &head.channels {
                mappings.push(ch.clone());
            }
        }
        mappings
    }
}

/// Built-in machine profiles for common configurations.
pub fn built_in_profiles() -> Vec<MachineProfile> {
    vec![
        MachineProfile {
            profile_id: "dtf_2xi3200_hoson".into(),
            display_name: "DTF 2×I3200 (Hoson)".into(),
            board_protocol: "hoson_tcp".into(),
            head_count: 2,
            head_layouts: vec![
                HeadLayout {
                    head_index: 0,
                    model: "Epson_I3200_A1".into(),
                    nozzle_rows: 4,
                    nozzles_per_row: 800,
                    channels: vec![
                        ChannelMapping {
                            logical_color: "Cyan".into(),
                            head_index: 0,
                            physical_nozzle_row: 0,
                            ink_limit_override: None,
                            enabled: true,
                        },
                        ChannelMapping {
                            logical_color: "Magenta".into(),
                            head_index: 0,
                            physical_nozzle_row: 1,
                            ink_limit_override: None,
                            enabled: true,
                        },
                        ChannelMapping {
                            logical_color: "Yellow".into(),
                            head_index: 0,
                            physical_nozzle_row: 2,
                            ink_limit_override: None,
                            enabled: true,
                        },
                        ChannelMapping {
                            logical_color: "Black".into(),
                            head_index: 0,
                            physical_nozzle_row: 3,
                            ink_limit_override: None,
                            enabled: true,
                        },
                    ],
                },
                HeadLayout {
                    head_index: 1,
                    model: "Epson_I3200_A1".into(),
                    nozzle_rows: 4,
                    nozzles_per_row: 800,
                    channels: vec![
                        ChannelMapping {
                            logical_color: "White_1".into(),
                            head_index: 1,
                            physical_nozzle_row: 0,
                            ink_limit_override: None,
                            enabled: true,
                        },
                        ChannelMapping {
                            logical_color: "White_2".into(),
                            head_index: 1,
                            physical_nozzle_row: 1,
                            ink_limit_override: None,
                            enabled: true,
                        },
                        ChannelMapping {
                            logical_color: "White_3".into(),
                            head_index: 1,
                            physical_nozzle_row: 2,
                            ink_limit_override: None,
                            enabled: true,
                        },
                        ChannelMapping {
                            logical_color: "White_4".into(),
                            head_index: 1,
                            physical_nozzle_row: 3,
                            ink_limit_override: None,
                            enabled: true,
                        },
                    ],
                },
            ],
            total_channels: 8,
            ink_types: vec!["DTF Textile Pigment".into()],
            max_media_width_mm: 600.0,
        },
        MachineProfile {
            profile_id: "uv_4xi3200_byhx".into(),
            display_name: "UV Flatbed 4×I3200 (BYHX)".into(),
            board_protocol: "byhx_tcp".into(),
            head_count: 4,
            head_layouts: vec![
                HeadLayout {
                    head_index: 0,
                    model: "Epson_I3200_U1".into(),
                    nozzle_rows: 4,
                    nozzles_per_row: 800,
                    channels: vec![
                        ChannelMapping {
                            logical_color: "Cyan".into(),
                            head_index: 0,
                            physical_nozzle_row: 0,
                            ink_limit_override: None,
                            enabled: true,
                        },
                        ChannelMapping {
                            logical_color: "Magenta".into(),
                            head_index: 0,
                            physical_nozzle_row: 1,
                            ink_limit_override: None,
                            enabled: true,
                        },
                        ChannelMapping {
                            logical_color: "Yellow".into(),
                            head_index: 0,
                            physical_nozzle_row: 2,
                            ink_limit_override: None,
                            enabled: true,
                        },
                        ChannelMapping {
                            logical_color: "Black".into(),
                            head_index: 0,
                            physical_nozzle_row: 3,
                            ink_limit_override: None,
                            enabled: true,
                        },
                    ],
                },
                HeadLayout {
                    head_index: 1,
                    model: "Epson_I3200_U1".into(),
                    nozzle_rows: 4,
                    nozzles_per_row: 800,
                    channels: vec![
                        ChannelMapping {
                            logical_color: "White_1".into(),
                            head_index: 1,
                            physical_nozzle_row: 0,
                            ink_limit_override: None,
                            enabled: true,
                        },
                        ChannelMapping {
                            logical_color: "White_2".into(),
                            head_index: 1,
                            physical_nozzle_row: 1,
                            ink_limit_override: None,
                            enabled: true,
                        },
                        ChannelMapping {
                            logical_color: "White_3".into(),
                            head_index: 1,
                            physical_nozzle_row: 2,
                            ink_limit_override: None,
                            enabled: true,
                        },
                        ChannelMapping {
                            logical_color: "White_4".into(),
                            head_index: 1,
                            physical_nozzle_row: 3,
                            ink_limit_override: None,
                            enabled: true,
                        },
                    ],
                },
                HeadLayout {
                    head_index: 2,
                    model: "Epson_I3200_U1".into(),
                    nozzle_rows: 4,
                    nozzles_per_row: 800,
                    channels: vec![
                        ChannelMapping {
                            logical_color: "Varnish_1".into(),
                            head_index: 2,
                            physical_nozzle_row: 0,
                            ink_limit_override: Some(0.7),
                            enabled: true,
                        },
                        ChannelMapping {
                            logical_color: "Varnish_2".into(),
                            head_index: 2,
                            physical_nozzle_row: 1,
                            ink_limit_override: Some(0.7),
                            enabled: true,
                        },
                        ChannelMapping {
                            logical_color: "Primer_1".into(),
                            head_index: 2,
                            physical_nozzle_row: 2,
                            ink_limit_override: Some(0.5),
                            enabled: true,
                        },
                        ChannelMapping {
                            logical_color: "Primer_2".into(),
                            head_index: 2,
                            physical_nozzle_row: 3,
                            ink_limit_override: Some(0.5),
                            enabled: true,
                        },
                    ],
                },
                HeadLayout {
                    head_index: 3,
                    model: "Epson_I3200_U1".into(),
                    nozzle_rows: 4,
                    nozzles_per_row: 800,
                    channels: vec![
                        ChannelMapping {
                            logical_color: "Cyan_Light".into(),
                            head_index: 3,
                            physical_nozzle_row: 0,
                            ink_limit_override: None,
                            enabled: true,
                        },
                        ChannelMapping {
                            logical_color: "Magenta_Light".into(),
                            head_index: 3,
                            physical_nozzle_row: 1,
                            ink_limit_override: None,
                            enabled: true,
                        },
                        ChannelMapping {
                            logical_color: "Yellow_Light".into(),
                            head_index: 3,
                            physical_nozzle_row: 2,
                            ink_limit_override: None,
                            enabled: true,
                        },
                        ChannelMapping {
                            logical_color: "Black_Light".into(),
                            head_index: 3,
                            physical_nozzle_row: 3,
                            ink_limit_override: None,
                            enabled: true,
                        },
                    ],
                },
            ],
            total_channels: 16,
            ink_types: vec!["UV Curable".into()],
            max_media_width_mm: 1200.0,
        },
    ]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_router_resolve_channel() {
        let profiles = built_in_profiles();
        let router = ChannelRouter::new(profiles[0].clone());
        assert_eq!(router.resolve_channel("Cyan"), Some((0, 0)));
        assert_eq!(router.resolve_channel("Magenta"), Some((0, 1)));
        assert_eq!(router.resolve_channel("White_1"), Some((1, 0)));
        assert_eq!(router.resolve_channel("NonExistent"), None);
    }

    #[test]
    fn test_router_active_channels() {
        let profiles = built_in_profiles();
        let router = ChannelRouter::new(profiles[0].clone());
        assert_eq!(router.active_channel_count(), 8);
        let colors = router.active_logical_colors();
        assert_eq!(colors.len(), 8);
        assert!(colors.contains(&"Cyan".to_string()));
        assert!(colors.contains(&"White_4".to_string()));
    }

    #[test]
    fn test_router_disable_channel() {
        let profiles = built_in_profiles();
        let mut router = ChannelRouter::new(profiles[0].clone());
        router.set_channel_enabled("White_3", false);
        assert_eq!(router.active_channel_count(), 7);
        assert!(router.resolve_channel("White_3").is_none());
    }

    #[test]
    fn test_router_remap_channel() {
        let profiles = built_in_profiles();
        let mut router = ChannelRouter::new(profiles[0].clone());
        // Free slot (1, 3) first — it's occupied by White_4
        router.set_channel_enabled("White_4", false);
        router.remap_channel("Cyan", 1, 3).unwrap();
        assert_eq!(router.resolve_channel("Cyan"), Some((1, 3)));
    }

    #[test]
    fn test_router_remap_out_of_range() {
        let profiles = built_in_profiles();
        let mut router = ChannelRouter::new(profiles[0].clone());
        assert!(router.remap_channel("Cyan", 5, 0).is_err());
    }

    #[test]
    fn test_router_remap_occupied_slot() {
        let profiles = built_in_profiles();
        let mut router = ChannelRouter::new(profiles[0].clone());
        // White_1 is already at (1, 0), try to put Cyan there
        assert!(router.remap_channel("Cyan", 1, 0).is_err());
    }

    #[test]
    fn test_built_in_profiles_count() {
        let profiles = built_in_profiles();
        assert_eq!(profiles.len(), 2);
    }
}
