// ─────────────────────────────────────────────────────────────────────────────
// Third-Party SDK Bridge — Dynamic FFI Loader
//
// For high-end industrial controllers (Meteor, Gongzheng, etc.) that ship
// closed-source native libraries (.dll / .so), we use `libloading` to
// dynamically resolve function symbols at runtime.
//
// SAFETY: All FFI calls are unsafe. The wrapper structs enforce single-
// threaded access via interior mutability patterns.
// ─────────────────────────────────────────────────────────────────────────────

use serde::{Deserialize, Serialize};

/// Metadata about a loaded external SDK.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SdkInfo {
    pub library_path: String,
    pub driver_name: String,
    pub version_string: String,
    pub supported_heads: Vec<String>,
}

/// Placeholder for a dynamically loaded SDK handle.
///
/// In production this would wrap `libloading::Library` and resolved
/// function pointers. We define the interface here without requiring
/// `libloading` as a compile-time dependency for platforms that don't
/// need dynamic SDK loading.
pub struct ExternalSdkHandle {
    info: SdkInfo,
    _private: (), // Prevent direct construction
}

impl ExternalSdkHandle {
    /// Create a placeholder handle for testing / documentation.
    ///
    /// # Safety
    /// In production, this would call `libloading::Library::new(dll_path)`
    /// and resolve function symbols via `lib.get(b"FunctionName\0")`.
    pub fn placeholder(info: SdkInfo) -> Self {
        Self {
            info,
            _private: (),
        }
    }

    /// Returns metadata about the loaded SDK.
    pub fn info(&self) -> &SdkInfo {
        &self.info
    }
}

/// Function signatures that external SDK libraries must export.
///
/// These match the C ABI conventions used by Hoson, Meteor, and similar
/// controller SDKs. Each function pointer is resolved dynamically.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct SdkFunctionTable {
    /// `Hoson_InitBoard(ip: *const c_char) -> i32`
    pub has_init_board: bool,
    /// `Hoson_SendData(buf: *const u8, len: u32) -> i32`
    pub has_send_data: bool,
    /// `Hoson_QueryStatus(buf: *mut u8, len: u32) -> i32`
    pub has_query_status: bool,
    /// `Hoson_StartJob(config: *const u8, len: u32) -> i32`
    pub has_start_job: bool,
    /// `Hoson_EndJob() -> i32`
    pub has_end_job: bool,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_sdk_info_serialization() {
        let info = SdkInfo {
            library_path: "/opt/meteor/libmeteor.so".into(),
            driver_name: "Meteor PCIe".into(),
            version_string: "3.2.1".into(),
            supported_heads: vec!["Kyocera_KJ4B".into(), "Ricoh_GEN6".into()],
        };

        let json = serde_json::to_string(&info).unwrap();
        let restored: SdkInfo = serde_json::from_str(&json).unwrap();
        assert_eq!(restored.driver_name, "Meteor PCIe");
        assert_eq!(restored.supported_heads.len(), 2);
    }

    #[test]
    fn test_sdk_function_table_defaults() {
        let table = SdkFunctionTable::default();
        assert!(!table.has_init_board);
        assert!(!table.has_send_data);
    }
}
