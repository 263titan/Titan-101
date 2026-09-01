pub mod calibrate;
pub mod closed_loop;
pub mod contour;
pub mod core;
pub mod detect;
pub mod hal;
pub mod homography;
pub mod inline_camera;
pub mod interface;
pub mod mark_profiles;
pub mod pipeline;
pub mod profile_optimizer;
pub mod psf_deconvolution;
pub mod registration;
pub mod resolution_matrix;
pub mod underwhite_choke;
pub mod vision_decomposition;
pub mod types;

pub use calibrate::{distort_point, estimate_radial_distortion, undistort_point};
pub use contour::{
    contour_perimeter, shoelace_area, simplify_rdp, sobel_edge_magnitude, trace_contours,
};
pub use detect::detect_marks;
pub use hal::{
    CarriageCameraHardware, FramePayload, LaserReading, LensDistortion, MobileSyncStreamSocket,
    OpticalLaserProbe, RegistrationSensor, SensorTelemetry, SensorType,
};
pub use homography::{
    apply_affine, apply_homography, compute_affine, compute_homography, reprojection_error,
};
pub use inline_camera::*;
pub use interface::{
    CameraFrame, DetectionStats, PixelFormat, RegistrationMarkProcessor, ToolpathOffset,
    VisionError, VisionProcessor,
};
pub use mark_profiles::{DetectedFeature, MarkProfileType, TargetGeometry};
pub use pipeline::{
    BarcodeData, CommandType, CutJob, CutJobMetadata, CutPath, ExecutionChainManager,
    MarginBarcodeDecoder, RegistrationResult, ToolpathCommand, generate_toolpath,
    interpolate_continuous_transform,
};
pub use psf_deconvolution::{
    AberrationModel, NollMode, PupilFunction, RichardsonLucyDeconv, zernike_wavefront,
};
pub use profile_optimizer::{
    ClipMode, DEFAULT_TAC_THRESHOLD, DetectedArtworkFeature, ProfileOptimizer, RenderPlan,
    ScreenMode,
};
pub use underwhite_choke::{
    ChokeConfig, UnderwhiteChokeEngine, UnderwhiteResult, presence_mask,
};
pub use vision_decomposition::{
    BandingRisk, CpuSemanticClassifier, DecompositionConfig, DecompositionResult, FineFeature,
    OnnxVisionInference, SemanticZone, VisionDecomposer, ZoneKind,
};
pub use resolution_matrix::*;
pub use registration::Point2D;
pub use registration::{
    AffineTransform2D, RegistrationPipeline, RegistrationSolver, ThreadedRegistrationPipeline,
};
pub use types::*;

pub const fn version() -> &'static str {
    env!("CARGO_PKG_VERSION")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::homography::reprojection_error;

    #[test]
    fn version_not_empty() {
        assert!(!version().is_empty());
    }

    #[test]
    fn alignment_roundtrip() {
        let src = vec![
            Point::new(10.0, 10.0),
            Point::new(100.0, 10.0),
            Point::new(100.0, 100.0),
            Point::new(10.0, 100.0),
        ];
        let dst = vec![
            Point::new(12.0, 12.0),
            Point::new(102.0, 11.0),
            Point::new(101.0, 101.0),
            Point::new(11.0, 99.0),
        ];
        let h = compute_homography(&src, &dst).unwrap();
        let err = reprojection_error(&src, &dst, &h);
        assert!(err < 0.01, "alignment error: {err}");
    }

    #[test]
    fn image_buffer_roundtrip() {
        let img = ImageBuffer::new(3, 2, vec![10, 20, 30, 40, 50, 60]);
        assert_eq!(img.get(0, 0), 10);
        assert_eq!(img.get(2, 0), 30);
        assert_eq!(img.get(0, 1), 40);
        assert_eq!(img.get(2, 1), 60);
    }
}
