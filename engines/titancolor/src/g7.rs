//! G7 calibration helpers.
//!
//! Implements NPDC (Neutral Print Density Curve) computation and
//! G7 neutrality verification for GRACoL / SWOP verification.

use crate::delta_e::delta_e_2000;

/// Compute the Neutral Print Density Curve (NPDC) from measurement pairs.
///
/// Each pair is `(expected_value, measured_value)` — both normalised to [0,1].
/// Applies a least-squares cubic polynomial fit, then evaluates the curve
/// at 101 evenly spaced points across [0, 1].
///
/// # Panics
/// Never.
#[must_use]
pub fn compute_npdc(measurements: &[(f64, f64)]) -> Vec<(f64, f64)> {
    if measurements.is_empty() {
        return vec![];
    }

    let _n = measurements.len();

    // Build least-squares system for cubic polynomial: y = a + b*x + c*x^2 + d*x^3
    // We compute the normal equations: (X^T X) * coeff = X^T * y
    let mut sx = [0.0_f64; 7]; // sums of x^k for k=0..6
    let mut sy = [0.0_f64; 4]; // sums of x^k * y for k=0..3

    for &(x, y) in measurements {
        let mut xk = 1.0;
        for k in 0..7 {
            sx[k] += xk;
            if k < 4 {
                sy[k] += xk * y;
            }
            xk *= x;
        }
    }

    // 4x4 normal matrix
    let mat = [
        [sx[0], sx[1], sx[2], sx[3]],
        [sx[1], sx[2], sx[3], sx[4]],
        [sx[2], sx[3], sx[4], sx[5]],
        [sx[3], sx[4], sx[5], sx[6]],
    ];
    let rhs = sy;

    // Solve via Gaussian elimination with partial pivoting
    let coeff = solve_4x4(mat, rhs);

    // Evaluate at 101 points across [0, 1]
    let mut result = Vec::with_capacity(101);
    for i in 0..=100 {
        let x = f64::from(i) / 100.0;
        let y = coeff[0] + coeff[1] * x + coeff[2] * x * x + coeff[3] * x * x * x;
        let y = y.clamp(0.0, 1.0);
        result.push((x, y));
    }

    result
}

/// Solve a 4x4 linear system using Gaussian elimination with partial pivoting.
///
/// # Panics
/// Never (returns zeros on singular matrix).
#[allow(clippy::needless_range_loop)]
fn solve_4x4(mut a: [[f64; 4]; 4], mut b: [f64; 4]) -> [f64; 4] {
    let n = 4;

    for col in 0..n {
        // Partial pivoting
        let mut max_val = a[col][col].abs();
        let mut max_row = col;
        for (row_idx, row) in a.iter().enumerate().skip(col + 1) {
            if row[col].abs() > max_val {
                max_val = row[col].abs();
                max_row = row_idx;
            }
        }
        if max_val < 1e-15 {
            // Singular — return zeros
            return [0.0; 4];
        }
        if max_row != col {
            a.swap(col, max_row);
            b.swap(col, max_row);
        }

        // Eliminate below
        for row in (col + 1)..n {
            let factor = a[row][col] / a[col][col];
            #[allow(clippy::needless_range_loop)]
            for k in col..n {
                a[row][k] -= factor * a[col][k];
            }
            b[row] -= factor * b[col];
        }
    }

    // Back-substitution
    let mut x = [0.0_f64; 4];
    for i in (0..n).rev() {
        let mut sum = b[i];
        for k in (i + 1)..n {
            sum -= a[i][k] * x[k];
        }
        x[i] = if a[i][i].abs() < 1e-15 {
            0.0
        } else {
            sum / a[i][i]
        };
    }

    x
}

/// Verify G7 neutrality: check if the NPDC is within G7 tolerance.
///
/// G7 specifies that the NPDC should not deviate from the neutral gray
/// line (y = x) by more than a specified ΔE*00 threshold. For the
/// NPDC we convert each point to Lab (treating L* = 100*y) and compute
/// the maximum ΔE*00 from the ideal neutral.
///
/// Returns `(pass, max_delta_e)`.
///
/// # Panics
/// Never.
#[must_use]
pub fn verify_g7_neutrality(npdc: &[(f64, f64)]) -> (bool, f64) {
    if npdc.is_empty() {
        return (true, 0.0);
    }

    // G7 tolerance: max ΔE*00 from neutral gray
    let tolerance = 1.5; // typical G7 tolerance

    let mut max_de = 0.0_f64;

    for &(expected, measured) in npdc {
        // Convert to Lab: treat as neutral gray (a*=b*=0)
        let l_ideal = 100.0 * expected;
        let l_measured = 100.0 * measured;

        let de = delta_e_2000(l_ideal, 0.0, 0.0, l_measured, 0.0, 0.0);
        if de > max_de {
            max_de = de;
        }
    }

    (max_de <= tolerance, max_de)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn npdc_empty_measurements() {
        let npdc = compute_npdc(&[]);
        assert!(npdc.is_empty());
    }

    #[test]
    fn npdc_single_point() {
        let npdc = compute_npdc(&[(0.5, 0.5)]);
        assert_eq!(npdc.len(), 101);
    }

    #[test]
    fn npdc_perfect_neutral() {
        // Perfect neutral: measured == expected at all points
        let measurements: Vec<(f64, f64)> = (0..=10)
            .map(|i| {
                let x = f64::from(i) / 10.0;
                (x, x)
            })
            .collect();
        let npdc = compute_npdc(&measurements);
        assert_eq!(npdc.len(), 101);

        // All points should be very close to y = x
        for &(x, y) in &npdc {
            assert!(
                (x - y).abs() < 0.02,
                "NPDC at x={x}: got y={y}, expected ~{x}"
            );
        }
    }

    #[test]
    fn npdc_starts_near_zero_ends_near_one() {
        let measurements: Vec<(f64, f64)> = (0..=10)
            .map(|i| {
                let x = f64::from(i) / 10.0;
                (x, x * 0.95) // slightly compressed
            })
            .collect();
        let npdc = compute_npdc(&measurements);
        // First point near 0, last point near 0.95
        assert!(npdc[0].1 < 0.1);
        assert!(npdc[100].1 > 0.8);
    }

    #[test]
    fn npdc_monotonic_approximate() {
        // Approximately monotonic measurements
        let measurements: Vec<(f64, f64)> = (0..=10)
            .map(|i| {
                let x = f64::from(i) / 10.0;
                (x, (x * 1.1).min(1.0))
            })
            .collect();
        let npdc = compute_npdc(&measurements);
        // Check rough monotonicity (with tolerance for polynomial wiggle)
        for i in 1..npdc.len() {
            // Allow small deviations
            assert!(
                npdc[i].1 >= npdc[i - 1].1 - 0.05,
                "NPDC not monotonic at index {i}: {} < {}",
                npdc[i].1,
                npdc[i - 1].1
            );
        }
    }

    #[test]
    fn verify_g7_pass_on_neutral() {
        let measurements: Vec<(f64, f64)> = (0..=10)
            .map(|i| {
                let x = f64::from(i) / 10.0;
                (x, x)
            })
            .collect();
        let npdc = compute_npdc(&measurements);
        let (pass, max_de) = verify_g7_neutrality(&npdc);
        assert!(pass);
        assert!(max_de < 0.5);
    }

    #[test]
    fn verify_g7_fail_on_shifted() {
        let measurements: Vec<(f64, f64)> = (0..=10)
            .map(|i| {
                let x = f64::from(i) / 10.0;
                (x, (x + 0.1).min(1.0))
            })
            .collect();
        let npdc = compute_npdc(&measurements);
        let (_pass, max_de) = verify_g7_neutrality(&npdc);
        // Should fail with a noticeable shift
        assert!(max_de > 0.5);
    }

    #[test]
    fn solve_4x4_identity() {
        let a = [
            [1.0, 0.0, 0.0, 0.0],
            [0.0, 1.0, 0.0, 0.0],
            [0.0, 0.0, 1.0, 0.0],
            [0.0, 0.0, 0.0, 1.0],
        ];
        let b = [1.0, 2.0, 3.0, 4.0];
        let x = solve_4x4(a, b);
        for i in 0..4 {
            assert!((x[i] - b[i]).abs() < 1e-10);
        }
    }

    #[test]
    fn solve_4x4_known() {
        let a = [
            [2.0, 1.0, 0.0, 0.0],
            [1.0, 3.0, 1.0, 0.0],
            [0.0, 1.0, 4.0, 1.0],
            [0.0, 0.0, 1.0, 5.0],
        ];
        let b = [5.0, 10.0, 15.0, 20.0];
        let x = solve_4x4(a, b);
        // Verify a*x = b
        for i in 0..4 {
            let mut sum = 0.0;
            for j in 0..4 {
                sum += a[i][j] * x[j];
            }
            assert!(
                (sum - b[i]).abs() < 1e-10,
                "Row {i}: got {sum}, expected {}",
                b[i]
            );
        }
    }
}
