use crate::types::{Contour, ImageBuffer, Point};

#[must_use]
pub fn sobel_edge_magnitude(image: &ImageBuffer) -> Vec<u8> {
    let w = image.width;
    let h = image.height;
    let mut out = vec![0u8; (w * h) as usize];
    for y in 1..h - 1 {
        for x in 1..w - 1 {
            let tl = image.get(x - 1, y - 1) as f64;
            let t = image.get(x, y - 1) as f64;
            let tr = image.get(x + 1, y - 1) as f64;
            let l = image.get(x - 1, y) as f64;
            let r = image.get(x + 1, y) as f64;
            let bl = image.get(x - 1, y + 1) as f64;
            let b = image.get(x, y + 1) as f64;
            let br = image.get(x + 1, y + 1) as f64;
            let gx = -tl - 2.0 * l - bl + tr + 2.0 * r + br;
            let gy = -tl - 2.0 * t - tr + bl + 2.0 * b + br;
            let mag = (gx * gx + gy * gy).sqrt();
            let clamped = mag.min(255.0) as u8;
            out[(y * w + x) as usize] = clamped;
        }
    }
    out
}

#[must_use]
pub fn trace_contours(image: &ImageBuffer, threshold: u8) -> Vec<Contour> {
    let w = image.width;
    let h = image.height;
    let binary = crate::detect::binarize(image, threshold);
    let mut visited = vec![false; binary.len()];
    let mut contours = Vec::new();

    for y in 1..h - 1 {
        for x in 1..w - 1 {
            let idx = (y * w + x) as usize;
            if binary[idx] == 1 && is_edge_pixel(&binary, x, y, w, h) && !visited[idx] {
                let points = moore_trace(&binary, w, h, (x, y), &mut visited);
                if points.len() >= 3 {
                    let is_closed = points[0].0 == points[points.len() - 1].0
                        && points[0].1 == points[points.len() - 1].1;
                    let pt_refs: Vec<Point> = points
                        .iter()
                        .map(|&(px, py)| Point::new(px as f64, py as f64))
                        .collect();
                    let simplified = simplify_rdp(&pt_refs, 1.5);
                    let area = shoelace_area(&simplified);
                    let perimeter = contour_perimeter(&simplified, is_closed);
                    contours.push(Contour {
                        points: simplified,
                        closed: is_closed,
                        area: area.abs(),
                        perimeter,
                    });
                }
            }
        }
    }
    contours
}

fn is_edge_pixel(binary: &[u8], x: u32, y: u32, w: u32, h: u32) -> bool {
    for &(dx, dy) in &[(0i32, -1i32), (1, 0), (0, 1), (-1, 0)] {
        let nx = x as i32 + dx;
        let ny = y as i32 + dy;
        if nx < 0 || ny < 0 || (nx as u32) >= w || (ny as u32) >= h {
            return true;
        }
        if binary[(ny as u32 * w + nx as u32) as usize] == 0 {
            return true;
        }
    }
    false
}

fn moore_trace(
    binary: &[u8],
    w: u32,
    h: u32,
    start: (u32, u32),
    visited: &mut [bool],
) -> Vec<(u32, u32)> {
    let directions: [(i32, i32); 8] = [
        (0, -1),
        (1, -1),
        (1, 0),
        (1, 1),
        (0, 1),
        (-1, 1),
        (-1, 0),
        (-1, -1),
    ];
    let mut result = Vec::new();
    let (sx, sy) = start;
    visited[(sy * w + sx) as usize] = true;
    result.push(start);
    let mut current = start;
    let mut dir_idx = 0usize;
    let max_steps = (w * h) as usize;
    for _ in 0..max_steps {
        let mut found_next = false;
        let start_dir = (dir_idx + 6) % 8;
        for offset in 0..8 {
            let d = (start_dir + offset) % 8;
            let (dx, dy) = directions[d];
            let nx = current.0 as i32 + dx;
            let ny = current.1 as i32 + dy;
            if nx >= 0 && ny >= 0 && (nx as u32) < w && (ny as u32) < h {
                let nidx = (ny as u32 * w + nx as u32) as usize;
                if binary[nidx] == 1 {
                    if !visited[nidx] {
                        visited[nidx] = true;
                    }
                    let next = (nx as u32, ny as u32);
                    result.push(next);
                    current = next;
                    dir_idx = d;
                    found_next = true;
                    break;
                }
            }
        }
        if !found_next {
            break;
        }
        if current == start && result.len() > 2 {
            break;
        }
    }
    result
}

#[must_use]
pub fn simplify_rdp(points: &[Point], epsilon: f64) -> Vec<Point> {
    if points.len() <= 2 {
        return points.to_vec();
    }
    let mut keep = vec![false; points.len()];
    keep[0] = true;
    keep[points.len() - 1] = true;
    rdp_recurse(points, &mut keep, 0, points.len() - 1, epsilon);
    points
        .iter()
        .zip(keep.iter())
        .filter(|(_, k)| **k)
        .map(|(p, _)| *p)
        .collect()
}

fn rdp_recurse(points: &[Point], keep: &mut [bool], start: usize, end: usize, epsilon: f64) {
    if end <= start + 1 {
        return;
    }
    let mut max_dist = 0.0f64;
    let mut max_idx = start;
    let (p0, p1) = (points[start], points[end]);
    for (i, &point) in points.iter().enumerate().take(end).skip(start + 1) {
        let d = point_to_line_distance(point, p0, p1);
        if d > max_dist {
            max_dist = d;
            max_idx = i;
        }
    }
    if max_dist > epsilon {
        keep[max_idx] = true;
        rdp_recurse(points, keep, start, max_idx, epsilon);
        rdp_recurse(points, keep, max_idx, end, epsilon);
    }
}

#[must_use]
fn point_to_line_distance(p: Point, a: Point, b: Point) -> f64 {
    let dx = b.x - a.x;
    let dy = b.y - a.y;
    let len_sq = dx * dx + dy * dy;
    if len_sq < 1e-14 {
        return p.distance_to(a);
    }
    let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len_sq;
    let t_clamped = t.clamp(0.0, 1.0);
    let proj_x = a.x + t_clamped * dx;
    let proj_y = a.y + t_clamped * dy;
    ((p.x - proj_x).powi(2) + (p.y - proj_y).powi(2)).sqrt()
}

#[must_use]
pub fn shoelace_area(points: &[Point]) -> f64 {
    if points.len() < 3 {
        return 0.0;
    }
    let mut area = 0.0f64;
    for i in 0..points.len() {
        let j = (i + 1) % points.len();
        area += points[i].x * points[j].y;
        area -= points[j].x * points[i].y;
    }
    area * 0.5
}

#[must_use]
pub fn contour_perimeter(points: &[Point], closed: bool) -> f64 {
    if points.len() < 2 {
        return 0.0;
    }
    let mut perim = 0.0f64;
    let end = if closed {
        points.len()
    } else {
        points.len() - 1
    };
    for i in 0..end {
        let j = (i + 1) % points.len();
        perim += points[i].distance_to(points[j]);
    }
    perim
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::types::ImageBuffer;

    fn make_image(width: u32, height: u32, init: impl Fn(u32, u32) -> u8 + Clone) -> ImageBuffer {
        let pixels = (0..height)
            .flat_map(|y| {
                let init2 = init.clone();
                (0..width).map(move |x| init2(x, y))
            })
            .collect();
        ImageBuffer::new(width, height, pixels)
    }

    #[test]
    fn sobel_on_uniform_image() {
        let img = make_image(10, 10, |_, _| 128);
        let edges = sobel_edge_magnitude(&img);
        assert!(edges.iter().all(|&e| e == 0));
    }

    #[test]
    fn sobel_detects_edge() {
        let img = make_image(10, 10, |x, _| if x < 5 { 0 } else { 255 });
        let edges = sobel_edge_magnitude(&img);
        let max_edge = edges.iter().copied().max().unwrap_or(0);
        assert!(max_edge > 0, "should detect edge");
    }

    #[test]
    fn shoelace_unit_square() {
        let points = vec![
            Point::new(0.0, 0.0),
            Point::new(1.0, 0.0),
            Point::new(1.0, 1.0),
            Point::new(0.0, 1.0),
        ];
        assert!((shoelace_area(&points).abs() - 1.0).abs() < 1e-10);
    }

    #[test]
    fn shoelace_triangle() {
        let points = vec![
            Point::new(0.0, 0.0),
            Point::new(4.0, 0.0),
            Point::new(0.0, 3.0),
        ];
        assert!((shoelace_area(&points).abs() - 6.0).abs() < 1e-10);
    }

    #[test]
    fn simplify_collinear() {
        let points = vec![
            Point::new(0.0, 0.0),
            Point::new(1.0, 0.0),
            Point::new(2.0, 0.0),
            Point::new(3.0, 0.0),
        ];
        let simplified = simplify_rdp(&points, 0.1);
        assert_eq!(simplified.len(), 2);
        assert!((simplified[0].x - 0.0).abs() < 1e-10);
        assert!((simplified[1].x - 3.0).abs() < 1e-10);
    }

    #[test]
    fn simplify_preserves_shape() {
        let points = vec![
            Point::new(0.0, 0.0),
            Point::new(1.0, 0.0),
            Point::new(2.0, 1.0),
            Point::new(3.0, 0.0),
        ];
        let simplified = simplify_rdp(&points, 0.5);
        assert!(simplified.len() >= 3);
    }

    #[test]
    fn contour_perimeter_square() {
        let points = vec![
            Point::new(0.0, 0.0),
            Point::new(1.0, 0.0),
            Point::new(1.0, 1.0),
            Point::new(0.0, 1.0),
        ];
        let perim = contour_perimeter(&points, true);
        assert!((perim - 4.0).abs() < 1e-10);
    }

    #[test]
    fn trace_contours_finds_square() {
        let mut img = make_image(20, 20, |_, _| 255);
        for y in 5..15 {
            for x in 5..15 {
                img.set(x, y, 0);
            }
        }
        let contours = trace_contours(&img, 128);
        assert!(!contours.is_empty(), "should find at least one contour");
        let largest = contours
            .iter()
            .max_by(|a, b| a.area.partial_cmp(&b.area).unwrap())
            .unwrap();
        assert!(largest.area > 50.0);
    }
}
