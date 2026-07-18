use crate::types::Lab;

/// Configuration for white ink underlayer generation on dark substrates.
#[derive(Debug, Clone)]
pub struct WhiteUnderlayerConfig {
    /// Lightness threshold (L*). Pixels darker than this get white ink.
    pub darkness_threshold_l: f64,
    /// Minimum white ink density (0.0–1.0) for semi-transparent white laydown.
    pub min_white_density: f64,
    /// Maximum white ink density for full opaque white.
    pub max_white_density: f64,
    /// Spread radius in pixels — white bleeds slightly under the CMYK image.
    pub spread_px: u32,
    /// Edge feather radius in pixels for smooth transitions.
    pub feather_px: u32,
    /// Substrate opacity factor (0.0–1.0). Darker substrates need heavier white.
    pub substrate_darkness: f64,
}

impl Default for WhiteUnderlayerConfig {
    fn default() -> Self {
        Self {
            darkness_threshold_l: 50.0,
            min_white_density: 0.3,
            max_white_density: 1.0,
            spread_px: 2,
            feather_px: 3,
            substrate_darkness: 0.8,
        }
    }
}

/// A single pixel's white ink density output.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct WhitePixel {
    /// White ink density (0.0 = no white, 1.0 = full opaque white).
    pub density: f64,
    /// Whether this pixel requires white ink at all.
    pub needs_white: bool,
    /// L* value of the source pixel (for diagnostics).
    pub source_l: f64,
}

/// Generate a white ink underlayer map from CMYK source pixels.
///
/// For each pixel, evaluates whether the substrate darkness requires a white
/// ink backing layer. Darker source pixels get heavier white laydown to ensure
/// color vibrancy on dark media (black canvas, colored vinyl, etc.).
pub fn generate_white_underlayer(
    lab_pixels: &[Lab],
    width: usize,
    height: usize,
    config: &WhiteUnderlayerConfig,
) -> Vec<WhitePixel> {
    let total = width * height;
    let mut result = Vec::with_capacity(total);

    for pixel in lab_pixels {
        let l = pixel.l;

        // Compute white ink density based on how dark the source pixel is
        // Darker pixels need more white backing
        let darkness_factor = if l < config.darkness_threshold_l {
            // Inverse relationship: L*=0 → max density, L*=threshold → min density
            1.0 - (l / config.darkness_threshold_l)
        } else {
            0.0
        };

        // Scale to configured density range
        let density = if darkness_factor > 0.0 {
            config.min_white_density
                + (config.max_white_density - config.min_white_density) * darkness_factor
        } else {
            0.0
        };

        // Boost density for very dark substrates
        let density = density * (1.0 + config.substrate_darkness * 0.2);
        let density = density.min(config.max_white_density);

        let needs_white = density > 0.01;

        result.push(WhitePixel {
            density,
            needs_white,
            source_l: l,
        });
    }

    // Apply spread (dilate white ink region by spread_px)
    if config.spread_px > 0 {
        apply_spread(&mut result, width, height, config.spread_px);
    }

    // Apply feather (gaussian-like smoothing of density edges)
    if config.feather_px > 0 {
        apply_feather(&mut result, width, height, config.feather_px);
    }

    result
}

/// Dilate the white ink mask by spreading pixels outward.
fn apply_spread(map: &mut [WhitePixel], width: usize, height: usize, radius: u32) {
    let r = radius as i32;
    // Collect positions that need spreading
    let mut to_spread: Vec<(usize, usize, f64)> = Vec::new();

    for y in 0..height {
        for x in 0..width {
            let idx = y * width + x;
            if map[idx].needs_white {
                // Spread to neighbors within radius
                for dy in -r..=r {
                    for dx in -r..=r {
                        let nx = x as i32 + dx;
                        let ny = y as i32 + dy;
                        if nx >= 0 && nx < width as i32 && ny >= 0 && ny < height as i32 {
                            let dist = ((dx * dx + dy * dy) as f64).sqrt();
                            if dist <= r as f64 && dist > 0.0 {
                                let factor = 1.0 - dist / (r as f64);
                                let spread_density = map[idx].density * factor * 0.5;
                                to_spread.push((nx as usize, ny as usize, spread_density));
                            }
                        }
                    }
                }
            }
        }
    }

    // Apply spread — only increase density, never decrease
    for (x, y, density) in to_spread {
        let idx = y * width + x;
        if !map[idx].needs_white && density > 0.05 {
            map[idx].needs_white = true;
        }
        map[idx].density = map[idx].density.max(density).min(1.0);
    }
}

/// Smooth white ink density edges for gradual transitions.
fn apply_feather(map: &mut [WhitePixel], width: usize, height: usize, radius: u32) {
    let r = radius as i32;
    let mut smoothed = map.to_vec();

    for y in 0..height {
        for x in 0..width {
            let mut sum_density = 0.0;
            let mut weight_sum = 0.0;
            let mut count = 0;

            for dy in -r..=r {
                for dx in -r..=r {
                    let nx = x as i32 + dx;
                    let ny = y as i32 + dy;
                    if nx >= 0 && nx < width as i32 && ny >= 0 && ny < height as i32 {
                        let idx = ny as usize * width + nx as usize;
                        let dist = ((dx * dx + dy * dy) as f64).sqrt();
                        // Gaussian-like weight
                        let sigma = r as f64 / 2.0;
                        let weight = (-dist * dist / (2.0 * sigma * sigma)).exp();

                        sum_density += map[idx].density * weight;
                        weight_sum += weight;
                        if map[idx].needs_white {
                            count += 1;
                        }
                    }
                }
            }

            if weight_sum > 0.0 {
                let idx = y * width + x;
                smoothed[idx].density = sum_density / weight_sum;
                smoothed[idx].needs_white = count > 0 && smoothed[idx].density > 0.01;
            }
        }
    }

    map.copy_from_slice(&smoothed);
}

/// Count total white ink pixels and compute average density.
pub fn white_layer_stats(white_map: &[WhitePixel]) -> (usize, f64) {
    let white_pixels: Vec<&WhitePixel> = white_map.iter().filter(|p| p.needs_white).collect();
    let count = white_pixels.len();
    let avg_density = if count > 0 {
        white_pixels.iter().map(|p| p.density).sum::<f64>() / count as f64
    } else {
        0.0
    };
    (count, avg_density)
}

/// Check if a given pixel position needs white ink underlayer.
pub fn pixel_needs_white(white_map: &[WhitePixel], width: usize, x: usize, y: usize) -> bool {
    if x >= width || y * width + x >= white_map.len() {
        return false;
    }
    white_map[y * width + x].needs_white
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::types::Lab;

    fn lab(l: f64, a: f64, b: f64) -> Lab {
        Lab { l, a, b }
    }

    #[test]
    fn dark_pixel_needs_white() {
        let pixels = vec![lab(10.0, 0.0, 0.0)]; // Very dark pixel
        let config = WhiteUnderlayerConfig::default();
        let result = generate_white_underlayer(&pixels, 1, 1, &config);
        assert!(result[0].needs_white, "dark pixel should need white ink");
        assert!(
            result[0].density > 0.5,
            "dark pixel should have high density"
        );
    }

    #[test]
    fn light_pixel_no_white() {
        let pixels = vec![lab(90.0, 0.0, 0.0)]; // Very light pixel
        let mut config = WhiteUnderlayerConfig::default();
        config.spread_px = 0; // Disable spread for clean test
        config.feather_px = 0;
        let result = generate_white_underlayer(&pixels, 1, 1, &config);
        assert!(
            !result[0].needs_white,
            "light pixel should not need white ink"
        );
    }

    #[test]
    fn midtone_pixel_partial_white() {
        let pixels = vec![lab(25.0, 0.0, 0.0)]; // Mid-dark pixel
        let mut config = WhiteUnderlayerConfig::default();
        config.spread_px = 0;
        config.feather_px = 0;
        let result = generate_white_underlayer(&pixels, 1, 1, &config);
        assert!(
            result[0].needs_white,
            "midtone pixel should need some white"
        );
        assert!(
            result[0].density > config.min_white_density
                && result[0].density < config.max_white_density,
            "midtone density should be between min and max"
        );
    }

    #[test]
    fn density_scales_with_darkness() {
        let dark = lab(5.0, 0.0, 0.0);
        let mid = lab(30.0, 0.0, 0.0);
        let mut config = WhiteUnderlayerConfig::default();
        config.spread_px = 0;
        config.feather_px = 0;

        let dark_result = generate_white_underlayer(&[dark], 1, 1, &config);
        let mid_result = generate_white_underlayer(&[mid], 1, 1, &config);

        assert!(
            dark_result[0].density > mid_result[0].density,
            "darker pixel should have higher white density"
        );
    }

    #[test]
    fn spread_increases_coverage() {
        // Single dark pixel surrounded by light pixels
        let mut pixels = vec![lab(90.0, 0.0, 0.0); 9]; // 3x3 grid, all light
        pixels[4] = lab(5.0, 0.0, 0.0); // Center is dark

        let mut config = WhiteUnderlayerConfig::default();
        config.feather_px = 0;
        let result = generate_white_underlayer(&pixels, 3, 3, &config);

        // Center should need white
        assert!(result[4].needs_white);
        // Spread should cause neighbors to also have some white density
        let neighbor_has_white = result
            .iter()
            .enumerate()
            .any(|(i, p)| i != 4 && p.needs_white);
        assert!(
            neighbor_has_white,
            "spread should propagate white to neighbors"
        );
    }

    #[test]
    fn feather_smooths_density() {
        // 3x3 with dark center
        let mut pixels = vec![lab(90.0, 0.0, 0.0); 9];
        pixels[4] = lab(5.0, 0.0, 0.0);

        let mut config_no_feather = WhiteUnderlayerConfig::default();
        config_no_feather.spread_px = 0;
        config_no_feather.feather_px = 0;
        let result_no_feather = generate_white_underlayer(&pixels, 3, 3, &config_no_feather);

        let mut config_feather = WhiteUnderlayerConfig::default();
        config_feather.spread_px = 0;
        config_feather.feather_px = 2;
        let result_feather = generate_white_underlayer(&pixels, 3, 3, &config_feather);

        // Feathered center should have slightly lower density than unfeathered
        // (it gets averaged with neighbors)
        assert!(
            result_feather[4].density <= result_no_feather[4].density,
            "feather should reduce peak density at center"
        );
    }

    #[test]
    fn stats_count_and_average() {
        let map = vec![
            WhitePixel {
                density: 0.8,
                needs_white: true,
                source_l: 10.0,
            },
            WhitePixel {
                density: 0.0,
                needs_white: false,
                source_l: 90.0,
            },
            WhitePixel {
                density: 0.6,
                needs_white: true,
                source_l: 20.0,
            },
        ];
        let (count, avg) = white_layer_stats(&map);
        assert_eq!(count, 2);
        assert!((avg - 0.7).abs() < 1e-10);
    }

    #[test]
    fn pixel_needs_white_boundary_check() {
        let map = vec![
            WhitePixel {
                density: 0.5,
                needs_white: true,
                source_l: 10.0,
            },
            WhitePixel {
                density: 0.0,
                needs_white: false,
                source_l: 90.0,
            },
        ];
        assert!(pixel_needs_white(&map, 2, 0, 0));
        assert!(!pixel_needs_white(&map, 2, 1, 0));
        assert!(!pixel_needs_white(&map, 2, 5, 0)); // Out of bounds
    }

    #[test]
    fn empty_input() {
        let pixels: Vec<Lab> = vec![];
        let config = WhiteUnderlayerConfig::default();
        let result = generate_white_underlayer(&pixels, 0, 0, &config);
        assert!(result.is_empty());
    }

    #[test]
    fn custom_threshold() {
        let pixels = vec![lab(40.0, 0.0, 0.0)];
        let mut config = WhiteUnderlayerConfig::default();
        config.darkness_threshold_l = 30.0; // Lower threshold
        config.spread_px = 0;
        config.feather_px = 0;
        let result = generate_white_underlayer(&pixels, 1, 1, &config);
        // L*=40 > threshold=30, so no white needed
        assert!(
            !result[0].needs_white,
            "pixel above custom threshold should not need white"
        );
    }

    #[test]
    fn density_capped_at_max() {
        // Very dark pixel with generous config
        let pixels = vec![lab(0.0, 0.0, 0.0)];
        let mut config = WhiteUnderlayerConfig::default();
        config.max_white_density = 0.8;
        config.spread_px = 0;
        config.feather_px = 0;
        let result = generate_white_underlayer(&pixels, 1, 1, &config);
        assert!(
            result[0].density <= config.max_white_density + 0.001,
            "density should not exceed max"
        );
    }
}
