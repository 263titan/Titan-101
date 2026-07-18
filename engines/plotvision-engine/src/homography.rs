use crate::types::{HomographyMatrix, Point};

#[must_use]
pub fn apply_homography(point: Point, h: &HomographyMatrix) -> Point {
    let w = h.matrix[6] * point.x + h.matrix[7] * point.y + h.matrix[8];
    if w.abs() < 1e-14 {
        return point;
    }
    Point::new(
        (h.matrix[0] * point.x + h.matrix[1] * point.y + h.matrix[2]) / w,
        (h.matrix[3] * point.x + h.matrix[4] * point.y + h.matrix[5]) / w,
    )
}

#[must_use]
pub fn apply_affine(point: Point, m: &[f64; 6]) -> Point {
    Point::new(
        m[0] * point.x + m[1] * point.y + m[2],
        m[3] * point.x + m[4] * point.y + m[5],
    )
}

pub fn compute_homography(src: &[Point], dst: &[Point]) -> Option<HomographyMatrix> {
    if src.len() != 4 || dst.len() != 4 {
        return None;
    }
    let mut a = [[0.0f64; 9]; 8];
    for i in 0..4 {
        let (sx, sy) = (src[i].x, src[i].y);
        let (dx, dy) = (dst[i].x, dst[i].y);
        a[i * 2][0] = sx;
        a[i * 2][1] = sy;
        a[i * 2][2] = 1.0;
        a[i * 2][3] = 0.0;
        a[i * 2][4] = 0.0;
        a[i * 2][5] = 0.0;
        a[i * 2][6] = -dx * sx;
        a[i * 2][7] = -dx * sy;
        a[i * 2][8] = -dx;
        a[i * 2 + 1][0] = 0.0;
        a[i * 2 + 1][1] = 0.0;
        a[i * 2 + 1][2] = 0.0;
        a[i * 2 + 1][3] = sx;
        a[i * 2 + 1][4] = sy;
        a[i * 2 + 1][5] = 1.0;
        a[i * 2 + 1][6] = -dy * sx;
        a[i * 2 + 1][7] = -dy * sy;
        a[i * 2 + 1][8] = -dy;
    }
    gaussian_eliminate(&mut a)?;
    let mut matrix = [0.0f64; 9];
    for i in 0..8 {
        matrix[i] = -a[i][8];
    }
    matrix[8] = 1.0;
    Some(HomographyMatrix { matrix })
}

fn gaussian_eliminate(a: &mut [[f64; 9]; 8]) -> Option<()> {
    for col in 0..8 {
        let mut max_row = col;
        for row in (col + 1)..8 {
            if a[row][col].abs() > a[max_row][col].abs() {
                max_row = row;
            }
        }
        a.swap(col, max_row);
        if a[col][col].abs() < 1e-14 {
            return None;
        }
        for row in (col + 1)..8 {
            let factor = a[row][col] / a[col][col];
            let a_col_row = a[col];
            for (k, &val) in a_col_row.iter().enumerate().skip(col) {
                a[row][k] -= factor * val;
            }
        }
    }
    for row in (0..8).rev() {
        let diag = a[row][row];
        if diag.abs() < 1e-14 {
            return None;
        }
        for val in a[row][row..9].iter_mut() {
            *val /= diag;
        }
        for r in 0..row {
            let factor = a[r][row];
            let a_row_src = a[row];
            for (k, &val) in a_row_src.iter().enumerate().skip(row) {
                a[r][k] -= factor * val;
            }
        }
    }
    Some(())
}

pub fn compute_affine(src: &[Point], dst: &[Point]) -> Option<[f64; 6]> {
    if src.len() < 3 || dst.len() < 3 {
        return None;
    }
    let n = src.len().min(dst.len());
    let mut a = [[0.0f64; 7]; 6];
    for i in 0..n {
        let (sx, sy) = (src[i].x, src[i].y);
        let (dx, dy) = (dst[i].x, dst[i].y);
        a[i * 2][0] = sx;
        a[i * 2][1] = sy;
        a[i * 2][2] = 1.0;
        a[i * 2][3] = 0.0;
        a[i * 2][4] = 0.0;
        a[i * 2][5] = 0.0;
        a[i * 2][6] = dx;
        a[i * 2 + 1][0] = 0.0;
        a[i * 2 + 1][1] = 0.0;
        a[i * 2 + 1][2] = 0.0;
        a[i * 2 + 1][3] = sx;
        a[i * 2 + 1][4] = sy;
        a[i * 2 + 1][5] = 1.0;
        a[i * 2 + 1][6] = dy;
    }
    let rows = (n * 2).min(6);
    solve_least_squares_6(&mut a, rows)
}

fn solve_least_squares_6(a: &mut [[f64; 7]; 6], rows: usize) -> Option<[f64; 6]> {
    if rows < 3 {
        return None;
    }
    let cols = 6;
    let mut ata = [[0.0f64; 6]; 6];
    let mut atb = [0.0f64; 6];
    for i in 0..cols {
        for j in 0..cols {
            let mut sum = 0.0;
            for row_a in a.iter().take(rows) {
                sum += row_a[i] * row_a[j];
            }
            ata[i][j] = sum;
        }
        let mut sum = 0.0;
        for row_a in a.iter().take(rows) {
            sum += row_a[i] * row_a[6];
        }
        atb[i] = sum;
    }
    for col in 0..cols {
        let mut max_row = col;
        for row in (col + 1)..cols {
            if ata[row][col].abs() > ata[max_row][col].abs() {
                max_row = row;
            }
        }
        ata.swap(col, max_row);
        atb.swap(col, max_row);
        if ata[col][col].abs() < 1e-14 {
            return None;
        }
        for row in (col + 1)..cols {
            let factor = ata[row][col] / ata[col][col];
            let ata_col = ata[col];
            for (k, &val) in ata_col.iter().enumerate().skip(col) {
                ata[row][k] -= factor * val;
            }
            atb[row] -= factor * atb[col];
        }
    }
    let mut result = [0.0f64; 6];
    for row in (0..cols).rev() {
        let mut sum = atb[row];
        for k in (row + 1)..cols {
            sum -= ata[row][k] * result[k];
        }
        result[row] = sum / ata[row][row];
    }
    Some(result)
}

#[must_use]
pub fn reprojection_error(src: &[Point], dst: &[Point], h: &HomographyMatrix) -> f64 {
    if src.is_empty() || src.len() != dst.len() {
        return f64::INFINITY;
    }
    let mut total = 0.0f64;
    for (s, d) in src.iter().zip(dst.iter()) {
        let mapped = apply_homography(*s, h);
        total += mapped.distance_to(*d);
    }
    total / src.len() as f64
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn homography_identity() {
        let h = HomographyMatrix::identity();
        let p = Point::new(3.0, 7.0);
        let q = apply_homography(p, &h);
        assert!((q.x - p.x).abs() < 1e-12 && (q.y - p.y).abs() < 1e-12);
    }

    #[test]
    fn homography_from_identity_points() {
        let src = vec![
            Point::new(0.0, 0.0),
            Point::new(1.0, 0.0),
            Point::new(1.0, 1.0),
            Point::new(0.0, 1.0),
        ];
        let dst = src.clone();
        let h = compute_homography(&src, &dst).unwrap();
        for i in 0..4 {
            let q = apply_homography(src[i], &h);
            assert!(
                q.distance_to(dst[i]) < 1e-6,
                "point {i}: got ({},{}) expected ({},{})",
                q.x,
                q.y,
                dst[i].x,
                dst[i].y
            );
        }
    }

    #[test]
    fn homography_translation() {
        let src = vec![
            Point::new(0.0, 0.0),
            Point::new(1.0, 0.0),
            Point::new(1.0, 1.0),
            Point::new(0.0, 1.0),
        ];
        let dst = vec![
            Point::new(5.0, 5.0),
            Point::new(6.0, 5.0),
            Point::new(6.0, 6.0),
            Point::new(5.0, 6.0),
        ];
        let h = compute_homography(&src, &dst).unwrap();
        let q = apply_homography(Point::new(2.0, 3.0), &h);
        assert!(
            q.distance_to(Point::new(7.0, 8.0)) < 1e-6,
            "got ({}, {})",
            q.x,
            q.y
        );
    }

    #[test]
    fn homography_requires_4_points() {
        let src = vec![
            Point::new(0.0, 0.0),
            Point::new(1.0, 0.0),
            Point::new(0.0, 1.0),
        ];
        let dst = vec![
            Point::new(0.0, 0.0),
            Point::new(1.0, 0.0),
            Point::new(0.0, 1.0),
        ];
        assert!(compute_homography(&src, &dst).is_none());
    }

    #[test]
    fn reprojection_error_identity_is_zero() {
        let src = vec![
            Point::new(0.0, 0.0),
            Point::new(1.0, 0.0),
            Point::new(1.0, 1.0),
            Point::new(0.0, 1.0),
        ];
        let h = HomographyMatrix::identity();
        let err = reprojection_error(&src, &src, &h);
        assert!(err < 1e-10);
    }

    #[test]
    fn affine_translation() {
        let src = vec![
            Point::new(0.0, 0.0),
            Point::new(1.0, 0.0),
            Point::new(0.0, 1.0),
        ];
        let dst = vec![
            Point::new(5.0, 5.0),
            Point::new(6.0, 5.0),
            Point::new(5.0, 6.0),
        ];
        let m = compute_affine(&src, &dst).unwrap();
        let q = apply_affine(Point::new(2.0, 3.0), &m);
        assert!(
            q.distance_to(Point::new(7.0, 8.0)) < 1e-10,
            "got ({}, {})",
            q.x,
            q.y
        );
    }

    #[test]
    fn affine_needs_at_least_3() {
        let src = vec![Point::new(0.0, 0.0), Point::new(1.0, 0.0)];
        let dst = vec![Point::new(0.0, 0.0), Point::new(1.0, 0.0)];
        assert!(compute_affine(&src, &dst).is_none());
    }

    #[test]
    fn apply_affine_identity() {
        let m = [1.0, 0.0, 0.0, 0.0, 1.0, 0.0];
        let p = Point::new(3.0, 7.0);
        let q = apply_affine(p, &m);
        assert!((q.x - p.x).abs() < 1e-12 && (q.y - p.y).abs() < 1e-12);
    }
}
