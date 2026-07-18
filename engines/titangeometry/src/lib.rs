//! TitanGeometry Engine
//! Core 2D vector geometry library for the Titan Production Suite.
//! Used by PlotSync (canvas), TruePath (cut optimisation), TitanBoolean,
//! and the PDF import nesting pipeline.

pub mod bezier;
pub mod bounds;
pub mod import_parser;
pub mod nesting_optimizer;
pub mod panel_splitter;
pub mod path_ops;
pub mod segment;
pub mod spatial;
pub mod transform;
pub mod types;
pub mod wallpaper_tiler;

pub use bezier::*;
pub use bounds::*;
pub use import_parser::*;
pub use nesting_optimizer::*;
pub use panel_splitter::*;
pub use path_ops::*;
pub use segment::*;
pub use transform::*;
pub use types::*;
pub use wallpaper_tiler::*;

/// Library version
pub const fn version() -> &'static str {
    env!("CARGO_PKG_VERSION")
}
