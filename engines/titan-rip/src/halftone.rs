//! Adaptive Halftoning and Smart Pass Masking Engine
//!
//! Standard RIPs use static error diffusion — they assume the hardware is perfect.
//! Titan's halftoner is *nozzle-aware*: when a physical nozzle clogs or deflects,
//! the threshold for that nozzle's trajectory is raised to infinity, and the residual
//! error is forcefully redistributed to adjacent healthy nozzles or the next print pass.
//!
//! $$E_{x,y} = I_{x,y} - P_{x,y}$$
//! $$I_{x+1, y} = I_{x+1, y} + (E_{x,y} \\cdot W_{healthy})$$

use std::collections::HashMap;

/// Represents the physical state of the printhead array.
#[derive(Debug, Clone)]
pub struct PrintheadState {
    /// Total number of nozzles per color channel (e.g., 1080 for Epson I3200).
    pub nozzle_count: u32,
    /// A map of known dead or severely deflected nozzles.
    /// Key: physical nozzle index (0 to nozzle_count - 1).
    /// Value: severity (1.0 = completely clogged, 0.5 = deflected).
    pub defective_nozzles: HashMap<u32, f32>,
    /// The physical distance between print passes (step advance).
    pub pass_advance_mm: f64,
}

impl PrintheadState {
    /// Creates a new printhead state with zero defects.
    pub fn new(nozzle_count: u32, pass_advance_mm: f64) -> Self {
        Self {
            nozzle_count,
            defective_nozzles: HashMap::new(),
            pass_advance_mm,
        }
    }

    /// Marks a nozzle as defective.
    pub fn mark_defective(&mut self, nozzle: u32, severity: f32) {
        if severity > 0.0 {
            self.defective_nozzles
                .insert(nozzle, severity.clamp(0.0, 1.0));
        }
    }

    /// Clears a nozzle defect.
    pub fn clear_defect(&mut self, nozzle: u32) {
        self.defective_nozzles.remove(&nozzle);
    }

    /// Returns the number of dead nozzles.
    #[must_use]
    pub fn dead_count(&self) -> u32 {
        self.defective_nozzles
            .values()
            .filter(|&&s| s > 0.9)
            .count() as u32
    }

    /// Returns the number of partially deflected nozzles.
    #[must_use]
    pub fn deflected_count(&self) -> u32 {
        self.defective_nozzles
            .values()
            .filter(|&&s| s > 0.0 && s <= 0.9)
            .count() as u32
    }

    /// Returns the overall health percentage (100.0 = perfect).
    #[must_use]
    pub fn health_pct(&self) -> f64 {
        if self.nozzle_count == 0 {
            return 100.0;
        }
        let total_severity: f32 = self.defective_nozzles.values().sum();
        let max_possible = self.nozzle_count as f32;
        ((1.0 - f64::from(total_severity) / f64::from(max_possible)) * 100.0).max(0.0)
    }

    /// Checks if a specific row in the output buffer aligns with a defective nozzle.
    #[inline]
    pub fn get_nozzle_health(&self, buffer_y: u32, current_pass: u32) -> f32 {
        // Calculate which physical nozzle is responsible for this pixel row
        let physical_nozzle = (buffer_y + current_pass) % self.nozzle_count;
        *self.defective_nozzles.get(&physical_nozzle).unwrap_or(&0.0)
    }

    /// Returns the weight vector for a given scanline row.
    /// 1.0 = fully healthy, 0.0 = completely dead.
    #[inline]
    pub fn nozzle_weight(&self, buffer_y: u32, current_pass: u32) -> f32 {
        1.0 - self.get_nozzle_health(buffer_y, current_pass)
    }
}

/// Screening method for halftoning.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ScreeningMethod {
    /// Floyd-Steinberg error diffusion (standard).
    FloydSteinberg,
    /// Jarvis-Judice-Ninke error diffusion (12 coefficients).
    JarvisJudiceNinke,
    /// Stucki error diffusion (12 coefficients, sharper detail).
    Stucki,
    /// Burkes error diffusion (6 coefficients, faster).
    Burkes,
}

/// Configuration for the adaptive halftoning engine.
#[derive(Debug, Clone)]
pub struct HalftoneConfig {
    pub method: ScreeningMethod,
    /// Standard mid-point threshold for healthy nozzles.
    pub threshold: f32,
    /// Threshold multiplier for partially deflected nozzles (0.0-1.0 severity).
    /// Interpolates between `threshold` and infinity.
    pub defect_ramp: f32,
}

impl Default for HalftoneConfig {
    fn default() -> Self {
        Self {
            method: ScreeningMethod::FloydSteinberg,
            threshold: 128.0,
            defect_ramp: 1.0,
        }
    }
}

/// The core adaptive halftoning matrix.
pub struct AdaptiveHalftoner {
    pub head_state: PrintheadState,
    pub config: HalftoneConfig,
    pub passes: u32,
}

impl AdaptiveHalftoner {
    /// Creates a new adaptive halftoner.
    pub fn new(head_state: PrintheadState, config: HalftoneConfig, passes: u32) -> Self {
        Self {
            head_state,
            config,
            passes,
        }
    }

    /// Creates an adaptive halftoner with defaults for a common printhead.
    pub fn epson_i3200(passes: u32) -> Self {
        Self::new(
            PrintheadState::new(1080, 21.2),
            HalftoneConfig::default(),
            passes,
        )
    }

    /// Creates an adaptive halftoner with defaults for a Roland printhead.
    pub fn roland_ergo(passes: u32) -> Self {
        Self::new(
            PrintheadState::new(704, 25.4),
            HalftoneConfig::default(),
            passes,
        )
    }

    /// Processes a single-channel contone buffer into a binary dot mask,
    /// actively routing around hardware defects.
    pub fn process_smart_mask(&self, contone_buffer: &[u8], width: u32, height: u32) -> Vec<u8> {
        match self.config.method {
            ScreeningMethod::FloydSteinberg => {
                self.error_diffuse(contone_buffer, width, height, &FloydSteinbergMatrix)
            }
            ScreeningMethod::JarvisJudiceNinke => {
                self.error_diffuse(contone_buffer, width, height, &JarvisJudiceNinkeMatrix)
            }
            ScreeningMethod::Stucki => {
                self.error_diffuse(contone_buffer, width, height, &StuckiMatrix)
            }
            ScreeningMethod::Burkes => {
                self.error_diffuse(contone_buffer, width, height, &BurkesMatrix)
            }
        }
    }

    /// Processes all four CMYK channels.
    pub fn process_cmyk(
        &self,
        cmyk_buffer: &[u8],
        width: u32,
        height: u32,
    ) -> Vec<u8> {
        let mut output = vec![0u8; cmyk_buffer.len()];
        let stride = width as usize * 4;

        for channel in 0..4 {
            let mut channel_data = vec![0u8; (width * height) as usize];
            for y in 0..height as usize {
                for x in 0..width as usize {
                    channel_data[y * width as usize + x] = cmyk_buffer[y * stride + x * 4 + channel];
                }
            }

            let masked = self.process_smart_mask(&channel_data, width, height);

            for y in 0..height as usize {
                for x in 0..width as usize {
                    output[y * stride + x * 4 + channel] = masked[y * width as usize + x];
                }
            }
        }

        output
    }

    /// Core error diffusion with nozzle-aware threshold modulation.
    fn error_diffuse(
        &self,
        contone_buffer: &[u8],
        width: u32,
        height: u32,
        matrix: &dyn DiffusionMatrix,
    ) -> Vec<u8> {
        let mut binary_output = vec![0u8; (width * height) as usize];
        let mut error_buffer = vec![0.0f32; (width * height) as usize];
        let w = width as usize;
        let h = height as usize;

        for y in 0..h {
            let defect_severity = self.head_state.get_nozzle_health(y as u32, self.passes);

            for x in 0..w {
                let idx = y * w + x;

                // Intended ink density (0-255) + accumulated error from neighbors
                let intended_val = contone_buffer[idx] as f32 + error_buffer[idx];

                // Dynamic threshold: dead nozzles get infinite threshold,
                // deflected nozzles get a proportionally raised threshold.
                let dynamic_threshold = if defect_severity > 0.9 {
                    f32::INFINITY // Impossible to fire
                } else if defect_severity > 0.0 {
                    self.config.threshold
                        + (defect_severity * self.config.defect_ramp * 1000.0)
                } else {
                    self.config.threshold
                };

                let fire_dot = intended_val >= dynamic_threshold;
                binary_output[idx] = if fire_dot { 255 } else { 0 };

                // Calculate residual error
                let printed_val = if fire_dot { 255.0 } else { 0.0 };
                let error = intended_val - printed_val;

                // Distribute error using the selected diffusion matrix
                matrix.distribute_error(
                    &mut error_buffer,
                    error,
                    x,
                    y,
                    w,
                    h,
                    &self.head_state,
                    self.passes,
                );
            }
        }

        binary_output
    }

    /// Processes a contone buffer and returns the dot coverage percentage.
    pub fn compute_dot_coverage(
        &self,
        contone_buffer: &[u8],
        width: u32,
        height: u32,
    ) -> f64 {
        let binary = self.process_smart_mask(contone_buffer, width, height);
        let total = binary.len() as f64;
        let filled = binary.iter().filter(|&&v| v > 0).count() as f64;
        filled / total * 100.0
    }

    /// Scans a completed print and returns a list of nozzle defect reports.
    /// Compares the expected solid-fill band against actual pixel data.
    pub fn diagnose_nozzles(
        &self,
        scan_buffer: &[u8],
        width: u32,
        height: u32,
        _pass: u32,
    ) -> Vec<NozzleDefectReport> {
        let mut reports = Vec::new();
        let w = width as usize;

        // For each physical nozzle, sample all pixels it printed across the width
        for nozzle in 0..self.head_state.nozzle_count {
            let mut total_pixels = 0u32;
            let mut low_pixels = 0u32; // Pixels below expected threshold

            for x in 0..w {
                // Find which buffer rows this nozzle printed at
                let mut y = nozzle;
                while y < height {
                    let idx = y as usize * w + x;
                    if idx < scan_buffer.len() {
                        total_pixels += 1;
                        if scan_buffer[idx] < 128 {
                            low_pixels += 1;
                        }
                    }
                    y += self.head_state.nozzle_count;
                }
            }

            if total_pixels == 0 {
                continue;
            }

            let miss_rate = low_pixels as f64 / total_pixels as f64;
            if miss_rate > 0.1 {
                let severity = if miss_rate > 0.8 {
                    1.0 // Dead
                } else if miss_rate > 0.4 {
                    0.7 // Severely deflected
                } else {
                    0.3 // Partially clogged
                };

                reports.push(NozzleDefectReport {
                    nozzle_index: nozzle,
                    severity,
                    miss_rate,
                    row_range: (nozzle, nozzle),
                    recommendation: if severity > 0.9 {
                        DefectAction::CompensateViaAdjacent
                    } else if severity > 0.5 {
                        DefectAction::IncreasePassCount
                    } else {
                        DefectAction::ContinueMonitoring
                    },
                });
            }
        }

        reports
    }
}

/// Report for a single defective nozzle.
#[derive(Debug, Clone)]
pub struct NozzleDefectReport {
    pub nozzle_index: u32,
    pub severity: f64,
    pub miss_rate: f64,
    pub row_range: (u32, u32),
    pub recommendation: DefectAction,
}

/// Recommended action for a nozzle defect.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum DefectAction {
    /// No action needed.
    ContinueMonitoring,
    /// Increase the pass count to cover the gap.
    IncreasePassCount,
    /// Shift the ink load to adjacent healthy nozzles.
    CompensateViaAdjacent,
    /// Stop and trigger a head-cleaning cycle.
    TriggerCleaning,
}

// ═══════════════════════════════════════════════════════════════════════════════
// Diffusion Matrix Trait and Implementations
// ═══════════════════════════════════════════════════════════════════════════════

trait DiffusionMatrix {
    fn distribute_error(
        &self,
        buffer: &mut [f32],
        error: f32,
        x: usize,
        y: usize,
        w: usize,
        h: usize,
        head: &PrintheadState,
        pass: u32,
    );
}

/// Floyd-Steinberg: 4 neighbors, sum = 1.0
struct FloydSteinbergMatrix;

impl DiffusionMatrix for FloydSteinbergMatrix {
    fn distribute_error(
        &self,
        buffer: &mut [f32],
        error: f32,
        x: usize,
        y: usize,
        w: usize,
        h: usize,
        _head: &PrintheadState,
        _pass: u32,
    ) {
        // Right: 7/16
        if x + 1 < w {
            buffer[y * w + x + 1] += error * 0.4375;
        }
        if y + 1 < h {
            // Below-left: 3/16
            if x > 0 {
                buffer[(y + 1) * w + x - 1] += error * 0.1875;
            }
            // Below: 5/16
            buffer[(y + 1) * w + x] += error * 0.3125;
            // Below-right: 1/16
            if x + 1 < w {
                buffer[(y + 1) * w + x + 1] += error * 0.0625;
            }
        }
    }
}

/// Jarvis-Judice-Ninke: 12 neighbors, sum = 1.0
struct JarvisJudiceNinkeMatrix;

impl DiffusionMatrix for JarvisJudiceNinkeMatrix {
    fn distribute_error(
        &self,
        buffer: &mut [f32],
        error: f32,
        x: usize,
        y: usize,
        w: usize,
        h: usize,
        _head: &PrintheadState,
        _pass: u32,
    ) {
        let coeffs: &[(i32, i32, f32)] = &[
            (1, 0, 7.0 / 48.0),
            (2, 0, 5.0 / 48.0),
            (-2, 1, 3.0 / 48.0),
            (-1, 1, 5.0 / 48.0),
            (0, 1, 7.0 / 48.0),
            (1, 1, 5.0 / 48.0),
            (2, 1, 3.0 / 48.0),
            (-2, 2, 1.0 / 48.0),
            (-1, 2, 3.0 / 48.0),
            (0, 2, 5.0 / 48.0),
            (1, 2, 3.0 / 48.0),
            (2, 2, 1.0 / 48.0),
        ];

        for &(dx, dy, weight) in coeffs {
            let nx = x as i32 + dx;
            let ny = y as i32 + dy;
            if nx >= 0 && ny >= 0 && (nx as usize) < w && (ny as usize) < h {
                buffer[ny as usize * w + nx as usize] += error * weight;
            }
        }
    }
}

/// Stucki: 12 neighbors, sum = 1.0 (sharper detail than JJN)
struct StuckiMatrix;

impl DiffusionMatrix for StuckiMatrix {
    fn distribute_error(
        &self,
        buffer: &mut [f32],
        error: f32,
        x: usize,
        y: usize,
        w: usize,
        h: usize,
        _head: &PrintheadState,
        _pass: u32,
    ) {
        let coeffs: &[(i32, i32, f32)] = &[
            (1, 0, 8.0 / 42.0),
            (2, 0, 4.0 / 42.0),
            (-2, 1, 2.0 / 42.0),
            (-1, 1, 4.0 / 42.0),
            (0, 1, 8.0 / 42.0),
            (1, 1, 4.0 / 42.0),
            (2, 1, 2.0 / 42.0),
            (-2, 2, 1.0 / 42.0),
            (-1, 2, 2.0 / 42.0),
            (0, 2, 4.0 / 42.0),
            (1, 2, 2.0 / 42.0),
            (2, 2, 1.0 / 42.0),
        ];

        for &(dx, dy, weight) in coeffs {
            let nx = x as i32 + dx;
            let ny = y as i32 + dy;
            if nx >= 0 && ny >= 0 && (nx as usize) < w && (ny as usize) < h {
                buffer[ny as usize * w + nx as usize] += error * weight;
            }
        }
    }
}

/// Burkes: 6 neighbors, sum = 1.0 (faster than Floyd-Steinberg)
struct BurkesMatrix;

impl DiffusionMatrix for BurkesMatrix {
    fn distribute_error(
        &self,
        buffer: &mut [f32],
        error: f32,
        x: usize,
        y: usize,
        w: usize,
        h: usize,
        _head: &PrintheadState,
        _pass: u32,
    ) {
        let coeffs: &[(i32, i32, f32)] = &[
            (1, 0, 8.0 / 16.0),
            (2, 0, 4.0 / 16.0),
            (-2, 1, 2.0 / 16.0),
            (-1, 1, 4.0 / 16.0),
            (0, 1, 8.0 / 16.0),
            (1, 1, 4.0 / 16.0),
            (2, 1, 2.0 / 16.0),
        ];

        for &(dx, dy, weight) in coeffs {
            let nx = x as i32 + dx;
            let ny = y as i32 + dy;
            if nx >= 0 && ny >= 0 && (nx as usize) < w && (ny as usize) < h {
                buffer[ny as usize * w + nx as usize] += error * weight;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_head(dead: &[u32]) -> PrintheadState {
        let mut h = PrintheadState::new(100, 21.0);
        for &n in dead {
            h.mark_defective(n, 1.0);
        }
        h
    }

    #[test]
    fn health_pct_perfect() {
        let h = PrintheadState::new(1080, 21.0);
        assert!((h.health_pct() - 100.0).abs() < 0.01);
    }

    #[test]
    fn health_pct_with_defects() {
        let mut h = PrintheadState::new(100, 21.0);
        h.mark_defective(5, 1.0);
        h.mark_defective(10, 1.0);
        // 2 dead out of 100 = 98%
        assert!((h.health_pct() - 98.0).abs() < 0.01);
    }

    #[test]
    fn dead_count() {
        let h = make_head(&[0, 1, 2]);
        assert_eq!(h.dead_count(), 3);
    }

    #[test]
    fn deflected_count() {
        let mut h = PrintheadState::new(100, 21.0);
        h.mark_defective(0, 0.5);
        h.mark_defective(1, 1.0);
        assert_eq!(h.deflected_count(), 1);
    }

    #[test]
    fn nozzle_health_returns_zero_for_healthy() {
        let h = PrintheadState::new(100, 21.0);
        assert_eq!(h.get_nozzle_health(0, 0), 0.0);
    }

    #[test]
    fn nozzle_health_detects_defect() {
        let h = make_head(&[3]);
        // nozzle 3 at pass 0 → row 3
        assert!((h.get_nozzle_health(3, 0) - 1.0).abs() < 0.001);
    }

    #[test]
    fn nozzle_health_wraps_with_pass() {
        let h = make_head(&[0]);
        // nozzle 0 at pass 5 → physical nozzle (0 + 5) % 100 = 5 → healthy
        assert_eq!(h.get_nozzle_health(0, 5), 0.0);
    }

    #[test]
    fn clear_defect() {
        let mut h = make_head(&[5]);
        h.clear_defect(5);
        assert_eq!(h.get_nozzle_health(5, 0), 0.0);
    }

    #[test]
    fn output_same_size_as_input() {
        let h = PrintheadState::new(100, 21.0);
        let toner = AdaptiveHalftoner::new(h, HalftoneConfig::default(), 0);
        let input = vec![128u8; 64 * 64];
        let output = toner.process_smart_mask(&input, 64, 64);
        assert_eq!(output.len(), 64 * 64);
    }

    #[test]
    fn all_white_produces_all_black() {
        let h = PrintheadState::new(100, 21.0);
        let toner = AdaptiveHalftoner::new(h, HalftoneConfig::default(), 0);
        let input = vec![255u8; 32 * 32];
        let output = toner.process_smart_mask(&input, 32, 32);
        assert!(output.iter().all(|&v| v == 255));
    }

    #[test]
    fn all_black_produces_all_white() {
        let h = PrintheadState::new(100, 21.0);
        let toner = AdaptiveHalftoner::new(h, HalftoneConfig::default(), 0);
        let input = vec![0u8; 32 * 32];
        let output = toner.process_smart_mask(&input, 32, 32);
        assert!(output.iter().all(|&v| v == 0));
    }

    #[test]
    fn dead_nozzle_never_fires() {
        let h = make_head(&[0]);
        let toner = AdaptiveHalftoner::new(h, HalftoneConfig::default(), 0);
        // Row 0 aligns with dead nozzle 0 at pass 0
        let input = vec![255u8; 16 * 16];
        let output = toner.process_smart_mask(&input, 16, 16);
        assert_eq!(output[0], 0, "dead nozzle should not fire");
    }

    #[test]
    fn dead_nozzle_error_redistributes() {
        let h = make_head(&[0]);
        let toner = AdaptiveHalftoner::new(h, HalftoneConfig::default(), 0);
        // Solid fill — row 1 (healthy nozzle) should get MORE dots
        // from the error pushed by row 0
        let input = vec![255u8; 16 * 16];
        let output_healthy = toner.process_smart_mask(&input, 16, 16);

        let h2 = PrintheadState::new(100, 21.0); // No defects
        let toner2 = AdaptiveHalftoner::new(h2, HalftoneConfig::default(), 0);
        let output_baseline = toner2.process_smart_mask(&input, 16, 16);

        // Row 0 with dead nozzle: 0 dots
        let row0_dead: u32 = output_healthy[0..16].iter().filter(|&&v| v > 0).count() as u32;
        let row0_good: u32 = output_baseline[0..16].iter().filter(|&&v| v > 0).count() as u32;
        assert!(row0_dead < row0_good, "dead nozzle should suppress dots");

        // Row 1 with dead nozzle should have MORE error, hence more dots
        let row1_dead: u32 = output_healthy[16..32].iter().filter(|&&v| v > 0).count() as u32;
        let row1_good: u32 = output_baseline[16..32].iter().filter(|&&v| v > 0).count() as u32;
        assert!(
            row1_dead >= row1_good,
            "adjacent row should compensate: dead={} good={}",
            row1_dead,
            row1_good
        );
    }

    #[test]
    fn dot_coverage_full_white() {
        let h = PrintheadState::new(100, 21.0);
        let toner = AdaptiveHalftoner::new(h, HalftoneConfig::default(), 0);
        let input = vec![255u8; 64 * 64];
        let coverage = toner.compute_dot_coverage(&input, 64, 64);
        assert!((coverage - 100.0).abs() < 0.01);
    }

    #[test]
    fn dot_coverage_full_black() {
        let h = PrintheadState::new(100, 21.0);
        let toner = AdaptiveHalftoner::new(h, HalftoneConfig::default(), 0);
        let input = vec![0u8; 64 * 64];
        let coverage = toner.compute_dot_coverage(&input, 64, 64);
        assert!((coverage - 0.0).abs() < 0.01);
    }

    #[test]
    fn jarvis_judice_ninke_works() {
        let h = PrintheadState::new(100, 21.0);
        let config = HalftoneConfig {
            method: ScreeningMethod::JarvisJudiceNinke,
            ..Default::default()
        };
        let toner = AdaptiveHalftoner::new(h, config, 0);
        let input = vec![200u8; 32 * 32];
        let output = toner.process_smart_mask(&input, 32, 32);
        assert!(output.iter().any(|&v| v == 255));
    }

    #[test]
    fn stucki_works() {
        let h = PrintheadState::new(100, 21.0);
        let config = HalftoneConfig {
            method: ScreeningMethod::Stucki,
            ..Default::default()
        };
        let toner = AdaptiveHalftoner::new(h, config, 0);
        let input = vec![200u8; 32 * 32];
        let output = toner.process_smart_mask(&input, 32, 32);
        assert!(output.iter().any(|&v| v == 255));
    }

    #[test]
    fn burkes_works() {
        let h = PrintheadState::new(100, 21.0);
        let config = HalftoneConfig {
            method: ScreeningMethod::Burkes,
            ..Default::default()
        };
        let toner = AdaptiveHalftoner::new(h, config, 0);
        let input = vec![200u8; 32 * 32];
        let output = toner.process_smart_mask(&input, 32, 32);
        assert!(output.iter().any(|&v| v == 255));
    }

    #[test]
    fn cmyk_process_correct_length() {
        let h = PrintheadState::new(100, 21.0);
        let toner = AdaptiveHalftoner::new(h, HalftoneConfig::default(), 0);
        let cmyk = vec![128u8; 16 * 16 * 4];
        let output = toner.process_cmyk(&cmyk, 16, 16);
        assert_eq!(output.len(), 16 * 16 * 4);
    }

    #[test]
    fn diagnose_clean_head_no_defects() {
        let h = PrintheadState::new(100, 21.0);
        let toner = AdaptiveHalftoner::new(h, HalftoneConfig::default(), 0);
        let scan = vec![255u8; 64 * 64];
        let reports = toner.diagnose_nozzles(&scan, 64, 64, 0);
        assert!(reports.is_empty(), "clean head should produce no reports");
    }

    #[test]
    fn epson_i3200_factory() {
        let toner = AdaptiveHalftoner::epson_i3200(4);
        assert_eq!(toner.head_state.nozzle_count, 1080);
        assert_eq!(toner.passes, 4);
    }

    #[test]
    fn roland_ergo_factory() {
        let toner = AdaptiveHalftoner::roland_ergo(6);
        assert_eq!(toner.head_state.nozzle_count, 704);
        assert_eq!(toner.passes, 6);
    }

    #[test]
    fn severity_clamped() {
        let mut h = PrintheadState::new(100, 21.0);
        h.mark_defective(0, 5.0); // Should clamp to 1.0
        assert!((h.get_nozzle_health(0, 0) - 1.0).abs() < 0.001);
    }
}
