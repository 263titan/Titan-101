use crate::types::{Blob, DetectedMark, ImageBuffer, MarkType, Point};
use std::f64::consts::PI;

#[must_use]
pub fn otsu_threshold(image: &ImageBuffer) -> u8 {
    let mut hist = [0u64; 256];
    for &p in &image.pixels {
        hist[p as usize] += 1;
    }
    let total = image.pixels.len() as f64;
    let mut sum = 0.0f64;
    for (i, &count) in hist.iter().enumerate() {
        sum += i as f64 * count as f64;
    }
    let mut sum_b = 0.0f64;
    let mut w_b = 0.0f64;
    let mut max_variance = 0.0f64;
    let mut best_t = 0u8;
    for (t, &count) in hist.iter().enumerate() {
        w_b += count as f64;
        if w_b == 0.0 {
            continue;
        }
        let w_f = total - w_b;
        if w_f == 0.0 {
            break;
        }
        sum_b += t as f64 * count as f64;
        let mean_b = sum_b / w_b;
        let mean_f = (sum - sum_b) / w_f;
        let variance = w_b * w_f * (mean_b - mean_f) * (mean_b - mean_f);
        if variance > max_variance {
            max_variance = variance;
            best_t = t as u8;
        }
    }
    best_t
}

#[must_use]
pub fn binarize(image: &ImageBuffer, threshold: u8) -> Vec<u8> {
    image
        .pixels
        .iter()
        .map(|&p| if p <= threshold { 1u8 } else { 0u8 })
        .collect()
}

pub fn find_blobs(binary: &[u8], width: u32, height: u32) -> Vec<Blob> {
    let mut visited = vec![false; binary.len()];
    let mut blobs = Vec::new();
    for y in 0..height {
        for x in 0..width {
            let idx = (y * width + x) as usize;
            if binary[idx] == 1 && !visited[idx] {
                let mut stack = vec![(x, y)];
                let mut pixels = Vec::new();
                visited[idx] = true;
                let mut sum_x = 0u64;
                let mut sum_y = 0u64;
                let mut min_x = x;
                let mut max_x = x;
                let mut min_y = y;
                let mut max_y = y;
                while let Some((cx, cy)) = stack.pop() {
                    pixels.push((cx, cy));
                    sum_x += cx as u64;
                    sum_y += cy as u64;
                    if cx < min_x {
                        min_x = cx;
                    }
                    if cx > max_x {
                        max_x = cx;
                    }
                    if cy < min_y {
                        min_y = cy;
                    }
                    if cy > max_y {
                        max_y = cy;
                    }
                    for &(dx, dy) in &[
                        (0i32, -1i32),
                        (1, -1),
                        (1, 0),
                        (1, 1),
                        (0, 1),
                        (-1, 1),
                        (-1, 0),
                        (-1, -1),
                    ] {
                        let nx = cx as i32 + dx;
                        let ny = cy as i32 + dy;
                        if nx >= 0 && ny >= 0 && (nx as u32) < width && (ny as u32) < height {
                            let nidx = (ny as u32 * width + nx as u32) as usize;
                            if binary[nidx] == 1 && !visited[nidx] {
                                visited[nidx] = true;
                                stack.push((nx as u32, ny as u32));
                            }
                        }
                    }
                }
                let area = pixels.len() as u32;
                let centroid = Point::new(sum_x as f64 / area as f64, sum_y as f64 / area as f64);
                blobs.push(Blob {
                    pixels,
                    area,
                    min_x,
                    max_x,
                    min_y,
                    max_y,
                    centroid,
                });
            }
        }
    }
    blobs
}

#[must_use]
pub fn blob_circularity(blob: &Blob, image: &ImageBuffer) -> f64 {
    let mut edge_count = 0u64;
    for &(px, py) in &blob.pixels {
        let mut has_bg_neighbor = false;
        for &(dx, dy) in &[(0i32, -1i32), (1, 0), (0, 1), (-1, 0)] {
            let nx = px as i32 + dx;
            let ny = py as i32 + dy;
            if nx < 0 || ny < 0 || (nx as u32) >= image.width || (ny as u32) >= image.height {
                has_bg_neighbor = true;
                break;
            }
            if image.get(nx as u32, ny as u32) >= 128 {
                has_bg_neighbor = true;
                break;
            }
        }
        if has_bg_neighbor {
            edge_count += 1;
        }
    }
    if edge_count == 0 {
        return 0.0;
    }
    let area = blob.area as f64;
    4.0 * PI * area / (edge_count as f64 * edge_count as f64)
}

pub fn detect_marks(image: &ImageBuffer, mark_type: MarkType, threshold: f64) -> Vec<DetectedMark> {
    let t = otsu_threshold(image);
    let binary = binarize(image, t);
    let blobs = find_blobs(&binary, image.width, image.height);
    let mut results = Vec::new();
    for blob in blobs {
        let bounding_w = (blob.max_x - blob.min_x + 1) as f64;
        let bounding_h = (blob.max_y - blob.min_y + 1) as f64;
        let radius = bounding_w.max(bounding_h) / 2.0;
        let confidence = match mark_type {
            MarkType::Cross => match_cross_pattern(image, blob.centroid, radius),
            MarkType::Circle => match_circle_pattern(image, blob.centroid, radius),
            MarkType::Triangle => match_triangle_pattern(image, blob.centroid, radius),
            MarkType::Diamond => match_diamond_pattern(image, blob.centroid, radius),
        };
        if confidence > threshold {
            results.push(DetectedMark {
                position: blob.centroid,
                confidence,
                mark_type,
            });
        }
    }
    results
}

fn match_cross_pattern(image: &ImageBuffer, center: Point, radius: f64) -> f64 {
    let cx = center.x as i32;
    let cy = center.y as i32;
    let r = radius as i32;
    let mut axis_dark = 0u32;
    let mut axis_total = 0u32;
    let mut off_axis_total = 0u32;
    let mut off_axis_dark = 0u32;
    for d in -r..=r {
        let (hx, hy) = (cx + d, cy);
        if hx >= 0 && hy >= 0 && (hx as u32) < image.width && (hy as u32) < image.height {
            axis_total += 1;
            if image.get(hx as u32, hy as u32) < 128 {
                axis_dark += 1;
            }
        }
        let (vx, vy) = (cx, cy + d);
        if vx >= 0 && vy >= 0 && (vx as u32) < image.width && (vy as u32) < image.height {
            axis_total += 1;
            if image.get(vx as u32, vy as u32) < 128 {
                axis_dark += 1;
            }
        }
    }
    let diag_step = (r as f64 * 0.707) as i32;
    for d in 1..=diag_step {
        for &(dx, dy) in &[(1i32, 1i32), (1, -1), (-1, 1), (-1, -1)] {
            let px = cx + dx * d;
            let py = cy + dy * d;
            if px >= 0 && py >= 0 && (px as u32) < image.width && (py as u32) < image.height {
                off_axis_total += 1;
                if image.get(px as u32, py as u32) < 128 {
                    off_axis_dark += 1;
                }
            }
        }
    }
    if axis_total == 0 {
        return 0.0;
    }
    let axis_ratio = axis_dark as f64 / axis_total as f64;
    let off_ratio = if off_axis_total > 0 {
        off_axis_dark as f64 / off_axis_total as f64
    } else {
        0.0
    };
    (axis_ratio - off_ratio).max(0.0)
}

fn match_circle_pattern(image: &ImageBuffer, center: Point, radius: f64) -> f64 {
    if radius < 1.0 {
        return 0.0;
    }
    let cx = center.x;
    let cy = center.y;
    let steps = ((2.0 * PI * radius) as u32).max(8);
    let mut on_ring = 0u32;
    let mut total = 0u32;
    let inner = radius * 0.6;
    let outer = radius * 1.2;
    for i in 0..steps {
        let angle = 2.0 * PI * i as f64 / steps as f64;
        for r in (inner as u32)..=(outer as u32) {
            let px = (cx + r as f64 * angle.cos()).round() as i32;
            let py = (cy + r as f64 * angle.sin()).round() as i32;
            if px >= 0 && py >= 0 && (px as u32) < image.width && (py as u32) < image.height {
                total += 1;
                if image.get(px as u32, py as u32) < 128 {
                    on_ring += 1;
                }
            }
        }
    }
    if total == 0 {
        0.0
    } else {
        on_ring as f64 / total as f64
    }
}

fn match_triangle_pattern(image: &ImageBuffer, center: Point, radius: f64) -> f64 {
    let cx = center.x;
    let cy = center.y;
    let mut symmetry_score = 0.0;
    for arm in 0..3 {
        let angle = 2.0 * PI * arm as f64 / 3.0;
        let mut arm_dark = 0u32;
        let mut arm_total = 0u32;
        for d in 0..=(radius as u32) {
            let frac = d as f64 / radius;
            let px = (cx + radius * frac * angle.cos()).round() as i32;
            let py = (cy + radius * frac * angle.sin()).round() as i32;
            if px >= 0 && py >= 0 && (px as u32) < image.width && (py as u32) < image.height {
                arm_total += 1;
                if image.get(px as u32, py as u32) < 128 {
                    arm_dark += 1;
                }
            }
        }
        if arm_total > 0 {
            symmetry_score += arm_dark as f64 / arm_total as f64;
        }
    }
    symmetry_score / 3.0
}

fn match_diamond_pattern(image: &ImageBuffer, center: Point, radius: f64) -> f64 {
    let cx = center.x;
    let cy = center.y;
    let r = radius;
    let dirs = [(0.0, -1.0), (1.0, 0.0), (0.0, 1.0), (-1.0, 0.0)];
    let mut edge_dark = 0u32;
    let mut total = 0u32;
    for &(dx, dy) in &dirs {
        for frac in (0..=20u32).map(|i| i as f64 / 20.0) {
            let px = (cx + r * frac * dx).round() as i32;
            let py = (cy + r * frac * dy).round() as i32;
            if px >= 0 && py >= 0 && (px as u32) < image.width && (py as u32) < image.height {
                total += 1;
                if image.get(px as u32, py as u32) < 128 {
                    edge_dark += 1;
                }
            }
        }
    }
    if total == 0 {
        0.0
    } else {
        edge_dark as f64 / total as f64
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_image(width: u32, height: u32, init: impl Fn(u32, u32) -> u8 + Clone) -> ImageBuffer {
        let pixels = (0..height)
            .flat_map(|y| {
                let init2 = init.clone();
                (0..width).map(move |x| init2(x, y))
            })
            .collect();
        ImageBuffer::new(width, height, pixels)
    }

    fn make_gray_image(width: u32, height: u32, val: u8) -> ImageBuffer {
        make_image(width, height, |_, _| val)
    }

    #[test]
    fn otsu_finds_threshold_in_bimodal() {
        let mut img = make_gray_image(20, 20, 200);
        for y in 0..10 {
            for x in 0..20 {
                img.set(x, y, 30);
            }
        }
        let t = otsu_threshold(&img);
        assert!(t >= 30 && t <= 200, "otsu returned {t}");
    }

    #[test]
    fn otsu_all_black() {
        let img = make_gray_image(10, 10, 0);
        assert_eq!(otsu_threshold(&img), 0);
    }

    #[test]
    fn otsu_all_white() {
        let img = make_gray_image(10, 10, 255);
        assert_eq!(otsu_threshold(&img), 0);
    }

    #[test]
    fn find_blobs_two_circles() {
        let mut img = make_gray_image(40, 40, 255);
        for y in 10..15 {
            for x in 10..15 {
                img.set(x, y, 0);
            }
        }
        for y in 25..30 {
            for x in 25..30 {
                img.set(x, y, 0);
            }
        }
        let binary = binarize(&img, 128);
        let blobs = find_blobs(&binary, 40, 40);
        assert_eq!(blobs.len(), 2);
    }

    #[test]
    fn find_blobs_empty_image() {
        let img = make_gray_image(10, 10, 255);
        let binary = binarize(&img, 128);
        let blobs = find_blobs(&binary, 10, 10);
        assert!(blobs.is_empty());
    }

    #[test]
    fn blob_circularity_near_one_for_circle() {
        let mut img = make_gray_image(30, 30, 255);
        let (cx, cy, r) = (15, 15, 6i32);
        for y in 0..30i32 {
            for x in 0..30i32 {
                let d = ((x - cx) * (x - cx) + (y - cy) * (y - cy)) as f64;
                if d <= (r * r) as f64 {
                    img.set(x as u32, y as u32, 0);
                }
            }
        }
        let binary = binarize(&img, 128);
        let blobs = find_blobs(&binary, 30, 30);
        assert!(!blobs.is_empty());
        let circ = blob_circularity(&blobs[0], &img);
        assert!(circ > 0.5, "circularity was {circ}");
    }

    #[test]
    fn detect_cross_in_synthetic_image() {
        let mut img = make_gray_image(21, 21, 255);
        let cx = 10i32;
        let cy = 10i32;
        for d in -8..=8i32 {
            let (hx, hy) = (cx + d, cy);
            if hx >= 0 && hy >= 0 && (hx as u32) < 21 && (hy as u32) < 21 {
                img.set(hx as u32, hy as u32, 0);
            }
            let (vx, vy) = (cx, cy + d);
            if vx >= 0 && vy >= 0 && (vx as u32) < 21 && (vy as u32) < 21 {
                img.set(vx as u32, vy as u32, 0);
            }
        }
        let marks = detect_marks(&img, MarkType::Cross, 0.3);
        assert!(!marks.is_empty(), "should detect cross mark");
        assert!(marks[0].confidence > 0.5);
    }

    #[test]
    fn detect_circle_in_synthetic_image() {
        let mut img = make_gray_image(31, 31, 255);
        let (cx, cy, r) = (15, 15, 10i32);
        for y in 0..31i32 {
            for x in 0..31i32 {
                let d = ((x - cx) * (x - cx) + (y - cy) * (y - cy)) as f64;
                let ri = r as f64;
                if (d - ri * ri).abs() < ri * 1.5 {
                    img.set(x as u32, y as u32, 0);
                }
            }
        }
        let marks = detect_marks(&img, MarkType::Circle, 0.1);
        assert!(!marks.is_empty(), "should detect circle mark");
    }

    #[test]
    fn binarize_basic() {
        let img = make_image(4, 1, |x, _| if x < 2 { 50 } else { 200 });
        let binary = binarize(&img, 128);
        assert_eq!(binary, vec![1, 1, 0, 0]);
    }
}
