// ─────────────────────────────────────────────────────────────────────────────
// Dynamic Head Remapping & Channel Routing Engine
//
// Routes logical 2-bit halftone dot planes from the rip pipeline to
// physical printhead row buffers. Supports:
//   - 1-to-N channel duplication (e.g. White split across 4 rows)
//   - N-to-1 channel merging (stacking inks on one row)
//   - Clogged-nozzle bypass (remap to spare row at runtime)
//   - Active-low differential driver bit inversion
//
// ARCHITECTURE:
//   Logical Channel Buffers → ChannelRouter → Physical Head Buffers → Frame Encoder
//
// This is the runtime data-path companion to `drivers::channel_router` which
// handles configuration/metadata. This module handles the actual byte routing.
// ─────────────────────────────────────────────────────────────────────────────

use serde::{Deserialize, Serialize};
use std::collections::HashMap;

// ═══════════════════════════════════════════════════════════════════════════════
// Data Types
// ═══════════════════════════════════════════════════════════════════════════════

/// Standard logical channel identifiers used by the RIP pipeline.
///
/// Each variant maps to a single 2-bit dot plane produced by the halftoner.
/// The `White(n)` and `Varnish(n)` variants support multi-channel spot inks
/// where the operator needs to split a single logical color across multiple
/// physical nozzle rows (e.g. 4× White on a DTF machine).
#[derive(Debug, Clone, Hash, Eq, PartialEq, Serialize, Deserialize)]
pub enum LogicalChannel {
    Cyan,
    Magenta,
    Yellow,
    Black,
    LightCyan,
    LightMagenta,
    White(u8),
    Varnish(u8),
    Primer,
    Custom(String),
}

impl LogicalChannel {
    /// Parse a string name into a LogicalChannel.
    pub fn from_name(name: &str) -> Self {
        match name {
            "Cyan" | "c" => Self::Cyan,
            "Magenta" | "m" => Self::Magenta,
            "Yellow" | "y" => Self::Yellow,
            "Black" | "k" => Self::Black,
            "LightCyan" | "lc" => Self::LightCyan,
            "LightMagenta" | "lm" => Self::LightMagenta,
            "Primer" => Self::Primer,
            other if other.starts_with("White") => {
                let n = other
                    .strip_prefix("White")
                    .and_then(|s| s.parse::<u8>().ok())
                    .unwrap_or(1);
                Self::White(n)
            }
            other if other.starts_with("Varnish") => {
                let n = other
                    .strip_prefix("Varnish")
                    .and_then(|s| s.parse::<u8>().ok())
                    .unwrap_or(1);
                Self::Varnish(n)
            }
            other => Self::Custom(other.to_string()),
        }
    }

    /// Convert back to a display string.
    pub fn to_name(&self) -> String {
        match self {
            Self::Cyan => "Cyan".into(),
            Self::Magenta => "Magenta".into(),
            Self::Yellow => "Yellow".into(),
            Self::Black => "Black".into(),
            Self::LightCyan => "LightCyan".into(),
            Self::LightMagenta => "LightMagenta".into(),
            Self::Primer => "Primer".into(),
            Self::White(n) => format!("White{n}"),
            Self::Varnish(n) => format!("Varnish{n}"),
            Self::Custom(s) => s.clone(),
        }
    }
}

/// Identifies a target physical location on a printer's carriage.
#[derive(Debug, Clone, Copy, Hash, Eq, PartialEq, Serialize, Deserialize)]
pub struct PhysicalNozzleRow {
    /// Printhead index on the carriage (0-based).
    pub head_index: usize,
    /// Nozzle row index on the head (0-based).
    pub row_index: usize,
}

/// A single routing rule: source logical channel → target physical row.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChannelMappingRule {
    /// Source logical channel produced by the halftoner.
    pub source: LogicalChannel,
    /// Target physical nozzle row on the carriage.
    pub target: PhysicalNozzleRow,
    /// Whether this rule is active. Disabled rules are skipped.
    pub enabled: bool,
    /// Invert all bits before writing. Supports active-low differential
    /// driver boards where 0 = fire and 1 = hold.
    pub invert_bits: bool,
}

/// Describes a physical printhead's capabilities.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HeadConfig {
    /// 0-based position on the carriage.
    pub head_index: usize,
    /// Printhead model name (e.g. "Epson_I3200_A1").
    pub model_name: String,
    /// Total nozzle rows on this head (e.g. 4 for I3200).
    pub total_rows: usize,
    /// Nozzles per row (e.g. 800 for I3200).
    pub nozzles_per_row: usize,
}

/// A physical head's row buffers filled by the router.
#[derive(Debug, Clone)]
pub struct PhysicalHeadBuffer {
    pub head_index: usize,
    /// Bytes per row = ceil(width_pixels / 4) for 2-bit packed dots.
    pub bytes_per_row: usize,
    /// One buffer per nozzle row. Each byte holds 4 pixels of 2-bit dots.
    pub rows: Vec<Vec<u8>>,
}

// ═══════════════════════════════════════════════════════════════════════════════
// Channel Router
// ═══════════════════════════════════════════════════════════════════════════════

/// Runtime channel routing engine.
///
/// Builds a lookup table from mapping rules, then routes logical halftone
/// buffers to physical head row buffers via bitwise operations.
pub struct ChannelRouter {
    heads: Vec<HeadConfig>,
    rules: Vec<ChannelMappingRule>,
    /// Precomputed: LogicalChannel → enabled rules targeting it.
    lookup_table: HashMap<LogicalChannel, Vec<ChannelMappingRule>>,
}

impl ChannelRouter {
    pub fn new(heads: Vec<HeadConfig>, rules: Vec<ChannelMappingRule>) -> Self {
        let mut lookup_table: HashMap<LogicalChannel, Vec<ChannelMappingRule>> = HashMap::new();

        for rule in &rules {
            if rule.enabled {
                lookup_table
                    .entry(rule.source.clone())
                    .or_default()
                    .push(rule.clone());
            }
        }

        Self {
            heads,
            rules,
            lookup_table,
        }
    }

    /// Returns the head configurations.
    pub fn heads(&self) -> &[HeadConfig] {
        &self.heads
    }

    /// Returns all mapping rules (enabled and disabled).
    pub fn rules(&self) -> &[ChannelMappingRule] {
        &self.rules
    }

    /// Returns the number of enabled routing rules.
    pub fn active_rule_count(&self) -> usize {
        self.rules.iter().filter(|r| r.enabled).count()
    }

    /// Allocates zeroed physical buffers matching current head configs.
    ///
    /// `total_pixels` is width × height (total pixel count across all scanlines).
    /// Each row gets `ceil(total_pixels / 4)` bytes for 2-bit packed encoding.
    pub fn allocate_head_buffers(&self, total_pixels: usize) -> Vec<PhysicalHeadBuffer> {
        let bytes_per_row = total_pixels.div_ceil(4);

        self.heads
            .iter()
            .map(|h| PhysicalHeadBuffer {
                head_index: h.head_index,
                bytes_per_row,
                rows: vec![vec![0u8; bytes_per_row]; h.total_rows],
            })
            .collect()
    }

    /// Routes logical halftone channel buffers to physical printhead row buffers.
    ///
    /// Each logical channel's packed 2-bit dot data is written (OR'd) into
    /// the target physical rows. Multiple rules for the same logical channel
    /// cause data duplication (e.g. White split across 4 rows).
    ///
    /// Bit inversion is applied when `invert_bits` is set on a rule.
    ///
    /// # Arguments
    /// * `logical_data` - Map of LogicalChannel → packed 2-bit buffer
    /// * `width_pixels` - Scanline width in pixels (for buffer sizing)
    /// * `height_scanlines` - Number of scanlines
    pub fn route_channels(
        &self,
        logical_data: &HashMap<LogicalChannel, &[u8]>,
        width_pixels: usize,
        height_scanlines: usize,
    ) -> Vec<PhysicalHeadBuffer> {
        let total_pixels = width_pixels * height_scanlines;
        let mut physical_buffers = self.allocate_head_buffers(total_pixels);

        for (channel, &src_buffer) in logical_data {
            if let Some(target_rules) = self.lookup_table.get(channel) {
                for rule in target_rules {
                    let head_idx = rule.target.head_index;
                    let row_idx = rule.target.row_index;

                    if let Some(target_head) = physical_buffers
                        .iter_mut()
                        .find(|h| h.head_index == head_idx)
                        && row_idx < target_head.rows.len()
                    {
                        let dst_row = &mut target_head.rows[row_idx];
                        let copy_len = dst_row.len().min(src_buffer.len());

                        if rule.invert_bits {
                            for i in 0..copy_len {
                                dst_row[i] |= !src_buffer[i];
                            }
                        } else {
                            for i in 0..copy_len {
                                dst_row[i] |= src_buffer[i];
                            }
                        }
                    }
                }
            }
        }

        physical_buffers
    }

    /// Convenience: route a single logical channel into pre-allocated buffers.
    pub fn route_single_channel(
        &self,
        channel: &LogicalChannel,
        src_buffer: &[u8],
        physical_buffers: &mut [PhysicalHeadBuffer],
    ) {
        if let Some(target_rules) = self.lookup_table.get(channel) {
            for rule in target_rules {
                let head_idx = rule.target.head_index;
                let row_idx = rule.target.row_index;

                if let Some(target_head) = physical_buffers
                    .iter_mut()
                    .find(|h| h.head_index == head_idx)
                    && row_idx < target_head.rows.len()
                {
                    let dst_row = &mut target_head.rows[row_idx];
                    let copy_len = dst_row.len().min(src_buffer.len());

                    if rule.invert_bits {
                        for i in 0..copy_len {
                            dst_row[i] |= !src_buffer[i];
                        }
                    } else {
                        for i in 0..copy_len {
                            dst_row[i] |= src_buffer[i];
                        }
                    }
                }
            }
        }
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
// Built-in Machine Profiles
// ═══════════════════════════════════════════════════════════════════════════════

/// Returns a standard DTF 2×I3200 routing configuration (CMYK + 4×White).
pub fn dtf_2xi3200_rules() -> (Vec<HeadConfig>, Vec<ChannelMappingRule>) {
    let heads = vec![
        HeadConfig {
            head_index: 0,
            model_name: "Epson_I3200_A1".into(),
            total_rows: 4,
            nozzles_per_row: 800,
        },
        HeadConfig {
            head_index: 1,
            model_name: "Epson_I3200_A1".into(),
            total_rows: 4,
            nozzles_per_row: 800,
        },
    ];

    let rules = vec![
        ChannelMappingRule {
            source: LogicalChannel::Cyan,
            target: PhysicalNozzleRow {
                head_index: 0,
                row_index: 0,
            },
            enabled: true,
            invert_bits: false,
        },
        ChannelMappingRule {
            source: LogicalChannel::Magenta,
            target: PhysicalNozzleRow {
                head_index: 0,
                row_index: 1,
            },
            enabled: true,
            invert_bits: false,
        },
        ChannelMappingRule {
            source: LogicalChannel::Yellow,
            target: PhysicalNozzleRow {
                head_index: 0,
                row_index: 2,
            },
            enabled: true,
            invert_bits: false,
        },
        ChannelMappingRule {
            source: LogicalChannel::Black,
            target: PhysicalNozzleRow {
                head_index: 0,
                row_index: 3,
            },
            enabled: true,
            invert_bits: false,
        },
        ChannelMappingRule {
            source: LogicalChannel::White(1),
            target: PhysicalNozzleRow {
                head_index: 1,
                row_index: 0,
            },
            enabled: true,
            invert_bits: false,
        },
        ChannelMappingRule {
            source: LogicalChannel::White(2),
            target: PhysicalNozzleRow {
                head_index: 1,
                row_index: 1,
            },
            enabled: true,
            invert_bits: false,
        },
        ChannelMappingRule {
            source: LogicalChannel::White(3),
            target: PhysicalNozzleRow {
                head_index: 1,
                row_index: 2,
            },
            enabled: true,
            invert_bits: false,
        },
        ChannelMappingRule {
            source: LogicalChannel::White(4),
            target: PhysicalNozzleRow {
                head_index: 1,
                row_index: 3,
            },
            enabled: true,
            invert_bits: false,
        },
    ];

    (heads, rules)
}

/// Returns a UV flatbed 4×I3200 configuration (CMYK + White + Varnish).
pub fn uv_4xi3200_rules() -> (Vec<HeadConfig>, Vec<ChannelMappingRule>) {
    let heads = vec![
        HeadConfig {
            head_index: 0,
            model_name: "Epson_I3200_U1".into(),
            total_rows: 4,
            nozzles_per_row: 800,
        },
        HeadConfig {
            head_index: 1,
            model_name: "Epson_I3200_U1".into(),
            total_rows: 4,
            nozzles_per_row: 800,
        },
        HeadConfig {
            head_index: 2,
            model_name: "Epson_I3200_U1".into(),
            total_rows: 4,
            nozzles_per_row: 800,
        },
        HeadConfig {
            head_index: 3,
            model_name: "Epson_I3200_U1".into(),
            total_rows: 4,
            nozzles_per_row: 800,
        },
    ];

    let rules = vec![
        // Head 0: CMYK
        ChannelMappingRule {
            source: LogicalChannel::Cyan,
            target: PhysicalNozzleRow {
                head_index: 0,
                row_index: 0,
            },
            enabled: true,
            invert_bits: false,
        },
        ChannelMappingRule {
            source: LogicalChannel::Magenta,
            target: PhysicalNozzleRow {
                head_index: 0,
                row_index: 1,
            },
            enabled: true,
            invert_bits: false,
        },
        ChannelMappingRule {
            source: LogicalChannel::Yellow,
            target: PhysicalNozzleRow {
                head_index: 0,
                row_index: 2,
            },
            enabled: true,
            invert_bits: false,
        },
        ChannelMappingRule {
            source: LogicalChannel::Black,
            target: PhysicalNozzleRow {
                head_index: 0,
                row_index: 3,
            },
            enabled: true,
            invert_bits: false,
        },
        // Head 1: White ×4 (split for even deposition)
        ChannelMappingRule {
            source: LogicalChannel::White(1),
            target: PhysicalNozzleRow {
                head_index: 1,
                row_index: 0,
            },
            enabled: true,
            invert_bits: false,
        },
        ChannelMappingRule {
            source: LogicalChannel::White(1),
            target: PhysicalNozzleRow {
                head_index: 1,
                row_index: 1,
            },
            enabled: true,
            invert_bits: false,
        },
        ChannelMappingRule {
            source: LogicalChannel::White(1),
            target: PhysicalNozzleRow {
                head_index: 1,
                row_index: 2,
            },
            enabled: true,
            invert_bits: false,
        },
        ChannelMappingRule {
            source: LogicalChannel::White(1),
            target: PhysicalNozzleRow {
                head_index: 1,
                row_index: 3,
            },
            enabled: true,
            invert_bits: false,
        },
        // Head 2: Varnish ×4
        ChannelMappingRule {
            source: LogicalChannel::Varnish(1),
            target: PhysicalNozzleRow {
                head_index: 2,
                row_index: 0,
            },
            enabled: true,
            invert_bits: false,
        },
        ChannelMappingRule {
            source: LogicalChannel::Varnish(1),
            target: PhysicalNozzleRow {
                head_index: 2,
                row_index: 1,
            },
            enabled: true,
            invert_bits: false,
        },
        ChannelMappingRule {
            source: LogicalChannel::Varnish(1),
            target: PhysicalNozzleRow {
                head_index: 2,
                row_index: 2,
            },
            enabled: true,
            invert_bits: false,
        },
        ChannelMappingRule {
            source: LogicalChannel::Varnish(1),
            target: PhysicalNozzleRow {
                head_index: 2,
                row_index: 3,
            },
            enabled: true,
            invert_bits: false,
        },
        // Head 3: Primer + Light colors
        ChannelMappingRule {
            source: LogicalChannel::Primer,
            target: PhysicalNozzleRow {
                head_index: 3,
                row_index: 0,
            },
            enabled: true,
            invert_bits: false,
        },
        ChannelMappingRule {
            source: LogicalChannel::LightCyan,
            target: PhysicalNozzleRow {
                head_index: 3,
                row_index: 1,
            },
            enabled: true,
            invert_bits: false,
        },
        ChannelMappingRule {
            source: LogicalChannel::LightMagenta,
            target: PhysicalNozzleRow {
                head_index: 3,
                row_index: 2,
            },
            enabled: true,
            invert_bits: false,
        },
    ];

    (heads, rules)
}

// ═══════════════════════════════════════════════════════════════════════════════
// Tests
// ═══════════════════════════════════════════════════════════════════════════════

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_cmyk_routing_to_single_head() {
        let heads = vec![HeadConfig {
            head_index: 0,
            model_name: "I3200".into(),
            total_rows: 4,
            nozzles_per_row: 800,
        }];
        let rules = vec![
            ChannelMappingRule {
                source: LogicalChannel::Cyan,
                target: PhysicalNozzleRow {
                    head_index: 0,
                    row_index: 0,
                },
                enabled: true,
                invert_bits: false,
            },
            ChannelMappingRule {
                source: LogicalChannel::Magenta,
                target: PhysicalNozzleRow {
                    head_index: 0,
                    row_index: 1,
                },
                enabled: true,
                invert_bits: false,
            },
            ChannelMappingRule {
                source: LogicalChannel::Yellow,
                target: PhysicalNozzleRow {
                    head_index: 0,
                    row_index: 2,
                },
                enabled: true,
                invert_bits: false,
            },
            ChannelMappingRule {
                source: LogicalChannel::Black,
                target: PhysicalNozzleRow {
                    head_index: 0,
                    row_index: 3,
                },
                enabled: true,
                invert_bits: false,
            },
        ];

        let router = ChannelRouter::new(heads, rules);

        let cyan = vec![0b11_00_10_01; 8];
        let magenta = vec![0b00_11_00_11; 8];
        let yellow = vec![0b10_10_10_10; 8];
        let black = vec![0b01_01_01_01; 8];

        let mut logical = HashMap::new();
        logical.insert(LogicalChannel::Cyan, cyan.as_slice());
        logical.insert(LogicalChannel::Magenta, magenta.as_slice());
        logical.insert(LogicalChannel::Yellow, yellow.as_slice());
        logical.insert(LogicalChannel::Black, black.as_slice());

        let result = router.route_channels(&logical, 32, 1);

        assert_eq!(result.len(), 1);
        assert_eq!(result[0].rows[0], cyan);
        assert_eq!(result[0].rows[1], magenta);
        assert_eq!(result[0].rows[2], yellow);
        assert_eq!(result[0].rows[3], black);
    }

    #[test]
    fn test_white_duplication_across_rows() {
        let heads = vec![HeadConfig {
            head_index: 1,
            model_name: "I3200".into(),
            total_rows: 4,
            nozzles_per_row: 800,
        }];
        let rules = vec![
            ChannelMappingRule {
                source: LogicalChannel::White(1),
                target: PhysicalNozzleRow {
                    head_index: 1,
                    row_index: 0,
                },
                enabled: true,
                invert_bits: false,
            },
            ChannelMappingRule {
                source: LogicalChannel::White(1),
                target: PhysicalNozzleRow {
                    head_index: 1,
                    row_index: 1,
                },
                enabled: true,
                invert_bits: false,
            },
            ChannelMappingRule {
                source: LogicalChannel::White(1),
                target: PhysicalNozzleRow {
                    head_index: 1,
                    row_index: 2,
                },
                enabled: true,
                invert_bits: false,
            },
            ChannelMappingRule {
                source: LogicalChannel::White(1),
                target: PhysicalNozzleRow {
                    head_index: 1,
                    row_index: 3,
                },
                enabled: true,
                invert_bits: false,
            },
        ];

        let router = ChannelRouter::new(heads, rules);

        let white = vec![0b01_01_01_01; 16];
        let mut logical = HashMap::new();
        logical.insert(LogicalChannel::White(1), white.as_slice());

        let result = router.route_channels(&logical, 64, 1);

        assert_eq!(result.len(), 1);
        // All 4 rows should have the same White data
        for row in &result[0].rows {
            assert_eq!(*row, white);
        }
    }

    #[test]
    fn test_clogged_nozzle_remap() {
        // 2-head DTF: Head 0 = CMYK, Head 1 = WWWW
        // Cyan row on Head 0 clogs → remap to Head 1 Row 0 (spare)
        let heads = vec![
            HeadConfig {
                head_index: 0,
                model_name: "I3200".into(),
                total_rows: 4,
                nozzles_per_row: 800,
            },
            HeadConfig {
                head_index: 1,
                model_name: "I3200".into(),
                total_rows: 4,
                nozzles_per_row: 800,
            },
        ];

        // Cyan disabled on Head 0, remapped to Head 1 Row 0
        let rules = vec![
            ChannelMappingRule {
                source: LogicalChannel::Cyan,
                target: PhysicalNozzleRow {
                    head_index: 0,
                    row_index: 0,
                },
                enabled: false,
                invert_bits: false,
            },
            ChannelMappingRule {
                source: LogicalChannel::Cyan,
                target: PhysicalNozzleRow {
                    head_index: 1,
                    row_index: 0,
                },
                enabled: true,
                invert_bits: false,
            },
            ChannelMappingRule {
                source: LogicalChannel::Magenta,
                target: PhysicalNozzleRow {
                    head_index: 0,
                    row_index: 1,
                },
                enabled: true,
                invert_bits: false,
            },
        ];

        let router = ChannelRouter::new(heads, rules);

        let cyan = vec![0xFF; 8];
        let magenta = vec![0xAA; 8];
        let mut logical = HashMap::new();
        logical.insert(LogicalChannel::Cyan, cyan.as_slice());
        logical.insert(LogicalChannel::Magenta, magenta.as_slice());

        let result = router.route_channels(&logical, 32, 1);

        // Head 0 Row 0 should be empty (Cyan disabled)
        assert_eq!(result[0].rows[0], vec![0x00; 8]);
        // Head 0 Row 1 should have Magenta
        assert_eq!(result[0].rows[1], magenta);
        // Head 1 Row 0 should have Cyan (remapped)
        assert_eq!(result[1].rows[0], cyan);
    }

    #[test]
    fn test_bit_inversion() {
        let heads = vec![HeadConfig {
            head_index: 0,
            model_name: "I3200".into(),
            total_rows: 1,
            nozzles_per_row: 800,
        }];
        let rules = vec![ChannelMappingRule {
            source: LogicalChannel::Cyan,
            target: PhysicalNozzleRow {
                head_index: 0,
                row_index: 0,
            },
            enabled: true,
            invert_bits: true,
        }];

        let router = ChannelRouter::new(heads, rules);

        let cyan = vec![0b11_00_10_01; 4];
        let mut logical = HashMap::new();
        logical.insert(LogicalChannel::Cyan, cyan.as_slice());

        let result = router.route_channels(&logical, 16, 1);

        // All bits inverted: 0b11_00_10_01 → 0b00_11_01_10
        assert_eq!(result[0].rows[0][0], 0b00_11_01_10);
    }

    #[test]
    fn test_disabled_rules_skipped() {
        let heads = vec![HeadConfig {
            head_index: 0,
            model_name: "I3200".into(),
            total_rows: 2,
            nozzles_per_row: 800,
        }];
        let rules = vec![
            ChannelMappingRule {
                source: LogicalChannel::Cyan,
                target: PhysicalNozzleRow {
                    head_index: 0,
                    row_index: 0,
                },
                enabled: false,
                invert_bits: false,
            },
            ChannelMappingRule {
                source: LogicalChannel::Magenta,
                target: PhysicalNozzleRow {
                    head_index: 0,
                    row_index: 1,
                },
                enabled: true,
                invert_bits: false,
            },
        ];

        let router = ChannelRouter::new(heads, rules);
        assert_eq!(router.active_rule_count(), 1);

        let cyan = vec![0xFF; 4];
        let magenta = vec![0xCC; 4];
        let mut logical = HashMap::new();
        logical.insert(LogicalChannel::Cyan, cyan.as_slice());
        logical.insert(LogicalChannel::Magenta, magenta.as_slice());

        let result = router.route_channels(&logical, 16, 1);

        // Cyan rule disabled → Row 0 stays zero
        assert_eq!(result[0].rows[0], vec![0x00; 4]);
        // Magenta → Row 1
        assert_eq!(result[0].rows[1], magenta);
    }

    #[test]
    fn test_channel_name_parsing() {
        assert_eq!(LogicalChannel::from_name("Cyan"), LogicalChannel::Cyan);
        assert_eq!(
            LogicalChannel::from_name("White1"),
            LogicalChannel::White(1)
        );
        assert_eq!(
            LogicalChannel::from_name("White4"),
            LogicalChannel::White(4)
        );
        assert_eq!(
            LogicalChannel::from_name("Varnish1"),
            LogicalChannel::Varnish(1)
        );
        assert_eq!(LogicalChannel::from_name("Primer"), LogicalChannel::Primer);
        assert_eq!(
            LogicalChannel::from_name("MyCustom"),
            LogicalChannel::Custom("MyCustom".into())
        );

        assert_eq!(LogicalChannel::Cyan.to_name(), "Cyan");
        assert_eq!(LogicalChannel::White(3).to_name(), "White3");
        assert_eq!(LogicalChannel::Varnish(2).to_name(), "Varnish2");
    }

    #[test]
    fn test_dtf_profile_has_8_rules() {
        let (heads, rules) = dtf_2xi3200_rules();
        assert_eq!(heads.len(), 2);
        assert_eq!(rules.len(), 8);
        assert!(rules.iter().all(|r| r.enabled));
    }

    #[test]
    fn test_uv_profile_has_4_heads() {
        let (heads, rules) = uv_4xi3200_rules();
        assert_eq!(heads.len(), 4);
        assert!(rules.len() >= 13);
    }

    #[test]
    fn test_empty_logical_data_produces_zeroed_buffers() {
        let heads = vec![HeadConfig {
            head_index: 0,
            model_name: "I3200".into(),
            total_rows: 4,
            nozzles_per_row: 800,
        }];
        let rules = vec![ChannelMappingRule {
            source: LogicalChannel::Cyan,
            target: PhysicalNozzleRow {
                head_index: 0,
                row_index: 0,
            },
            enabled: true,
            invert_bits: false,
        }];

        let router = ChannelRouter::new(heads, rules);
        let logical: HashMap<LogicalChannel, &[u8]> = HashMap::new();

        let result = router.route_channels(&logical, 32, 1);
        assert_eq!(result.len(), 1);
        for row in &result[0].rows {
            assert!(row.iter().all(|&b| b == 0));
        }
    }

    #[test]
    fn test_buffer_size_calculation() {
        let heads = vec![HeadConfig {
            head_index: 0,
            model_name: "I3200".into(),
            total_rows: 2,
            nozzles_per_row: 800,
        }];
        let rules = vec![];

        let router = ChannelRouter::new(heads, rules);

        // 33 pixels → ceil(33/4) = 9 bytes per row
        let bufs = router.allocate_head_buffers(33);
        assert_eq!(bufs[0].bytes_per_row, 9);
        assert_eq!(bufs[0].rows[0].len(), 9);
        assert_eq!(bufs[0].rows[1].len(), 9);
    }

    #[test]
    fn test_route_single_channel() {
        let heads = vec![HeadConfig {
            head_index: 0,
            model_name: "I3200".into(),
            total_rows: 2,
            nozzles_per_row: 800,
        }];
        let rules = vec![ChannelMappingRule {
            source: LogicalChannel::Cyan,
            target: PhysicalNozzleRow {
                head_index: 0,
                row_index: 0,
            },
            enabled: true,
            invert_bits: false,
        }];

        let router = ChannelRouter::new(heads, rules);
        let mut bufs = router.allocate_head_buffers(16);

        let cyan = vec![0xAB; 4];
        router.route_single_channel(&LogicalChannel::Cyan, &cyan, &mut bufs);

        assert_eq!(bufs[0].rows[0], cyan);
        assert_eq!(bufs[0].rows[1], vec![0x00; 4]);
    }

    #[test]
    fn test_stagger_alignment_offset() {
        // Verify that a full I3200 width doesn't corrupt data
        let heads = vec![HeadConfig {
            head_index: 0,
            model_name: "I3200".into(),
            total_rows: 1,
            nozzles_per_row: 800,
        }];
        let rules = vec![ChannelMappingRule {
            source: LogicalChannel::Cyan,
            target: PhysicalNozzleRow {
                head_index: 0,
                row_index: 0,
            },
            enabled: true,
            invert_bits: false,
        }];

        let router = ChannelRouter::new(heads, rules);

        // 3200 pixels = 800 bytes (full I3200 width at 2-bit packing: 4 pixels/byte)
        let cyan = vec![0b10_10_10_10; 800];
        let mut logical = HashMap::new();
        logical.insert(LogicalChannel::Cyan, cyan.as_slice());

        let result = router.route_channels(&logical, 3200, 1);
        assert_eq!(result[0].rows[0], cyan);
        assert_eq!(result[0].rows[0].len(), 800);
    }
}
