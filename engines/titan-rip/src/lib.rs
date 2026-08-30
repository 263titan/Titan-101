//! Titan Adaptive Halftoning and RIP Pipeline Engine
//!
//! `titan-rip` is the rasterization brain of the Titan Production Suite.
//! It sits between the color-management module and the final spooler,
//! converting continuous-tone CMYK data into binary dot masks while
//! actively routing around hardware defects (dead/deflected nozzles).
//!
//! # Architecture
//!
//! ```text
//! Contone CMYK → Linearization LUT → Adaptive Halftoner → Pass Mask → Spooler
//!                      ↑                     ↑
//!              Spectrophotometer      Printhead Health Map
//! ```

pub mod drivers;
pub mod halftone;
pub mod interlacer;
pub mod pipeline;
pub mod profile;
pub mod router;
pub mod screening;
pub mod simulator;
pub mod spooler;

/// Engine version
pub const VERSION: &str = "0.1.0";

/// Returns the engine version string.
#[must_use]
pub fn version() -> &'static str {
    VERSION
}
