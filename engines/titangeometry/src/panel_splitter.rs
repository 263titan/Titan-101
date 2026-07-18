// ─────────────────────────────────────────────────────────────────────────────
// panel_splitter.rs — Grand-format mural multi-panel tile-chopping engine.
// Splits a single large artwork into vertical strips with configurable
// overlap bleed and gutter, generating crop marks for physical assembly.
// Optimised for wide-format (2m+) and super-wide (5m+) printer output.
// ─────────────────────────────────────────────────────────────────────────────

use serde::{Deserialize, Serialize};

/// Configuration for splitting artwork into printable panels.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PanelSplitConfig {
    /// Total artwork width in millimetres.
    pub artwork_width_mm: f64,
    /// Total artwork height in millimetres.
    pub artwork_height_mm: f64,
    /// Maximum printable width of one panel (printer media width) in mm.
    pub max_panel_width_mm: f64,
    /// Overlap bleed between adjacent panels in mm (for seamless physical assembly).
    pub overlap_mm: f64,
    /// Physical gutter spacing between crop marks in mm (visual separation on print).
    pub gutter_mm: f64,
    /// Resolution for pixel-level calculations (DPI). Defaults to 720.
    pub dpi: u32,
}

impl Default for PanelSplitConfig {
    fn default() -> Self {
        Self {
            artwork_width_mm: 0.0,
            artwork_height_mm: 0.0,
            max_panel_width_mm: 1270.0, // 50 inches — standard wide-format
            overlap_mm: 3.0,
            gutter_mm: 5.0,
            dpi: 720,
        }
    }
}

/// Output descriptor for one printable panel strip.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PanelDescriptor {
    /// Panel index (0-based), left-to-right.
    pub panel_index: u32,
    /// Source X origin within the full artwork (mm).
    pub source_x_mm: f64,
    /// Source Y origin (always 0 for vertical strip split).
    pub source_y_mm: f64,
    /// Width of this panel in mm (may be narrower for the last panel).
    pub panel_width_mm: f64,
    /// Height of this panel (full artwork height).
    pub panel_height_mm: f64,
    /// Left overlap bleed in mm (0 for first panel).
    pub overlap_left_mm: f64,
    /// Right overlap bleed in mm (0 for last panel).
    pub overlap_right_mm: f64,
    /// Crop mark positions for physical trimming guidance.
    pub crop_marks: Vec<CropMark>,
    /// Estimated memory for rendering this panel at the target DPI.
    pub estimated_render_bytes: u64,
    /// Human-readable label for the UI panel queue.
    pub label: String,
}

/// A single crop mark line for physical panel assembly.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CropMark {
    /// X position of the mark in mm (from panel origin).
    pub x_mm: f64,
    /// Y position of the mark in mm (from panel origin).
    pub y_mm: f64,
    /// Mark orientation.
    pub orientation: CropMarkOrientation,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub enum CropMarkOrientation {
    Horizontal,
    Vertical,
}

/// Complete result of the panel splitting operation.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PanelSplitResult {
    /// All panels in left-to-right order.
    pub panels: Vec<PanelDescriptor>,
    /// Number of panels generated.
    pub panel_count: u32,
    /// Total artwork width (mm).
    pub total_width_mm: f64,
    /// Total artwork height (mm).
    pub total_height_mm: f64,
    /// Total media consumption in mm (sum of panel widths including overlaps).
    pub total_media_width_mm: f64,
    /// Media waste percentage (excess over artwork area).
    pub media_waste_percent: f64,
    /// Overlap consumption in mm.
    pub total_overlap_mm: f64,
    /// Whether the artwork fits in a single panel (no splitting needed).
    pub single_panel: bool,
}

/// Core panel splitting algorithm.
///
/// Splits the artwork into vertical strips, each fitting within
/// `max_panel_width_mm`. Adjacent panels share an overlap region
/// so that physical assembly produces seamless output.
pub fn split_into_panels(config: &PanelSplitConfig) -> PanelSplitResult {
    let w = config.artwork_width_mm;
    let h = config.artwork_height_mm;
    let max_w = config.max_panel_width_mm;
    let overlap = config.overlap_mm;

    // Guard: degenerate input
    if w <= 0.0 || h <= 0.0 || max_w <= 0.0 {
        return PanelSplitResult {
            panels: vec![],
            panel_count: 0,
            total_width_mm: w,
            total_height_mm: h,
            total_media_width_mm: 0.0,
            media_waste_percent: 0.0,
            total_overlap_mm: 0.0,
            single_panel: false,
        };
    }

    // Fast path: artwork fits in one panel
    if w <= max_w {
        let panel = PanelDescriptor {
            panel_index: 0,
            source_x_mm: 0.0,
            source_y_mm: 0.0,
            panel_width_mm: w,
            panel_height_mm: h,
            overlap_left_mm: 0.0,
            overlap_right_mm: 0.0,
            crop_marks: generate_corner_marks(w, h, config.gutter_mm),
            estimated_render_bytes: estimate_bytes(w, h, config.dpi),
            label: format!("Panel 1/1 — {}x{}mm", w.round(), h.round()),
        };
        let media_w = w + config.gutter_mm * 2.0;
        return PanelSplitResult {
            panels: vec![panel],
            panel_count: 1,
            total_width_mm: w,
            total_height_mm: h,
            total_media_width_mm: media_w,
            media_waste_percent: ((media_w - w) / w * 100.0).max(0.0),
            total_overlap_mm: 0.0,
            single_panel: true,
        };
    }

    // Calculate how many panels are needed
    // Each interior panel contributes (max_w - overlap) of unique artwork coverage
    // The first panel covers max_w; subsequent panels cover (max_w - overlap)
    let effective_first = max_w;
    let effective_subsequent = max_w - overlap;
    let remaining = w - effective_first;
    let additional_panels = (remaining / effective_subsequent).ceil() as u32;
    let panel_count = 1 + additional_panels;

    let mut panels = Vec::with_capacity(panel_count as usize);
    let mut cursor_x: f64 = 0.0;
    let mut total_overlap: f64 = 0.0;

    for i in 0..panel_count {
        let is_first = i == 0;
        let is_last = i == panel_count - 1;

        let overlap_left = if is_first { 0.0 } else { overlap };
        let overlap_right = if is_last { 0.0 } else { overlap };

        // Source region: where this panel reads from the full artwork
        let source_x = if is_first { 0.0 } else { cursor_x - overlap };
        let panel_w = if is_last { w - source_x } else { max_w };

        let crop_marks =
            generate_panel_crop_marks(panel_w, h, config.gutter_mm, overlap_left, overlap_right);

        panels.push(PanelDescriptor {
            panel_index: i,
            source_x_mm: source_x,
            source_y_mm: 0.0,
            panel_width_mm: panel_w,
            panel_height_mm: h,
            overlap_left_mm: overlap_left,
            overlap_right_mm: overlap_right,
            crop_marks,
            estimated_render_bytes: estimate_bytes(panel_w, h, config.dpi),
            label: format!(
                "Panel {}/{} — {}x{}mm (overlap: L{:.1}/R{:.1})",
                i + 1,
                panel_count,
                panel_w.round(),
                h.round(),
                overlap_left,
                overlap_right,
            ),
        });

        total_overlap += overlap_left;
        cursor_x += if is_first {
            max_w
        } else {
            effective_subsequent
        };
    }

    let total_media_w: f64 = panels.iter().map(|p| p.panel_width_mm).sum();
    let gutter_total = config.gutter_mm * 2.0 * panel_count as f64;

    PanelSplitResult {
        panel_count,
        total_width_mm: w,
        total_height_mm: h,
        total_media_width_mm: total_media_w + gutter_total,
        media_waste_percent: (((total_media_w + gutter_total) - w) / w * 100.0).max(0.0),
        total_overlap_mm: total_overlap,
        single_panel: false,
        panels,
    }
}

/// Generate corner crop marks for a single-panel layout.
fn generate_corner_marks(w: f64, h: f64, _gutter: f64) -> Vec<CropMark> {
    vec![
        CropMark {
            x_mm: 0.0,
            y_mm: 0.0,
            orientation: CropMarkOrientation::Horizontal,
        },
        CropMark {
            x_mm: 0.0,
            y_mm: 0.0,
            orientation: CropMarkOrientation::Vertical,
        },
        CropMark {
            x_mm: w,
            y_mm: 0.0,
            orientation: CropMarkOrientation::Horizontal,
        },
        CropMark {
            x_mm: w,
            y_mm: 0.0,
            orientation: CropMarkOrientation::Vertical,
        },
        CropMark {
            x_mm: 0.0,
            y_mm: h,
            orientation: CropMarkOrientation::Horizontal,
        },
        CropMark {
            x_mm: 0.0,
            y_mm: h,
            orientation: CropMarkOrientation::Vertical,
        },
        CropMark {
            x_mm: w,
            y_mm: h,
            orientation: CropMarkOrientation::Horizontal,
        },
        CropMark {
            x_mm: w,
            y_mm: h,
            orientation: CropMarkOrientation::Vertical,
        },
    ]
}

/// Generate crop marks for a multi-panel strip, including overlap zone markers.
fn generate_panel_crop_marks(
    w: f64,
    h: f64,
    _gutter: f64,
    overlap_left: f64,
    overlap_right: f64,
) -> Vec<CropMark> {
    let mut marks = vec![
        CropMark {
            x_mm: 0.0,
            y_mm: 0.0,
            orientation: CropMarkOrientation::Horizontal,
        },
        CropMark {
            x_mm: 0.0,
            y_mm: 0.0,
            orientation: CropMarkOrientation::Vertical,
        },
        CropMark {
            x_mm: w,
            y_mm: 0.0,
            orientation: CropMarkOrientation::Horizontal,
        },
        CropMark {
            x_mm: w,
            y_mm: 0.0,
            orientation: CropMarkOrientation::Vertical,
        },
        CropMark {
            x_mm: 0.0,
            y_mm: h,
            orientation: CropMarkOrientation::Horizontal,
        },
        CropMark {
            x_mm: 0.0,
            y_mm: h,
            orientation: CropMarkOrientation::Vertical,
        },
        CropMark {
            x_mm: w,
            y_mm: h,
            orientation: CropMarkOrientation::Horizontal,
        },
        CropMark {
            x_mm: w,
            y_mm: h,
            orientation: CropMarkOrientation::Vertical,
        },
    ];

    // Overlap zone indicators — dashed registration lines within the overlap region
    if overlap_left > 0.0 {
        marks.push(CropMark {
            x_mm: overlap_left,
            y_mm: 0.0,
            orientation: CropMarkOrientation::Vertical,
        });
        marks.push(CropMark {
            x_mm: overlap_left,
            y_mm: h,
            orientation: CropMarkOrientation::Vertical,
        });
    }
    if overlap_right > 0.0 {
        marks.push(CropMark {
            x_mm: w - overlap_right,
            y_mm: 0.0,
            orientation: CropMarkOrientation::Vertical,
        });
        marks.push(CropMark {
            x_mm: w - overlap_right,
            y_mm: h,
            orientation: CropMarkOrientation::Vertical,
        });
    }

    // Center horizontal marks for alignment guidance
    let mid_y = h / 2.0;
    marks.push(CropMark {
        x_mm: 0.0,
        y_mm: mid_y,
        orientation: CropMarkOrientation::Horizontal,
    });
    marks.push(CropMark {
        x_mm: w,
        y_mm: mid_y,
        orientation: CropMarkOrientation::Horizontal,
    });

    marks
}

/// Estimate render memory for a panel at the given DPI.
fn estimate_bytes(width_mm: f64, height_mm: f64, dpi: u32) -> u64 {
    let d = dpi as f64;
    let px_w = (width_mm / 25.4 * d).ceil() as u64;
    let px_h = (height_mm / 25.4 * d).ceil() as u64;
    // CMYK 8-bit per channel = 4 bytes per pixel
    px_w.saturating_mul(px_h).saturating_mul(4)
}

// ── Tests ──────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn single_panel_when_artwork_fits() {
        let config = PanelSplitConfig {
            artwork_width_mm: 1000.0,
            artwork_height_mm: 500.0,
            max_panel_width_mm: 1270.0,
            overlap_mm: 3.0,
            gutter_mm: 5.0,
            dpi: 720,
        };
        let result = split_into_panels(&config);
        assert_eq!(result.panel_count, 1);
        assert!(result.single_panel);
        assert_eq!(result.total_overlap_mm, 0.0);
    }

    #[test]
    fn two_panel_split() {
        let config = PanelSplitConfig {
            artwork_width_mm: 2000.0,
            artwork_height_mm: 1000.0,
            max_panel_width_mm: 1270.0,
            overlap_mm: 3.0,
            gutter_mm: 5.0,
            dpi: 720,
        };
        let result = split_into_panels(&config);
        assert_eq!(result.panel_count, 2);
        assert!(!result.single_panel);
        assert!(result.total_overlap_mm > 0.0);

        // First panel starts at 0
        assert_eq!(result.panels[0].source_x_mm, 0.0);
        assert_eq!(result.panels[0].overlap_left_mm, 0.0);
        assert!(result.panels[0].overlap_right_mm > 0.0);

        // Second panel has overlap on left
        assert!(result.panels[1].overlap_left_mm > 0.0);
        assert_eq!(result.panels[1].overlap_right_mm, 0.0);
    }

    #[test]
    fn three_panel_split() {
        let config = PanelSplitConfig {
            artwork_width_mm: 3500.0,
            artwork_height_mm: 1500.0,
            max_panel_width_mm: 1270.0,
            overlap_mm: 5.0,
            gutter_mm: 5.0,
            dpi: 1440,
        };
        let result = split_into_panels(&config);
        assert_eq!(result.panel_count, 3);

        // Verify no overlap on first/last
        assert_eq!(result.panels[0].overlap_left_mm, 0.0);
        assert_eq!(result.panels[2].overlap_right_mm, 0.0);

        // Verify overlap on interior panels
        assert!(result.panels[1].overlap_left_mm > 0.0);
        assert!(result.panels[1].overlap_right_mm > 0.0);
    }

    #[test]
    fn artwork_coverage_is_complete() {
        let config = PanelSplitConfig {
            artwork_width_mm: 5000.0,
            artwork_height_mm: 2000.0,
            max_panel_width_mm: 1270.0,
            overlap_mm: 3.0,
            gutter_mm: 5.0,
            dpi: 720,
        };
        let result = split_into_panels(&config);

        // The union of all panel source regions should cover the full artwork width
        let mut coverage = vec![false; 5000]; // 1mm resolution
        for panel in &result.panels {
            let start = (panel.source_x_mm).round() as usize;
            let end = ((panel.source_x_mm + panel.panel_width_mm).round() as usize).min(5000);
            for px in start..end {
                coverage[px] = true;
            }
        }
        let covered = coverage.iter().filter(|&&v| v).count();
        assert_eq!(
            covered, 5000,
            "Artwork width must be fully covered by panels"
        );
    }

    #[test]
    fn crop_marks_generated() {
        let config = PanelSplitConfig {
            artwork_width_mm: 2500.0,
            artwork_height_mm: 1200.0,
            max_panel_width_mm: 1270.0,
            overlap_mm: 3.0,
            gutter_mm: 5.0,
            dpi: 720,
        };
        let result = split_into_panels(&config);
        for panel in &result.panels {
            assert!(!panel.crop_marks.is_empty());
        }
    }

    #[test]
    fn render_memory_estimation() {
        let config = PanelSplitConfig {
            artwork_width_mm: 1270.0,
            artwork_height_mm: 1000.0,
            max_panel_width_mm: 1270.0,
            overlap_mm: 3.0,
            gutter_mm: 5.0,
            dpi: 720,
        };
        let result = split_into_panels(&config);
        let bytes = result.panels[0].estimated_render_bytes;
        // 1270mm @ 720dpi ≈ 36283px, 1000mm ≈ 28346px, 4 bytes/pixel
        assert!(bytes > 1_000_000_000); // > 1 GB for a full-width panel
    }

    #[test]
    fn degenerate_input_returns_empty() {
        let config = PanelSplitConfig {
            artwork_width_mm: 0.0,
            artwork_height_mm: 500.0,
            max_panel_width_mm: 1270.0,
            overlap_mm: 3.0,
            gutter_mm: 5.0,
            dpi: 720,
        };
        let result = split_into_panels(&config);
        assert_eq!(result.panel_count, 0);
    }

    #[test]
    fn media_waste_is_positive() {
        let config = PanelSplitConfig {
            artwork_width_mm: 3000.0,
            artwork_height_mm: 1500.0,
            max_panel_width_mm: 1270.0,
            overlap_mm: 3.0,
            gutter_mm: 5.0,
            dpi: 720,
        };
        let result = split_into_panels(&config);
        assert!(result.media_waste_percent >= 0.0);
        assert!(result.total_media_width_mm >= config.artwork_width_mm);
    }

    #[test]
    fn panel_labels_are_unique() {
        let config = PanelSplitConfig {
            artwork_width_mm: 4000.0,
            artwork_height_mm: 1000.0,
            max_panel_width_mm: 1270.0,
            overlap_mm: 3.0,
            gutter_mm: 5.0,
            dpi: 720,
        };
        let result = split_into_panels(&config);
        let labels: Vec<&str> = result.panels.iter().map(|p| p.label.as_str()).collect();
        let unique: std::collections::HashSet<&str> = labels.iter().copied().collect();
        assert_eq!(labels.len(), unique.len(), "Panel labels must be unique");
    }
}
