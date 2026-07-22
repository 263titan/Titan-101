// ─────────────────────────────────────────────────────────────────────────────
// Hardware Abstraction Layer — Driver Module
//
// Every board protocol (BYHX, Hoson, Hansen, Meteor) lives here.
// The rest of Titan PrintSync talks to hardware exclusively through the
// `MachineDriver` trait defined in `traits.rs`.
// ─────────────────────────────────────────────────────────────────────────────

pub mod byhx;
pub mod channel_router;
pub mod hoson;
pub mod media_profile;
pub mod sdk_loader;
pub mod traits;

// Re-export primary types for convenience
pub use traits::{BoardProtocol, DriverError, JobHeaderConfig, MachineDriver, PrinterStatus};
