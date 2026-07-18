// ─────────────────────────────────────────────────────────────────────────────
// wallpaper_tiler.rs — Horizontal-drop wallpaper installation matrix engine.
// Splits massive graphics into horizontal drops with pattern-repeat alignment,
// paste-match overlap, and a wall coverage matrix for installer reference.
// ─────────────────────────────────────────────────────────────────────────────

use serde::{Deserialize, Serialize};

/// Configuration for wallpaper drop generation.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WallpaperConfig {
    /// Total artwork width in mm (horizontal).
    pub artwork_width_mm: f64,
    /// Total artwork height in mm (vertical).
    pub artwork_height_mm: f64,
    /// Max printable drop height in mm (printer's max repeat / drum circumference).
    pub max_drop_height_mm: f64,
    /// Pattern repeat height in mm (for repeating wallpaper patterns). 0 = non-repeating.
    pub pattern_repeat_mm: f64,
    /// Paste-match overlap between adjacent drops in mm (for adhesive alignment).
    pub overlap_mm: f64,
    /// Horizontal gutter between drops on the wall in mm.
    pub gutter_mm: f64,
    /// Wall width to cover in mm (for the installation matrix).
    pub wall_width_mm: f64,
    /// Wall height to cover in mm (for the installation matrix).
    pub wall_height_mm: f64,
    /// Target DPI for memory estimation.
    pub dpi: u32,
}

impl Default for WallpaperConfig {
    fn default() -> Self {
        Self {
            artwork_width_mm: 1200.0,
            artwork_height_mm: 2800.0,
            max_drop_height_mm: 640.0, // ~25 inches — standard wallpaper drum
            pattern_repeat_mm: 640.0,
            overlap_mm: 6.0,
            gutter_mm: 3.0,
            wall_width_mm: 3600.0,
            wall_height_mm: 2800.0,
            dpi: 720,
        }
    }
}

/// A single horizontal drop to be printed and installed.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WallpaperDrop {
    /// Drop index (0-based), left-to-right.
    pub drop_index: u32,
    /// Source X origin within the full artwork (mm).
    pub source_x_mm: f64,
    /// Source Y origin within the full artwork (mm).
    pub source_y_mm: f64,
    /// Width of this drop in mm.
    pub drop_width_mm: f64,
    /// Height of this drop in mm (may be shorter for the last drop).
    pub drop_height_mm: f64,
    /// Top overlap bleed in mm (0 for first drop).
    pub overlap_top_mm: f64,
    /// Bottom overlap bleed in mm (0 for last drop).
    pub overlap_bottom_mm: f64,
    /// Estimated render memory in bytes.
    pub estimated_render_bytes: u64,
    /// Human-readable label.
    pub label: String,
}

/// A cell in the wall installation matrix.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InstallationCell {
    /// Column index on the wall (0-based, left-to-right).
    pub col: u32,
    /// Row index on the wall (0-based, top-to-bottom).
    pub row: u32,
    /// Which drop index maps to this cell.
    pub drop_index: u32,
    /// X position on the wall in mm.
    pub wall_x_mm: f64,
    /// Y position on the wall in mm.
    pub wall_y_mm: f64,
    /// Width of this cell in mm.
    pub cell_width_mm: f64,
    /// Height of this cell in mm.
    pub cell_height_mm: f64,
    /// Installation direction: true = normal, false = mirrored/reversed
    /// (used for alternating drops in pattern matching).
    pub normal_direction: bool,
}

/// Complete wallpaper tiling result.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WallpaperResult {
    /// All drops in left-to-right order.
    pub drops: Vec<WallpaperDrop>,
    /// Wall installation matrix (col × row grid).
    pub installation_matrix: Vec<InstallationCell>,
    /// Number of drops generated.
    pub drop_count: u32,
    /// Number of columns on the wall.
    pub wall_columns: u32,
    /// Number of rows on the wall.
    pub wall_rows: u32,
    /// Total media consumption width (mm).
    pub total_media_width_mm: f64,
    /// Media waste percentage.
    pub media_waste_percent: f64,
    /// Whether the artwork fits in a single drop (no splitting).
    pub single_drop: bool,
    /// Wall coverage completeness (0.0–1.0).
    pub coverage_ratio: f64,
}

/// Core wallpaper tiling algorithm.
///
/// Splits the artwork into horizontal drops, then maps them onto
/// the wall installation matrix with alternating direction for
/// seamless pattern matching.
pub fn compute_wallpaper_drops(config: &WallpaperConfig) -> WallpaperResult {
    let aw = config.artwork_width_mm;
    let ah = config.artwork_height_mm;
    let max_h = config.max_drop_height_mm;
    let overlap = config.overlap_mm;

    if aw <= 0.0 || ah <= 0.0 || max_h <= 0.0 {
        return empty_result(config);
    }

    // Fast path: artwork fits in one drop
    if ah <= max_h {
        let drop = WallpaperDrop {
            drop_index: 0,
            source_x_mm: 0.0,
            source_y_mm: 0.0,
            drop_width_mm: aw,
            drop_height_mm: ah,
            overlap_top_mm: 0.0,
            overlap_bottom_mm: 0.0,
            estimated_render_bytes: estimate_bytes(aw, ah, config.dpi),
            label: format!("Drop 1/1 — {}x{}mm (single)", aw.round(), ah.round()),
        };
        let matrix = build_single_drop_matrix(config);
        let wall_area = config.wall_width_mm * config.wall_height_mm;
        let art_area = aw * ah;
        return WallpaperResult {
            drops: vec![drop],
            installation_matrix: matrix,
            drop_count: 1,
            wall_columns: 1,
            wall_rows: 1,
            total_media_width_mm: aw,
            media_waste_percent: 0.0,
            single_drop: true,
            coverage_ratio: if wall_area > 0.0 {
                (art_area / wall_area).min(1.0)
            } else {
                1.0
            },
        };
    }

    // Calculate number of horizontal drops needed
    let effective_first = max_h;
    let effective_subsequent = max_h - overlap;
    let remaining = ah - effective_first;
    let additional_drops = (remaining / effective_subsequent).ceil() as u32;
    let drop_count = 1 + additional_drops;

    let mut drops = Vec::with_capacity(drop_count as usize);
    let mut cursor_y: f64 = 0.0;
    let mut _total_overlap: f64 = 0.0;

    for i in 0..drop_count {
        let is_first = i == 0;
        let is_last = i == drop_count - 1;

        let overlap_top = if is_first { 0.0 } else { overlap };
        let overlap_bottom = if is_last { 0.0 } else { overlap };

        let source_y = if is_first { 0.0 } else { cursor_y - overlap };
        let drop_h = if is_last { ah - source_y } else { max_h };

        drops.push(WallpaperDrop {
            drop_index: i,
            source_x_mm: 0.0,
            source_y_mm: source_y,
            drop_width_mm: aw,
            drop_height_mm: drop_h,
            overlap_top_mm: overlap_top,
            overlap_bottom_mm: overlap_bottom,
            estimated_render_bytes: estimate_bytes(aw, drop_h, config.dpi),
            label: format!(
                "Drop {}/{} — {}x{}mm (overlap: T{:.1}/B{:.1})",
                i + 1,
                drop_count,
                aw.round(),
                drop_h.round(),
                overlap_top,
                overlap_bottom,
            ),
        });

        _total_overlap += overlap_top;
        cursor_y += if is_first {
            max_h
        } else {
            effective_subsequent
        };
    }

    // Build wall installation matrix
    let wall_cols = ((config.wall_width_mm / aw).ceil() as u32).max(1);
    let wall_rows = drop_count;
    let installation_matrix = build_installation_matrix(config, wall_cols, wall_rows, drop_count);

    let total_media_h: f64 = drops.iter().map(|d| d.drop_height_mm).sum();
    let wall_area = config.wall_width_mm * config.wall_height_mm;
    let coverage = if wall_area > 0.0 {
        (total_media_h * aw / wall_area).min(1.0)
    } else {
        1.0
    };

    WallpaperResult {
        drop_count,
        total_media_width_mm: total_media_h,
        media_waste_percent: (((total_media_h - ah).abs() / ah) * 100.0).max(0.0),
        single_drop: false,
        coverage_ratio: coverage,
        wall_columns: wall_cols,
        wall_rows,
        drops,
        installation_matrix,
    }
}

/// Build installation matrix for a single-drop artwork.
fn build_single_drop_matrix(config: &WallpaperConfig) -> Vec<InstallationCell> {
    let aw = config.artwork_width_mm;
    let ah = config.artwork_height_mm;
    let wall_cols = ((config.wall_width_mm / aw).ceil() as u32).max(1);
    let mut cells = Vec::new();

    for col in 0..wall_cols {
        cells.push(InstallationCell {
            col,
            row: 0,
            drop_index: 0,
            wall_x_mm: col as f64 * (aw + config.gutter_mm),
            wall_y_mm: 0.0,
            cell_width_mm: aw,
            cell_height_mm: ah,
            normal_direction: col % 2 == 0,
        });
    }
    cells
}

/// Build the full wall installation matrix.
fn build_installation_matrix(
    config: &WallpaperConfig,
    wall_cols: u32,
    wall_rows: u32,
    drop_count: u32,
) -> Vec<InstallationCell> {
    let aw = config.artwork_width_mm;
    let mut cells = Vec::new();

    for col in 0..wall_cols {
        for row in 0..wall_rows {
            let drop_idx = (row % drop_count).min(drop_count - 1);
            cells.push(InstallationCell {
                col,
                row,
                drop_index: drop_idx,
                wall_x_mm: col as f64 * (aw + config.gutter_mm),
                wall_y_mm: row as f64 * config.max_drop_height_mm,
                cell_width_mm: aw,
                cell_height_mm: config.max_drop_height_mm,
                normal_direction: col % 2 == 0,
            });
        }
    }
    cells
}

/// Estimate render memory for a drop at the given DPI.
fn estimate_bytes(width_mm: f64, height_mm: f64, dpi: u32) -> u64 {
    let d = dpi as f64;
    let px_w = (width_mm / 25.4 * d).ceil() as u64;
    let px_h = (height_mm / 25.4 * d).ceil() as u64;
    // CMYK 8-bit per channel = 4 bytes per pixel
    px_w.saturating_mul(px_h).saturating_mul(4)
}

fn empty_result(_config: &WallpaperConfig) -> WallpaperResult {
    WallpaperResult {
        drops: vec![],
        installation_matrix: vec![],
        drop_count: 0,
        wall_columns: 0,
        wall_rows: 0,
        total_media_width_mm: 0.0,
        media_waste_percent: 0.0,
        single_drop: false,
        coverage_ratio: 0.0,
    }
}

// ── Tests ──────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn single_drop_when_artwork_fits() {
        let config = WallpaperConfig {
            artwork_height_mm: 500.0,
            max_drop_height_mm: 640.0,
            ..Default::default()
        };
        let result = compute_wallpaper_drops(&config);
        assert_eq!(result.drop_count, 1);
        assert!(result.single_drop);
    }

    #[test]
    fn two_drop_split() {
        let config = WallpaperConfig {
            artwork_height_mm: 1200.0,
            max_drop_height_mm: 640.0,
            overlap_mm: 6.0,
            ..Default::default()
        };
        let result = compute_wallpaper_drops(&config);
        assert_eq!(result.drop_count, 2);
        assert!(!result.single_drop);
        assert!(result.media_waste_percent >= 0.0);
    }

    #[test]
    fn three_drop_split() {
        let config = WallpaperConfig {
            artwork_height_mm: 2800.0,
            max_drop_height_mm: 640.0,
            overlap_mm: 6.0,
            ..Default::default()
        };
        let result = compute_wallpaper_drops(&config);
        assert!(result.drop_count >= 3);
    }

    #[test]
    fn drops_cover_full_artwork_height() {
        let config = WallpaperConfig {
            artwork_height_mm: 2400.0,
            max_drop_height_mm: 640.0,
            overlap_mm: 6.0,
            ..Default::default()
        };
        let result = compute_wallpaper_drops(&config);

        // Verify Y-axis coverage
        let mut coverage = vec![false; 2400];
        for drop in &result.drops {
            let start = drop.source_y_mm.round() as usize;
            let end = ((drop.source_y_mm + drop.drop_height_mm).round() as usize).min(2400);
            for y in start..end {
                coverage[y] = true;
            }
        }
        let covered = coverage.iter().filter(|&&v| v).count();
        assert_eq!(
            covered, 2400,
            "Full artwork height must be covered by drops"
        );
    }

    #[test]
    fn installation_matrix_has_correct_dimensions() {
        let config = WallpaperConfig {
            artwork_width_mm: 600.0,
            artwork_height_mm: 1200.0,
            max_drop_height_mm: 640.0,
            overlap_mm: 6.0,
            wall_width_mm: 2400.0,
            wall_height_mm: 1200.0,
            ..Default::default()
        };
        let result = compute_wallpaper_drops(&config);
        assert!(result.wall_columns >= 1);
        assert!(result.wall_rows >= 1);
        assert!(!result.installation_matrix.is_empty());
    }

    #[test]
    fn alternating_direction_in_matrix() {
        let config = WallpaperConfig {
            artwork_width_mm: 600.0,
            artwork_height_mm: 1200.0,
            max_drop_height_mm: 640.0,
            overlap_mm: 6.0,
            wall_width_mm: 1800.0,
            wall_height_mm: 1200.0,
            ..Default::default()
        };
        let result = compute_wallpaper_drops(&config);
        // Even columns should be normal, odd should be reversed
        for cell in &result.installation_matrix {
            let expected = cell.col % 2 == 0;
            assert_eq!(
                cell.normal_direction, expected,
                "Column {} should have normal_direction={}",
                cell.col, expected
            );
        }
    }

    #[test]
    fn degenerate_input_returns_empty() {
        let config = WallpaperConfig {
            artwork_width_mm: 0.0,
            artwork_height_mm: 500.0,
            max_drop_height_mm: 640.0,
            ..Default::default()
        };
        let result = compute_wallpaper_drops(&config);
        assert_eq!(result.drop_count, 0);
    }

    #[test]
    fn render_memory_estimation() {
        let config = WallpaperConfig {
            artwork_width_mm: 1200.0,
            artwork_height_mm: 640.0,
            max_drop_height_mm: 640.0,
            dpi: 720,
            ..Default::default()
        };
        let result = compute_wallpaper_drops(&config);
        assert!(result.drops[0].estimated_render_bytes > 0);
    }

    #[test]
    fn drop_labels_are_unique() {
        let config = WallpaperConfig {
            artwork_height_mm: 2800.0,
            max_drop_height_mm: 640.0,
            overlap_mm: 6.0,
            ..Default::default()
        };
        let result = compute_wallpaper_drops(&config);
        let labels: Vec<&str> = result.drops.iter().map(|d| d.label.as_str()).collect();
        let unique: std::collections::HashSet<&str> = labels.iter().copied().collect();
        assert_eq!(labels.len(), unique.len());
    }

    #[test]
    fn coverage_ratio_bounded() {
        let config = WallpaperConfig::default();
        let result = compute_wallpaper_drops(&config);
        assert!(result.coverage_ratio >= 0.0);
        assert!(result.coverage_ratio <= 1.0);
    }
}
