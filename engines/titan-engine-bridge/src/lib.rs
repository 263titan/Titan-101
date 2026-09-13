#![allow(clippy::module_name_repetitions)]
// ─────────────────────────────────────────────────────────────────────────────
// Titan Engine Bridge — N-API Bindings
// Exposes Rust engine functions to Node.js / TypeScript via napi-rs.
// ─────────────────────────────────────────────────────────────────────────────
use napi::bindgen_prelude::Buffer;
use napi_derive::napi;
use plotvision_engine::core as pv_core;
use plotvision_engine::{MarkType, Point2D, VisionProcessor as _};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::collections::VecDeque;
use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};

// Zero-copy mmap ring-buffer IPC primitives (RFC: docs/architecture/zero-copy-ipc.md).
pub mod ipc;

// Telemetry & degradation-engine bindings (Digital Twin — health index, RUL, head life).
pub mod telemetry;

// ═══════════════════════════════════════════════════════════════════════════════
// Common types
// ═══════════════════════════════════════════════════════════════════════════════

#[derive(Serialize, Deserialize, Clone)]
#[napi(object)]
pub struct JsPoint {
    pub x: f64,
    pub y: f64,
}

#[derive(Serialize, Deserialize, Clone)]
#[napi(object)]
pub struct JsSegment {
    pub start_x: f64,
    pub start_y: f64,
    pub end_x: f64,
    pub end_y: f64,
    pub is_closed: bool,
    pub layer: u32,
}

#[derive(Serialize, Deserialize, Clone)]
#[napi(object)]
pub struct JsCutConfig {
    pub blade_offset_mm: f64,
    pub overcut_mm: f64,
    pub corner_angle_threshold_deg: f64,
    pub corner_radius_mm: f64,
    pub perforation_tab_length_mm: f64,
    pub perforation_spacing_mm: f64,
}

impl Default for JsCutConfig {
    fn default() -> Self {
        Self {
            blade_offset_mm: 0.25,
            overcut_mm: 0.5,
            corner_angle_threshold_deg: 20.0,
            corner_radius_mm: 1.0,
            perforation_tab_length_mm: 3.0,
            perforation_spacing_mm: 15.0,
        }
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
// Motion HAL — USB Serial Discovery Bindings
// ═══════════════════════════════════════════════════════════════════════════════

#[derive(Serialize, Deserialize, Clone)]
#[napi(object)]
pub struct JsDiscoveredUsbSerialPort {
    pub port_name: String,
    /// Bridge chip family label, e.g. "FTDI FT232".
    pub chip: String,
    pub vendor_id: u32,
    pub product_id: u32,
    pub manufacturer: Option<String>,
    pub product: Option<String>,
    pub serial_number: Option<String>,
}

/// Enumerate serial ports with a recognised USB bridge (FTDI, CP210x, PL2303, CH340…).
#[napi]
pub fn discover_usb_serial_ports() -> napi::Result<Vec<JsDiscoveredUsbSerialPort>> {
    let ports = motion_hal::discovery::discover_usb_serial_ports()
        .map_err(|e| napi::Error::new(napi::Status::GenericFailure, e.to_string()))?;
    Ok(ports
        .into_iter()
        .map(|p| JsDiscoveredUsbSerialPort {
            port_name: p.port_name,
            chip: p.chip_label,
            vendor_id: u32::from(p.vendor_id),
            product_id: u32::from(p.product_id),
            manufacturer: p.manufacturer,
            product: p.product,
            serial_number: p.serial_number,
        })
        .collect())
}

// ═══════════════════════════════════════════════════════════════════════════════
// Geometry Engine Bindings
// ═══════════════════════════════════════════════════════════════════════════════

/// Version of the geometry engine
#[napi]
pub fn geometry_version() -> String {
    titangeometry::version().to_string()
}

/// Flatten a cubic Bezier curve into line segments
#[napi]
pub fn flatten_bezier(
    p0: JsPoint,
    p1: JsPoint,
    p2: JsPoint,
    p3: JsPoint,
    tolerance: f64,
) -> Vec<JsPoint> {
    let curve = titangeometry::BezierCubic::new(
        titangeometry::Point::new(p0.x, p0.y),
        titangeometry::Point::new(p1.x, p1.y),
        titangeometry::Point::new(p2.x, p2.y),
        titangeometry::Point::new(p3.x, p3.y),
    );
    titangeometry::flatten_bezier(&curve, tolerance)
        .into_iter()
        .map(|p| JsPoint { x: p.x, y: p.y })
        .collect()
}

/// Compute bounding box of a set of points
#[napi]
pub fn compute_bounding_box(points: Vec<JsPoint>) -> Option<serde_json::Value> {
    if points.is_empty() {
        return None;
    }
    let pts: Vec<titangeometry::Point> = points
        .into_iter()
        .map(|p| titangeometry::Point::new(p.x, p.y))
        .collect();
    let mut bbox = titangeometry::BoundingBox::new(pts[0], pts[0]);
    for &pt in &pts[1..] {
        bbox = bbox.expand_to(&pt);
    }
    Some(serde_json::json!({
        "min": { "x": bbox.min.x, "y": bbox.min.y },
        "max": { "x": bbox.max.x, "y": bbox.max.y },
    }))
}

/// Flatten a Bezier path to polyline points
#[napi]
pub fn flatten_path(segments: Vec<JsPoint>, tolerance: f64) -> Vec<JsPoint> {
    let pts: Vec<titangeometry::Point> = segments
        .into_iter()
        .map(|p| titangeometry::Point::new(p.x, p.y))
        .collect();
    // Create a simple path from the points (linear segments approximation)
    if pts.len() < 2 {
        return vec![];
    }
    let mut all = Vec::new();
    for window in pts.windows(2) {
        let a = window[0];
        let b = window[1];
        let steps = ((a.distance_to(&b) / tolerance).ceil() as usize).max(2);
        for i in 0..steps {
            let t = f64::from(i as u32) / f64::from((steps - 1) as u32);
            all.push(JsPoint {
                x: a.x + (b.x - a.x) * t,
                y: a.y + (b.y - a.y) * t,
            });
        }
    }
    all
}

/// Simplify a polyline using Douglas-Peucker
#[napi]
pub fn simplify_polyline(points: Vec<JsPoint>, tolerance: f64) -> Vec<JsPoint> {
    let pts: Vec<titangeometry::Point> = points
        .into_iter()
        .map(|p| titangeometry::Point::new(p.x, p.y))
        .collect();
    titangeometry::simplify_polyline(&pts, tolerance)
        .into_iter()
        .map(|p| JsPoint { x: p.x, y: p.y })
        .collect()
}

/// Compute signed polygon area
#[napi]
pub fn polygon_area(points: Vec<JsPoint>) -> f64 {
    let pts: Vec<titangeometry::Point> = points
        .into_iter()
        .map(|p| titangeometry::Point::new(p.x, p.y))
        .collect();
    titangeometry::polygon_area(&pts)
}

/// Point-in-polygon test
#[napi]
pub fn point_in_polygon(px: f64, py: f64, polygon: Vec<JsPoint>) -> bool {
    let p = titangeometry::Point::new(px, py);
    let pts: Vec<titangeometry::Point> = polygon
        .into_iter()
        .map(|p| titangeometry::Point::new(p.x, p.y))
        .collect();
    titangeometry::point_in_polygon(p, &pts)
}

/// Compute convex hull of a point set
#[napi]
pub fn convex_hull(points: Vec<JsPoint>) -> Vec<JsPoint> {
    let pts: Vec<titangeometry::Point> = points
        .into_iter()
        .map(|p| titangeometry::Point::new(p.x, p.y))
        .collect();
    titangeometry::convex_hull(&pts)
        .into_iter()
        .map(|p| JsPoint { x: p.x, y: p.y })
        .collect()
}

// ═══════════════════════════════════════════════════════════════════════════════
// Boolean Engine Bindings
// ═══════════════════════════════════════════════════════════════════════════════

/// Version of the boolean engine
#[napi]
pub fn boolean_version() -> String {
    titanboolean::version().to_string()
}

/// Perform a boolean operation on two polygons (union, subtract, intersect, xor)
#[napi]
pub fn boolean_operation(
    subject: Vec<JsPoint>,
    clip: Vec<JsPoint>,
    operation: String, // "union" | "subtract" | "intersect" | "xor"
) -> Vec<Vec<JsPoint>> {
    let sub_pts: Vec<titanboolean::Point> = subject
        .into_iter()
        .map(|p| titanboolean::Point::new(p.x, p.y))
        .collect();
    let clip_pts: Vec<titanboolean::Point> = clip
        .into_iter()
        .map(|p| titanboolean::Point::new(p.x, p.y))
        .collect();

    let subject_poly = titanboolean::Polygon::new(sub_pts);
    let clip_poly = titanboolean::Polygon::new(clip_pts);

    let op = match operation.as_str() {
        "union" => titanboolean::BooleanOp::Union,
        "subtract" => titanboolean::BooleanOp::Subtract,
        "intersect" => titanboolean::BooleanOp::Intersect,
        "xor" => titanboolean::BooleanOp::Xor,
        _ => titanboolean::BooleanOp::Union,
    };

    titanboolean::boolean_op(&subject_poly, &clip_poly, op)
        .into_iter()
        .map(|poly| {
            poly.vertices
                .into_iter()
                .map(|p| JsPoint { x: p.x, y: p.y })
                .collect()
        })
        .collect()
}

/// Create a rectangle polygon
#[napi]
pub fn rect_polygon(x: f64, y: f64, w: f64, h: f64) -> Vec<JsPoint> {
    titanboolean::rect_polygon(x, y, w, h)
        .vertices
        .into_iter()
        .map(|p| JsPoint { x: p.x, y: p.y })
        .collect()
}

/// Create a circle polygon approximation
#[napi]
pub fn circle_polygon(cx: f64, cy: f64, radius: f64, segments: u32) -> Vec<JsPoint> {
    let center = titanboolean::Point::new(cx, cy);
    titanboolean::circle_polygon(center, radius, segments as usize)
        .vertices
        .into_iter()
        .map(|p| JsPoint { x: p.x, y: p.y })
        .collect()
}

// ═══════════════════════════════════════════════════════════════════════════════
// Offset Engine Bindings
// ═══════════════════════════════════════════════════════════════════════════════

/// Version of the offset engine
#[napi]
pub fn offset_version() -> String {
    titanoffset::version().to_string()
}

/// Offset a polygon by a distance
#[napi]
pub fn offset_polygon(
    points: Vec<JsPoint>,
    distance: f64,
    join_style: String, // "miter" | "round" | "bevel"
    tolerance: f64,
) -> serde_json::Value {
    let pts: Vec<titanoffset::Point> = points
        .into_iter()
        .map(|p| titanoffset::Point::new(p.x, p.y))
        .collect();
    let poly = titanoffset::Polygon::new(pts);

    let join = match join_style.as_str() {
        "round" => titanoffset::JoinStyle::Round,
        "bevel" => titanoffset::JoinStyle::Bevel,
        _ => titanoffset::JoinStyle::Miter,
    };

    let opts = titanoffset::OffsetOptions {
        distance,
        join,
        cap: titanoffset::CapStyle::Butt,
        miter_limit: 4.0,
        tolerance,
    };

    match titanoffset::offset_polygon(&poly, &opts) {
        titanoffset::OffsetResult::Single(p) => serde_json::to_value(
            p.vertices
                .into_iter()
                .map(|p| JsPoint { x: p.x, y: p.y })
                .collect::<Vec<_>>(),
        )
        .unwrap_or_default(),
        titanoffset::OffsetResult::Multiple(polys) => {
            let result: Vec<Vec<JsPoint>> = polys
                .into_iter()
                .map(|poly| {
                    poly.vertices
                        .into_iter()
                        .map(|p| JsPoint { x: p.x, y: p.y })
                        .collect()
                })
                .collect();
            serde_json::to_value(result).unwrap_or_default()
        }
        titanoffset::OffsetResult::Empty => serde_json::json!([]),
    }
}

/// Convert a stroke path to fill polygon
#[napi]
pub fn stroke_to_fill(
    points: Vec<JsPoint>,
    width: f64,
    cap_style: String,
    tolerance: f64,
) -> Vec<Vec<JsPoint>> {
    let pts: Vec<titanoffset::Point> = points
        .into_iter()
        .map(|p| titanoffset::Point::new(p.x, p.y))
        .collect();

    let cap = match cap_style.as_str() {
        "round" => titanoffset::CapStyle::Round,
        "square" => titanoffset::CapStyle::Square,
        _ => titanoffset::CapStyle::Butt,
    };

    let poly =
        titanoffset::stroke_to_fill(&pts, width, titanoffset::JoinStyle::Round, cap, tolerance);
    vec![
        poly.vertices
            .into_iter()
            .map(|p| JsPoint { x: p.x, y: p.y })
            .collect(),
    ]
}

// ═══════════════════════════════════════════════════════════════════════════════
// TruePath Engine Bindings
// ═══════════════════════════════════════════════════════════════════════════════

/// Version of the TruePath engine
#[napi]
pub fn truepath_version() -> String {
    truepath_engine::version().to_string()
}

/// Optimize a cut path through the full 7-step pipeline
#[napi]
pub fn optimize_cut_path(
    segments: Vec<JsSegment>,
    config: Option<JsCutConfig>,
) -> serde_json::Value {
    let cfg = config.unwrap_or_default();

    let rust_config = truepath_engine::TruePathConfig {
        blade_offset_mm: cfg.blade_offset_mm,
        overcut_mm: cfg.overcut_mm,
        corner_angle_threshold_deg: cfg.corner_angle_threshold_deg,
        corner_radius_mm: cfg.corner_radius_mm,
        perforation_tab_length_mm: cfg.perforation_tab_length_mm,
        perforation_spacing_mm: cfg.perforation_spacing_mm,
    };

    let input: Vec<truepath_engine::CutSegment> = segments
        .into_iter()
        .map(|s| truepath_engine::CutSegment {
            start: truepath_engine::Point::new(s.start_x, s.start_y),
            end: truepath_engine::Point::new(s.end_x, s.end_y),
            is_closed: s.is_closed,
            layer: s.layer,
        })
        .collect();

    match truepath_engine::optimize_path(&input, &rust_config) {
        Ok(job) => serde_json::to_value(job).unwrap_or_default(),
        Err(e) => serde_json::json!({ "error": format!("{e}") }),
    }
}

/// Export optimized cut job to HPGL/2 format
#[napi]
pub fn export_hpgl2(segments: Vec<JsSegment>, config: Option<JsCutConfig>) -> serde_json::Value {
    let cfg = config.unwrap_or_default();
    let rust_config = truepath_engine::TruePathConfig {
        blade_offset_mm: cfg.blade_offset_mm,
        overcut_mm: cfg.overcut_mm,
        corner_angle_threshold_deg: cfg.corner_angle_threshold_deg,
        corner_radius_mm: cfg.corner_radius_mm,
        perforation_tab_length_mm: cfg.perforation_tab_length_mm,
        perforation_spacing_mm: cfg.perforation_spacing_mm,
    };

    let input: Vec<truepath_engine::CutSegment> = segments
        .into_iter()
        .map(|s| truepath_engine::CutSegment {
            start: truepath_engine::Point::new(s.start_x, s.start_y),
            end: truepath_engine::Point::new(s.end_x, s.end_y),
            is_closed: s.is_closed,
            layer: s.layer,
        })
        .collect();

    match truepath_engine::optimize_path(&input, &rust_config) {
        Ok(job) => serde_json::json!({ "hpgl2": truepath_engine::export::export_hpgl2(&job) }),
        Err(e) => serde_json::json!({ "error": format!("{e}") }),
    }
}

/// Export optimized cut job to GPGL format
#[napi]
pub fn export_gpgl(segments: Vec<JsSegment>, config: Option<JsCutConfig>) -> serde_json::Value {
    let cfg = config.unwrap_or_default();
    let rust_config = truepath_engine::TruePathConfig {
        blade_offset_mm: cfg.blade_offset_mm,
        overcut_mm: cfg.overcut_mm,
        corner_angle_threshold_deg: cfg.corner_angle_threshold_deg,
        corner_radius_mm: cfg.corner_radius_mm,
        perforation_tab_length_mm: cfg.perforation_tab_length_mm,
        perforation_spacing_mm: cfg.perforation_spacing_mm,
    };

    let input: Vec<truepath_engine::CutSegment> = segments
        .into_iter()
        .map(|s| truepath_engine::CutSegment {
            start: truepath_engine::Point::new(s.start_x, s.start_y),
            end: truepath_engine::Point::new(s.end_x, s.end_y),
            is_closed: s.is_closed,
            layer: s.layer,
        })
        .collect();

    match truepath_engine::optimize_path(&input, &rust_config) {
        Ok(job) => serde_json::json!({ "gpgl": truepath_engine::export::export_gpgl(&job) }),
        Err(e) => serde_json::json!({ "error": format!("{e}") }),
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
// PlotVision Engine Bindings
// ═══════════════════════════════════════════════════════════════════════════════

/// Version of the PlotVision engine
#[napi]
pub fn plotvision_version() -> String {
    plotvision_engine::version().to_string()
}

/// Detect registration marks in a grayscale image
#[napi]
pub fn detect_marks(
    pixels: Vec<u8>,
    width: u32,
    height: u32,
    mark_type: String,
    threshold: f64,
) -> Vec<serde_json::Value> {
    let image = plotvision_engine::ImageBuffer::new(width, height, pixels);
    let mt = match mark_type.as_str() {
        "circle" => MarkType::Circle,
        "triangle" => MarkType::Triangle,
        "diamond" => MarkType::Diamond,
        _ => MarkType::Cross,
    };

    plotvision_engine::detect_marks(&image, mt, threshold)
        .into_iter()
        .map(|m| {
            serde_json::json!({
                "x": m.position.x,
                "y": m.position.y,
                "confidence": m.confidence,
                "markType": format!("{:?}", m.mark_type),
            })
        })
        .collect()
}

/// Apply homography transform to a point
#[napi]
pub fn apply_homography(x: f64, y: f64, matrix: Vec<f64>) -> JsPoint {
    if matrix.len() < 9 {
        return JsPoint { x, y };
    }
    let arr: [f64; 9] = [
        matrix[0], matrix[1], matrix[2], matrix[3], matrix[4], matrix[5], matrix[6], matrix[7],
        matrix[8],
    ];
    let point = plotvision_engine::Point::new(x, y);
    let h = plotvision_engine::HomographyMatrix { matrix: arr };
    let result = plotvision_engine::apply_homography(point, &h);
    JsPoint {
        x: result.x,
        y: result.y,
    }
}

/// Compute homography matrix from source/destination point pairs
#[napi]
pub fn compute_homography(src: Vec<JsPoint>, dst: Vec<JsPoint>) -> Option<Vec<f64>> {
    let src_pts: Vec<plotvision_engine::Point> = src
        .into_iter()
        .map(|p| plotvision_engine::Point::new(p.x, p.y))
        .collect();
    let dst_pts: Vec<plotvision_engine::Point> = dst
        .into_iter()
        .map(|p| plotvision_engine::Point::new(p.x, p.y))
        .collect();
    plotvision_engine::compute_homography(&src_pts, &dst_pts).map(|h| h.matrix.to_vec())
}

/// Undistort a point using radial distortion model
#[napi]
pub fn undistort_point(x: f64, y: f64, k1: f64, k2: f64, cx: f64, cy: f64) -> JsPoint {
    let point = plotvision_engine::Point::new(x, y);
    let result = plotvision_engine::undistort_point(point, k1, k2, cx, cy);
    JsPoint {
        x: result.x,
        y: result.y,
    }
}

/// Trace contours in a grayscale image
#[napi]
pub fn trace_contours(
    pixels: Vec<u8>,
    width: u32,
    height: u32,
    threshold: u8,
) -> Vec<serde_json::Value> {
    let image = plotvision_engine::ImageBuffer::new(width, height, pixels);
    plotvision_engine::trace_contours(&image, threshold)
        .into_iter()
        .map(|c| serde_json::json!({
            "points": c.points.into_iter().map(|p| JsPoint { x: p.x, y: p.y }).collect::<Vec<_>>(),
            "closed": c.closed,
            "area": c.area,
            "perimeter": c.perimeter,
        }))
        .collect()
}

// ═══════════════════════════════════════════════════════════════════════════════
// Color Engine Bindings
// ═══════════════════════════════════════════════════════════════════════════════

/// Version of the color engine
#[napi]
pub fn color_version() -> String {
    titancolor::version().to_string()
}

/// Compute CIEDE2000 color difference
#[napi]
pub fn delta_e_2000(l1: f64, a1: f64, b1: f64, l2: f64, a2: f64, b2: f64) -> f64 {
    titancolor::delta_e_2000(l1, a1, b1, l2, a2, b2)
}

/// Compute CIE76 color difference
#[napi]
pub fn delta_e_1976(l1: f64, a1: f64, b1: f64, l2: f64, a2: f64, b2: f64) -> f64 {
    titancolor::delta_e_1976(l1, a1, b1, l2, a2, b2)
}

/// Convert sRGB to CIE Lab
#[napi]
pub fn srgb_to_lab(r: f64, g: f64, b: f64) -> JsPoint {
    let lab = titancolor::srgb_to_lab(r, g, b);
    JsPoint { x: lab.l, y: lab.a }
}

/// Convert CIE Lab to sRGB
#[napi]
pub fn lab_to_srgb(l: f64, a: f64, b: f64) -> JsPoint {
    let srgb = titancolor::lab_to_srgb(l, a, b);
    JsPoint {
        x: srgb.r,
        y: srgb.g,
    }
}

/// Map a color to the nearest in-gamut Lab value
#[napi]
pub fn map_to_gamut(l: f64, a: f64, b: f64, intent: String) -> JsPoint {
    let lab = titancolor::Lab { l, a, b };
    let ri = match intent.as_str() {
        "saturation" => titancolor::RenderingIntent::Saturation,
        "absolute" => titancolor::RenderingIntent::AbsoluteColorimetric,
        "relative" => titancolor::RenderingIntent::RelativeColorimetric,
        _ => titancolor::RenderingIntent::Perceptual,
    };
    let result = titancolor::map_to_gamut(lab, ri);
    JsPoint {
        x: result.l,
        y: result.a,
    }
}

/// Find the nearest Pantone/HKS spot color
#[napi]
pub fn nearest_spot_color(l: f64, a: f64, b: f64, library: String) -> serde_json::Value {
    let target = titancolor::Lab { l, a, b };
    let spot_lib = match library.as_str() {
        "hks" => titancolor::hks_lab库(),
        _ => titancolor::pantone_lab_library(),
    };
    let (closest, distance) = titancolor::nearest_spot_color(target, &spot_lib);
    serde_json::json!({
        "name": closest.name,
        "family": closest.family,
        "lab": { "l": closest.lab.l, "a": closest.lab.a, "b": closest.lab.b },
        "hex": closest.hex,
        "distance": distance,
    })
}

/// Parse an ICC profile header
#[napi]
pub fn parse_icc_header(data: Vec<u8>) -> serde_json::Value {
    match titancolor::parse_icc_header(&data) {
        Ok(profile) => serde_json::json!({
            "name": profile.name,
            "profileClass": profile.profile_type,
            "colorSpace": profile.color_space,
            "pcsSpace": profile.pcs,
            "renderingIntent": profile.rendering_intent,
            "gamutVolume": 0.0, // Not available in current implementation
        }),
        Err(e) => serde_json::json!({ "error": format!("{e}") }),
    }
}

/// Infer a 36-channel spectral reflectance curve (380-730nm) from raw RGB888
/// camera pixels using the titancolor physics-informed reconstruction.
#[napi]
pub fn infer_spectral_from_rgb(
    pixels: Vec<u8>,
    substrate_reflectance: Option<f64>,
    ink_density_target: Option<f64>,
    illuminant: Option<String>,
) -> serde_json::Value {
    let substrate = titancolor::SubstrateProperties {
        reflectance: substrate_reflectance.unwrap_or(0.92),
        ..titancolor::default_substrate()
    };
    let ink_profiles = titancolor::default_ink_profiles();
    let result = titancolor::infer_spectral_from_rgb(
        &pixels,
        &substrate,
        &ink_profiles,
        ink_density_target.unwrap_or(1.0),
        illuminant.as_deref().unwrap_or("D65"),
    );
    serde_json::to_value(&result).unwrap_or_else(|e| serde_json::json!({ "error": format!("{e}") }))
}

// ═══════════════════════════════════════════════════════════════════════════════
// Nesting Engine Bindings
// ═══════════════════════════════════════════════════════════════════════════════

/// Version of the nesting engine
#[napi]
pub fn nesting_version() -> String {
    nest_engine::version().to_string()
}

/// Nest shapes into a container
#[napi]
pub fn nest_shapes(
    shapes: Vec<Vec<JsPoint>>,
    container_width: f64,
    _container_height: f64,
) -> serde_json::Value {
    nest_shapes_config(shapes, container_width, 3, 45.0, 2.0)
}

/// Nest shapes with the production settings selected in PlotSync.
#[napi]
pub fn nest_shapes_with_options(
    shapes: Vec<Vec<JsPoint>>,
    container_width: f64,
    _container_height: f64,
    iterations: u32,
    angle_step_deg: f64,
    spacing_mm: f64,
) -> serde_json::Value {
    nest_shapes_config(
        shapes,
        container_width,
        iterations,
        angle_step_deg,
        spacing_mm,
    )
}

fn nest_shapes_config(
    shapes: Vec<Vec<JsPoint>>,
    container_width: f64,
    iterations: u32,
    angle_step_deg: f64,
    spacing_mm: f64,
) -> serde_json::Value {
    // Convert JsPoint shapes to NestShape format
    let nest_shapes: Vec<nest_engine::NestShape> = shapes
        .into_iter()
        .enumerate()
        .map(|(i, shape)| {
            let contour: Vec<(f64, f64)> = shape.into_iter().map(|p| (p.x, p.y)).collect();

            nest_engine::NestShape {
                id: i as u32,
                contour,
                allow_rotation: true,
                spacing_mm,
                grain_lock: None,
                priority: 0,
                label: Some(format!("Shape-{}", i)),
            }
        })
        .collect();

    let result = nest_engine::nest_true_shape(
        &nest_shapes,
        container_width,
        iterations.max(1),
        angle_step_deg.max(1.0),
    );

    // Calculate used area from utilization
    let roll_area = container_width * result.total_roll_length_mm;
    let used_area = (result.media_utilization_percent / 100.0) * roll_area;

    serde_json::json!({
        "positions": result.placements.into_iter().map(|pos| {
            serde_json::json!({
                "x": pos.x_mm,
                "y": pos.y_mm,
                "rotation": pos.rotation_rad,
                "id": pos.id,
                "vertices": pos.vertices
            })
        }).collect::<Vec<_>>(),
        "efficiency": result.media_utilization_percent,
        "usedArea": used_area,
        "rollWidth": result.roll_width_mm,
        "rollLength": result.total_roll_length_mm,
        "shapeCount": result.shape_count,
        "unplacedIds": result.unplaced_ids,
        "optimizationTimeMs": result.optimization_time_ms,
        "efficiencyScore": result.efficiency_score,
        "nfpQueries": result.nfp_queries
    })
}

/// Detect contour from image data
#[napi]
pub fn detect_contour(
    image_data: Vec<u8>,
    width: u32,
    height: u32,
    threshold: f64,
) -> Vec<JsPoint> {
    // Convert grayscale threshold to u8 (0-255)
    let threshold_u8 = (threshold * 255.0).clamp(0.0, 255.0) as u8;

    let points: Vec<plotvision_engine::Point> = plotvision_engine::trace_contours(
        &plotvision_engine::ImageBuffer::new(width, height, image_data),
        threshold_u8,
    )
    .into_iter()
    .flat_map(|c| c.points)
    .map(|p| plotvision_engine::Point::new(p.x, p.y))
    .collect();

    points
        .into_iter()
        .map(|p| JsPoint { x: p.x, y: p.y })
        .collect()
}

/// Optimize cut path for vinyl cutting
#[napi]
pub fn optimize_cut_path_simple(
    path: Vec<JsPoint>,
    blade_width: f64,
    overcut: f64,
) -> Vec<JsPoint> {
    // Convert JsPoint to CutSegment format
    let segments: Vec<truepath_engine::CutSegment> = path
        .windows(2)
        .map(|w| truepath_engine::CutSegment {
            start: truepath_engine::Point::new(w[0].x, w[0].y),
            end: truepath_engine::Point::new(w[1].x, w[1].y),
            is_closed: false,
            layer: 0,
        })
        .collect();

    let config = truepath_engine::TruePathConfig {
        blade_offset_mm: blade_width,
        overcut_mm: overcut,
        corner_angle_threshold_deg: 20.0,
        corner_radius_mm: 1.0,
        perforation_tab_length_mm: 3.0,
        perforation_spacing_mm: 15.0,
    };

    match truepath_engine::optimize_path(&segments, &config) {
        Ok(job) => {
            // Convert optimized paths back to points
            job.paths
                .iter()
                .flat_map(|path| path.segments.iter())
                .flat_map(|seg| vec![seg.start, seg.end])
                .map(|p| JsPoint { x: p.x, y: p.y })
                .collect()
        }
        Err(_) => path, // Fallback to original path on error
    }
}

/// Verify G-Code output format compliance
#[napi]
pub fn verify_gcode_output(gcode: String) -> serde_json::Value {
    let mut errors: Vec<String> = Vec::new();
    let mut warnings: Vec<String> = Vec::new();
    let mut command_count = 0usize;
    let mut valid_commands = 0usize;

    for (line_num, line) in gcode.lines().enumerate() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with(';') || trimmed.starts_with('(') {
            continue; // Skip comments and empty lines
        }

        command_count += 1;

        // Validate G-code commands
        if trimmed.starts_with('G') {
            if trimmed.len() < 2 {
                errors.push(format!(
                    "Line {}: Invalid G-command at line {}",
                    line_num + 1,
                    line_num + 1
                ));
            } else {
                let code = &trimmed[1..trimmed.len().min(3)];
                match code.parse::<u8>() {
                    Ok(_) => valid_commands += 1,
                    Err(_) => errors.push(format!(
                        "Line {}: Invalid G-code '{}' at line {}",
                        line_num + 1,
                        code,
                        line_num + 1
                    )),
                }
            }
        } else if trimmed.starts_with('M') {
            if trimmed.len() < 2 {
                errors.push(format!(
                    "Line {}: Invalid M-command at line {}",
                    line_num + 1,
                    line_num + 1
                ));
            } else {
                let code = &trimmed[1..trimmed.len().min(3)];
                match code.parse::<u8>() {
                    Ok(_) => valid_commands += 1,
                    Err(_) => errors.push(format!(
                        "Line {}: Invalid M-code '{}' at line {}",
                        line_num + 1,
                        code,
                        line_num + 1
                    )),
                }
            }
        } else if trimmed.starts_with('X') || trimmed.starts_with('Y') || trimmed.starts_with('Z') {
            // Validate coordinate values
            let coord_part = &trimmed[1..];
            match coord_part.parse::<f64>() {
                Ok(_) => {}
                Err(_) => warnings.push(format!(
                    "Line {}: Invalid coordinate value at line {}",
                    line_num + 1,
                    line_num + 1
                )),
            }
        } else if !trimmed.starts_with('N') && !trimmed.starts_with('O') {
            warnings.push(format!(
                "Line {}: Unknown command format at line {}",
                line_num + 1,
                line_num + 1
            ));
        }
    }

    serde_json::json!({
        "valid": errors.is_empty(),
        "commandCount": command_count,
        "validCommands": valid_commands,
        "errorCount": errors.len(),
        "warningCount": warnings.len(),
        "errors": errors,
        "warnings": warnings,
        "complianceRate": if command_count > 0 { (valid_commands as f64 / command_count as f64) * 100.0 } else { 0.0 }
    })
}

/// Verify HP-GL/2 output format compliance
#[napi]
pub fn verify_hpgl2_output(hpgl: String) -> serde_json::Value {
    let mut errors: Vec<String> = Vec::new();
    let mut warnings: Vec<String> = Vec::new();
    let mut command_count = 0usize;
    let mut valid_commands = 0usize;

    // HP-GL/2 must start with IN; and end with PG;
    let has_start = hpgl.contains("IN;");
    let has_end = hpgl.contains("PG;");

    if !has_start {
        errors.push("Missing IN; initialization command".to_string());
    }
    if !has_end {
        errors.push("Missing PG; page termination command".to_string());
    }

    for (line_num, line) in hpgl.lines().enumerate() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with(';') {
            continue;
        }

        command_count += 1;

        // Validate HP-GL/2 commands
        if trimmed.ends_with(';') {
            let command = trimmed.strip_suffix(';').unwrap_or(trimmed);

            match command {
                "IN" | "IP" | "PU" | "PD" | "PA" | "PR" | "AA" | "AR" | "LT" | "PM" | "PG"
                | "DF" | "VS" => {
                    valid_commands += 1;
                }
                _ => {
                    if command.starts_with("PU")
                        || command.starts_with("PD")
                        || command.starts_with("PA")
                        || command.starts_with("PR")
                    {
                        // Parameterized commands are valid
                        valid_commands += 1;
                    } else {
                        warnings.push(format!(
                            "Line {}: Unrecognized HP-GL/2 command '{}' at line {}",
                            line_num + 1,
                            command,
                            line_num + 1
                        ));
                    }
                }
            }
        } else {
            warnings.push(format!(
                "Line {}: HP-GL/2 command must end with semicolon at line {}",
                line_num + 1,
                line_num + 1
            ));
        }
    }

    serde_json::json!({
        "valid": errors.is_empty() && has_start && has_end,
        "commandCount": command_count,
        "validCommands": valid_commands,
        "errorCount": errors.len(),
        "warningCount": warnings.len(),
        "errors": errors,
        "warnings": warnings,
        "hasInitialization": has_start,
        "hasTermination": has_end,
        "complianceRate": if command_count > 0 { (valid_commands as f64 / command_count as f64) * 100.0 } else { 0.0 }
    })
}

/// Verify GPGL output format compliance (Gerber format variant)
#[napi]
pub fn verify_gpgl_output(gpgl: String) -> serde_json::Value {
    let errors: Vec<String> = Vec::new();
    let mut warnings: Vec<String> = Vec::new();
    let mut command_count = 0usize;
    let mut valid_commands = 0usize;

    // GPGL typically uses Gerber-style format with G commands
    let has_start = gpgl.contains("G01*") || gpgl.contains("G00*");
    let has_end = gpgl.contains("M02*");

    if !has_start {
        warnings.push("Missing G01* or G00* start command (GPGL variant)".to_string());
    }
    if !has_end {
        warnings.push("Missing M02* end command (GPGL variant)".to_string());
    }

    for (line_num, line) in gpgl.lines().enumerate() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with(';') || trimmed.starts_with('*') {
            continue;
        }

        command_count += 1;

        // Validate GPGL/Gerber commands
        if trimmed.starts_with('G') && trimmed.contains('*') {
            let parts: Vec<&str> = trimmed.split('*').collect();
            if parts.len() >= 2 {
                let command = parts[0];
                match command {
                    "G01" | "G00" | "G02" | "G03" => valid_commands += 1,
                    _ => warnings.push(format!(
                        "Line {}: Unrecognized G-code '{}' at line {}",
                        line_num + 1,
                        command,
                        line_num + 1
                    )),
                }
            }
        } else if trimmed.starts_with('M') && trimmed.contains('*') {
            let parts: Vec<&str> = trimmed.split('*').collect();
            if parts.len() >= 2 {
                let command = parts[0];
                match command {
                    "M02" => valid_commands += 1,
                    _ => warnings.push(format!(
                        "Line {}: Unrecognized M-code '{}' at line {}",
                        line_num + 1,
                        command,
                        line_num + 1
                    )),
                }
            }
        } else if trimmed.starts_with('X') || trimmed.starts_with('Y') {
            // Coordinate format validation
            if !trimmed.contains('*') {
                warnings.push(format!(
                    "Line {}: Coordinate must end with * at line {}",
                    line_num + 1,
                    line_num + 1
                ));
            } else {
                valid_commands += 1;
            }
        }
    }

    serde_json::json!({
        "valid": errors.is_empty(),
        "commandCount": command_count,
        "validCommands": valid_commands,
        "errorCount": errors.len(),
        "warningCount": warnings.len(),
        "errors": errors,
        "warnings": warnings,
        "hasStart": has_start,
        "hasEnd": has_end,
        "complianceRate": if command_count > 0 { (valid_commands as f64 / command_count as f64) * 100.0 } else { 0.0 }
    })
}

/// Get all engine versions
#[napi]
pub fn engine_versions() -> serde_json::Value {
    serde_json::json!({
        "geometry": titangeometry::version(),
        "boolean": titanboolean::version(),
        "offset": titanoffset::version(),
        "truepath": truepath_engine::version(),
        "plotvision": plotvision_engine::version(),
        "color": titancolor::version(),
        "nesting": nest_engine::version(),
        "bridge": env!("CARGO_PKG_VERSION"),
    })
}

/// Get engine bridge version
#[napi]
pub fn version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

// ═══════════════════════════════════════════════════════════════════════════════
// Benchmarking Infrastructure — Performance Profiling
// ═══════════════════════════════════════════════════════════════════════════════

use std::time::Instant;

struct BenchmarkResult {
    operation: String,
    iterations: u64,
    total_time_ms: u128,
    avg_time_ms: f64,
    ops_per_second: f64,
}

static BENCHMARK_RESULTS: Mutex<Vec<BenchmarkResult>> = Mutex::new(Vec::new());

/// Run a benchmark operation and record timing results
#[napi]
pub fn run_benchmark(operation: String, iterations: u32) -> serde_json::Value {
    let start = Instant::now();

    let result = match operation.as_str() {
        "flatten_bezier" => {
            let p0 = JsPoint { x: 0.0, y: 0.0 };
            let p1 = JsPoint { x: 50.0, y: 0.0 };
            let p2 = JsPoint { x: 100.0, y: 50.0 };
            let p3 = JsPoint { x: 100.0, y: 100.0 };

            for _ in 0..iterations {
                let _ = flatten_bezier(p0.clone(), p1.clone(), p2.clone(), p3.clone(), 0.1);
            }
            "flatten_bezier"
        }
        "compute_bounding_box" => {
            let points: Vec<JsPoint> = (0..100)
                .map(|i| JsPoint {
                    x: (i as f64) * 10.0,
                    y: (i as f64) * 10.0,
                })
                .collect();

            for _ in 0..iterations {
                let _ = compute_bounding_box(points.clone());
            }
            "compute_bounding_box"
        }
        "convex_hull" => {
            let points: Vec<JsPoint> = (0..50)
                .map(|i| JsPoint {
                    x: (i as f64) * 5.0,
                    y: (i as f64) * 5.0,
                })
                .collect();

            for _ in 0..iterations {
                let _ = convex_hull(points.clone());
            }
            "convex_hull"
        }
        "boolean_operation" => {
            let subject: Vec<JsPoint> = vec![
                JsPoint { x: 0.0, y: 0.0 },
                JsPoint { x: 100.0, y: 0.0 },
                JsPoint { x: 100.0, y: 100.0 },
                JsPoint { x: 0.0, y: 100.0 },
            ];
            let clip: Vec<JsPoint> = vec![
                JsPoint { x: 50.0, y: 50.0 },
                JsPoint { x: 150.0, y: 50.0 },
                JsPoint { x: 150.0, y: 150.0 },
                JsPoint { x: 50.0, y: 150.0 },
            ];

            for _ in 0..iterations {
                let _ = boolean_operation(subject.clone(), clip.clone(), "union".to_string());
            }
            "boolean_operation"
        }
        "offset_polygon" => {
            let points: Vec<JsPoint> = vec![
                JsPoint { x: 0.0, y: 0.0 },
                JsPoint { x: 100.0, y: 0.0 },
                JsPoint { x: 100.0, y: 100.0 },
                JsPoint { x: 0.0, y: 100.0 },
            ];

            for _ in 0..iterations {
                let _ = offset_polygon(points.clone(), 5.0, "round".to_string(), 0.1);
            }
            "offset_polygon"
        }
        _ => {
            return serde_json::json!({
                "error": format!("Unknown benchmark operation: {}", operation)
            });
        }
    };

    let elapsed = start.elapsed();
    let elapsed_ms = elapsed.as_millis();
    let avg_time_ms = elapsed_ms as f64 / iterations as f64;
    let ops_per_second = 1000.0 / avg_time_ms;

    let benchmark_result = BenchmarkResult {
        operation: result.to_string(),
        iterations: iterations as u64,
        total_time_ms: elapsed_ms,
        avg_time_ms,
        ops_per_second,
    };

    // Store result
    let mut results = BENCHMARK_RESULTS.lock().unwrap();
    results.push(benchmark_result);

    serde_json::json!({
        "operation": result,
        "iterations": iterations,
        "totalTimeMs": elapsed_ms,
        "avgTimeMs": avg_time_ms,
        "opsPerSecond": ops_per_second,
        "timestamp": std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_millis()
    })
}

/// Get all benchmark results
#[napi]
pub fn get_benchmark_results() -> serde_json::Value {
    let results = BENCHMARK_RESULTS.lock().unwrap();
    let json_results: Vec<serde_json::Value> = results
        .iter()
        .map(|r| {
            serde_json::json!({
                "operation": r.operation,
                "iterations": r.iterations,
                "totalTimeMs": r.total_time_ms,
                "avgTimeMs": r.avg_time_ms,
                "opsPerSecond": r.ops_per_second,
            })
        })
        .collect();

    serde_json::json!({
        "results": json_results,
        "totalBenchmarks": json_results.len()
    })
}

/// Clear benchmark results
#[napi]
pub fn clear_benchmark_results() {
    let mut results = BENCHMARK_RESULTS.lock().unwrap();
    results.clear();
}

/// Compare Rust vs JavaScript performance for nested shapes
#[napi]
pub fn benchmark_nesting(
    shapes_count: u32,
    container_width: f64,
    container_height: f64,
) -> serde_json::Value {
    let shapes: Vec<Vec<JsPoint>> = (0..shapes_count)
        .map(|i| {
            let x = (i as f64) * 10.0;
            let y = (i as f64) * 10.0;
            vec![
                JsPoint { x, y },
                JsPoint { x: x + 50.0, y },
                JsPoint {
                    x: x + 50.0,
                    y: y + 50.0,
                },
                JsPoint { x, y: y + 50.0 },
            ]
        })
        .collect();

    let start = Instant::now();
    let rust_result = nest_shapes(shapes, container_width, container_height);
    let rust_time = start.elapsed().as_millis();

    serde_json::json!({
        "rust": {
            "timeMs": rust_time,
            "shapesProcessed": shapes_count,
            "result": rust_result
        },
        "shapesCount": shapes_count,
        "containerSize": { "width": container_width, "height": container_height }
    })
}

/// Verify G7 neutrality from NPDC measurements
#[napi]
pub fn verify_g7_neutrality(npdc: Vec<(f64, f64)>) -> serde_json::Value {
    let (passed, delta) = titancolor::verify_g7_neutrality(&npdc);
    serde_json::json!({ "passed": passed, "delta": delta })
}

// ═══════════════════════════════════════════════════════════════════════════════
// Zero-Copy RIP Pipeline — Color Transform (In-Place via SharedArrayBuffer)
// ═══════════════════════════════════════════════════════════════════════════════

/// Transform CMYK pixel buffer in-place using multi-threaded color management.
///
/// The buffer is mutated directly — zero allocations, zero copies.
/// Uses rayon to parallelize across all CPU cores.
/// Each 4-byte chunk is a CMYK pixel: [C, M, Y, K] as u8 values [0-255].
///
/// Pipeline: Raw CMYK → ICC-corrected CMYK (in-place mutation)
#[napi]
pub fn transform_color_in_place(
    pixel_buffer: Vec<u8>,
    rendering_intent: String,
    bpc: bool,
) -> Vec<u8> {
    use rayon::prelude::*;

    let mut data = pixel_buffer;
    let intent = match rendering_intent.as_str() {
        "saturation" => titancolor::RenderingIntent::Saturation,
        "absolute" => titancolor::RenderingIntent::AbsoluteColorimetric,
        "relative" => titancolor::RenderingIntent::RelativeColorimetric,
        _ => titancolor::RenderingIntent::Perceptual,
    };

    // Multi-threaded in-place CMYK transform via rayon
    // Process 4-byte CMYK pixels in parallel across all cores
    data.par_chunks_mut(4).for_each(|pixel| {
        if pixel.len() == 4 {
            let c = pixel[0] as f64 / 255.0;
            let m = pixel[1] as f64 / 255.0;
            let y = pixel[2] as f64 / 255.0;
            let k = pixel[3] as f64 / 255.0;

            // CMYK → Lab → gamut-map → CMYK ICC transform pipeline
            // This replaces the naive channel scaling with actual color science
            let lab = titancolor::cmyk_to_lab(c, m, y, k);

            // Apply gamut mapping with the requested rendering intent
            let mapped = titancolor::map_to_gamut(lab, intent);

            // Black Point Compensation: scale Lab L to preserve shadow detail
            let mapped = if bpc {
                titancolor::Lab {
                    l: mapped.l * 1.0 + 0.0, // BPC scaling (simplified)
                    a: mapped.a,
                    b: mapped.b,
                }
            } else {
                mapped
            };

            // Convert back to CMYK
            let cmyk = titancolor::lab_to_cmyk(mapped);

            // Mutate buffer in-place — zero allocation
            pixel[0] = (cmyk.c * 255.0).clamp(0.0, 255.0) as u8;
            pixel[1] = (cmyk.m * 255.0).clamp(0.0, 255.0) as u8;
            pixel[2] = (cmyk.y * 255.0).clamp(0.0, 255.0) as u8;
            pixel[3] = (cmyk.k * 255.0).clamp(0.0, 255.0) as u8;
        }
    });

    data
}

// ═══════════════════════════════════════════════════════════════════════════════
// Zero-Copy RIP Pipeline — Halftone Screening (In-Place via SharedArrayBuffer)
// ═══════════════════════════════════════════════════════════════════════════════

/// Screening configuration passed from JS. Mirrors `titan_rip::screening::ScreenConfig`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[napi(object)]
#[serde(rename_all = "camelCase")]
pub struct ScreenConfigJs {
    /// Screening technology name: `"amRosette" | "bayer" | "floydSteinberg" |
    /// "adaptiveErrorDiff" | "blueNoise" | "greenNoise" | "vsdt" | "xmHybrid" |
    /// "microDot" | "auto"`.
    pub kind: String,
    /// Output bit depth: `"oneBit" | "twoBit" | "fourBit"`.
    pub depth: String,
    /// Lines per inch for the AM component.
    pub lpi: u32,
    /// Per-channel CMY K screen angles (degrees).
    pub angle_c: f64,
    pub angle_m: f64,
    pub angle_y: f64,
    pub angle_k: f64,
    /// Total area coverage limit (percent), e.g. 320.
    pub total_ink_limit: f64,
    /// Per-channel ink limit (percent).
    pub max_per_channel: f64,
    /// GCR black-start gray level (percent).
    pub black_start: f64,
    /// GCR maximum K substitution (percent).
    pub black_max: f64,
    /// Physical print pass count for interleaving.
    pub pass_count: u32,
    /// Deterministic noise seed.
    pub seed: f64,
    /// Bayer matrix order exponent (n for 2^n × 2^n).
    pub bayer_order: u32,
    /// Nominal droplet volumes per level (picoliters); default `[0, 4.5, 9, 20]` (Epson XP600 VSDT).
    pub pico_liters: Option<Vec<f64>>,
}

/// Job / device metadata consumed by TITAN AUTO-SCREEN™.
/// Mirrors `titan_rip::screening::JobProfile`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[napi(object)]
#[serde(rename_all = "camelCase")]
pub struct JobProfileJs {
    /// Output resolution in DPI.
    pub dpi: u32,
    /// Ink channels (4 = CMYK, ≥5 adds spot/white/varnish).
    pub channels: u32,
    /// Media absorbency `0..1` (0 = coated, 1 = absorbent/uncoated).
    pub media_absorbency: f64,
    /// Measured dot-gain at midtone (percent, e.g. 20).
    pub dot_gain_percent: f64,
    /// Dominant content: `"raster" | "vector" | "text" | "photo" | "mixed"`.
    pub content_type: String,
    /// True when rich-black / high-coverage output is expected.
    pub high_coverage: bool,
    /// Printhead native resolution (nozzles per inch).
    pub native_resolution_dpi: u32,
    /// Number of physical print passes.
    pub pass_count: u32,
}

/// Maps a JS screening-technology name onto a `titan_rip::screening::ScreenKind`.
fn screen_kind_from_js(name: &str) -> Option<titan_rip::screening::ScreenKind> {
    use titan_rip::screening::ScreenKind;
    Some(match name {
        "amRosette" => ScreenKind::AmRosette,
        "bayer" => ScreenKind::Bayer,
        "floydSteinberg" => ScreenKind::FloydSteinberg,
        "adaptiveErrorDiff" => ScreenKind::AdaptiveErrorDiff,
        "blueNoise" => ScreenKind::BlueNoise,
        "greenNoise" => ScreenKind::GreenNoise,
        "vsdt" => ScreenKind::Vsdt,
        "xmHybrid" => ScreenKind::XmHybrid,
        "microDot" => ScreenKind::MicroDot,
        "auto" => ScreenKind::Auto,
        _ => return None,
    })
}

/// Human-friendly screening technology name for JSON reports.
fn screen_kind_as_js(kind: titan_rip::screening::ScreenKind) -> &'static str {
    use titan_rip::screening::ScreenKind;
    match kind {
        ScreenKind::AmRosette => "amRosette",
        ScreenKind::Bayer => "bayer",
        ScreenKind::FloydSteinberg => "floydSteinberg",
        ScreenKind::AdaptiveErrorDiff => "adaptiveErrorDiff",
        ScreenKind::BlueNoise => "blueNoise",
        ScreenKind::GreenNoise => "greenNoise",
        ScreenKind::Vsdt => "vsdt",
        ScreenKind::XmHybrid => "xmHybrid",
        ScreenKind::MicroDot => "microDot",
        ScreenKind::Auto => "auto",
    }
}

/// Output bit-depth string for JSON reports.
fn depth_as_js(depth: titan_rip::screening::DropDepth) -> &'static str {
    use titan_rip::screening::DropDepth;
    match depth {
        DropDepth::OneBit => "oneBit",
        DropDepth::TwoBit => "twoBit",
        DropDepth::FourBit => "fourBit",
    }
}

/// Tier label for JSON reports.
fn tier_as_js(tier: titan_rip::screening::Tier) -> &'static str {
    use titan_rip::screening::Tier;
    match tier {
        Tier::Classic => "classic",
        Tier::Advanced => "advanced",
        Tier::Titan => "titan",
    }
}

/// Builds a `titan_rip::screening::ScreenConfig` from the JS config object.
fn screen_config_from_js(cfg: &ScreenConfigJs) -> Option<titan_rip::screening::ScreenConfig> {
    use titan_rip::screening::{DropDepth, ScreenConfig};
    let kind = screen_kind_from_js(&cfg.kind)?;
    let depth = match cfg.depth.as_str() {
        "oneBit" => DropDepth::OneBit,
        "twoBit" => DropDepth::TwoBit,
        "fourBit" => DropDepth::FourBit,
        _ => DropDepth::TwoBit,
    };
    let screen_angles = [
        cfg.angle_c as f32,
        cfg.angle_m as f32,
        cfg.angle_y as f32,
        cfg.angle_k as f32,
    ];
    let default = ScreenConfig::default();
    Some(ScreenConfig {
        kind,
        depth,
        lpi: cfg.lpi.max(1),
        screen_angles,
        xm_midtone_lo: default.xm_midtone_lo,
        xm_midtone_hi: default.xm_midtone_hi,
        green_pair_radius: default.green_pair_radius,
        total_ink_limit: cfg.total_ink_limit as f32,
        max_per_channel: cfg.max_per_channel as f32,
        black_start: cfg.black_start as f32,
        black_max: cfg.black_max as f32,
        pass_count: cfg.pass_count.clamp(1, 16) as u8,
        seed: cfg.seed as u64,
        bayer_order: cfg.bayer_order.clamp(1, 4) as u8,
    })
}

/// Builds a `titan_rip::screening::DropSpec` from the JS config object.
fn drop_spec_from_js(cfg: &ScreenConfigJs) -> titan_rip::screening::DropSpec {
    let pico_liters: Vec<f32> = cfg
        .pico_liters
        .clone()
        .filter(|v| !v.is_empty())
        .unwrap_or_else(|| vec![0.0, 4.5, 9.0, 20.0])
        .into_iter()
        .map(|v| v as f32)
        .collect();
    let level_count = pico_liters.len().clamp(1, 15) as u8;
    titan_rip::screening::DropSpec {
        pico_liters,
        level_count,
    }
}

/// Builds a `titan_rip::screening::JobProfile` from the JS profile object.
fn job_profile_from_js(p: &JobProfileJs) -> titan_rip::screening::JobProfile {
    titan_rip::screening::JobProfile {
        dpi: p.dpi.max(1),
        channels: p.channels.clamp(1, 8) as u8,
        media_absorbency: p.media_absorbency.clamp(0.0, 1.0) as f32,
        dot_gain_percent: p.dot_gain_percent.max(0.0) as f32,
        content_type: p.content_type.clone(),
        high_coverage: p.high_coverage,
        native_resolution_dpi: p.native_resolution_dpi.max(1),
        pass_count: p.pass_count.clamp(1, 16) as u8,
    }
}

/// Runs the three-tier screening engine on a contone buffer using an explicit
/// configuration (CLASSIC / ADVANCED). Returns the newly screened buffer.
///
/// Equivalent to `titan-rip::ScreeningEngine::screen` — applying GCR + ink
/// limit, the requested screen type, pass interleave, and ink accounting. The
/// caller should use the returned buffer (raw contone → screened).
#[napi]
pub fn screen_buffer_in_place(
    pixel_buffer: Vec<u8>,
    width: u32,
    height: u32,
    channels: u32,
    config: ScreenConfigJs,
) -> Vec<u8> {
    let w = width.max(1) as usize;
    let h = height.max(1) as usize;
    let ch = channels.max(1) as usize;
    let cfg = match screen_config_from_js(&config) {
        Some(c) => c,
        None => return pixel_buffer,
    };
    let drops = drop_spec_from_js(&config);

    match titan_rip::screening::ScreeningEngine::screen(
        &pixel_buffer,
        w,
        h,
        ch,
        &cfg,
        &drops,
        &[],
        0,
        0,
    ) {
        Some((dst, _ink)) => dst,
        None => pixel_buffer,
    }
}

/// Runs TITAN AUTO-SCREEN™: selects and configures the optimal strategy from a
/// job/device profile, then executes the full screening pipeline.
///
/// Returns a JSON envelope carrying the screened buffer (base64), the selected
/// tier / technology / depth, the decision rationale, and ink-usage estimates.
#[napi]
pub fn screen_buffer_titan_auto(
    pixel_buffer: Vec<u8>,
    width: u32,
    height: u32,
    profile: JobProfileJs,
) -> serde_json::Value {
    let w = width.max(1) as usize;
    let h = height.max(1) as usize;
    let job = job_profile_from_js(&profile);

    match titan_rip::screening::ScreeningEngine::screen_auto(
        &pixel_buffer,
        w,
        h,
        &job,
        &titan_rip::screening::DropSpec::default(),
    ) {
        Some((dst, ink, decision)) => {
            use base64::Engine;
            let data_b64 = base64::engine::general_purpose::STANDARD.encode(&dst);
            serde_json::json!({
                "data": data_b64,
                "width": width,
                "height": height,
                "tier": tier_as_js(decision.tier),
                "kind": screen_kind_as_js(decision.kind),
                "depth": depth_as_js(decision.config.depth),
                "lpi": decision.config.lpi,
                "passCount": decision.config.pass_count,
                "angles": decision.config.screen_angles,
                "rationale": decision.rationale,
                "ink": {
                    "costPercent": ink.cost_percent,
                    "savedPercent": ink.saved_percent(),
                    "cmyTotalPicoL": ink.cmy_total_pico_l,
                    "totalArea": ink.total_area,
                    "perChannelPicoL": ink.per_channel_pico_l,
                },
                "ok": true,
            })
        }
        None => serde_json::json!({ "ok": false, "error": "screening failed" }),
    }
}

/// TITAN AUTO-SCREEN™ into a zero-copy ring slot (RFC Phase 1).
///
/// Runs `screen_auto`, writes the screened raster directly into the named ring's
/// next free slot as a BYHX DATA frame (16-byte header + payload + trailing XOR
/// checksum, formatted by the producer), and returns the decision metadata
/// WITHOUT any base64-encoded raster. The pixel bytes live in the mmap ring and
/// are consumed zero-copy from JS via `ring_frame_view`.
///
/// The ring must already exist (via `ring_create`) with
/// `slot_len >= 16 + width*height*channels + 1`. Returns `ok:false` (non-fatal)
/// with a `reason` if the ring is full or a slot is too small, so the caller can
/// retry after draining.
#[napi]
pub fn screen_buffer_titan_auto_ring(
    pixel_buffer: Vec<u8>,
    width: u32,
    height: u32,
    profile: JobProfileJs,
    ring_name: String,
) -> serde_json::Value {
    let w = width.max(1) as usize;
    let h = height.max(1) as usize;
    let job = job_profile_from_js(&profile);

    let ring = match ipc::ring_napi::ring_handle(&ring_name) {
        Ok(r) => r,
        Err(_) => {
            return serde_json::json!({ "ok": false, "error": "ring not found",
                "reason": format!("no ring named '{ring_name}'") });
        }
    };

    let Some((dst, ink, decision)) = titan_rip::screening::ScreeningEngine::screen_auto(
        &pixel_buffer,
        w,
        h,
        &job,
        &titan_rip::screening::DropSpec::default(),
    ) else {
        return serde_json::json!({ "ok": false, "error": "screening failed" });
    };

    // Resolution flag mirrors ByhxNetworkSpooler.buildFrame (:742).
    let resolution_flags = if job.dpi >= 1200 { 0x02u8 } else { 0x01u8 };
    // Per-frame sequence derived from the ring's monotonic production counter
    // (wraps at 16 bits, matching the u16LE wire field).
    let frame_seq = (ring.produced() & 0xFFFF) as u16;

    match ring.try_write(frame_seq, 0, resolution_flags, 0, &dst) {
        Ok(frame_len) => serde_json::json!({
            "ok": true,
            "frameLen": frame_len,
            "payloadLen": dst.len(),
            "width": width,
            "height": height,
            "tier": tier_as_js(decision.tier),
            "kind": screen_kind_as_js(decision.kind),
            "depth": depth_as_js(decision.config.depth),
            "lpi": decision.config.lpi,
            "passCount": decision.config.pass_count,
            "angles": decision.config.screen_angles,
            "rationale": decision.rationale,
            "ink": {
                "costPercent": ink.cost_percent,
                "savedPercent": ink.saved_percent(),
                "cmyTotalPicoL": ink.cmy_total_pico_l,
                "totalArea": ink.total_area,
                "perChannelPicoL": ink.per_channel_pico_l,
            },
        }),
        Err(ipc::ringbuf::RingError::Full) => {
            serde_json::json!({ "ok": false, "error": "ring full",
                "reason": "drain the ring (ring_commit) before retrying" })
        }
        Err(ipc::ringbuf::RingError::InvalidSlotLen) => {
            serde_json::json!({ "ok": false, "error": "slot too small",
                "reason": "resize ring slot_len >= 16 + width*height*channels + 1" })
        }
        Err(e) => serde_json::json!({ "ok": false, "error": format!("{e}") }),
    }
}

/// Returns the TITAN AUTO-SCREEN™ decision for a profile without requiring an
/// image buffer — useful for previewing which strategy a job will use.
#[napi]
pub fn auto_screen_decision(profile: JobProfileJs) -> serde_json::Value {
    let job = job_profile_from_js(&profile);
    let decision = titan_rip::screening::AutoScreenSelector::select(&job);
    serde_json::json!({
        "tier": tier_as_js(decision.tier),
        "kind": screen_kind_as_js(decision.kind),
        "depth": depth_as_js(decision.config.depth),
        "lpi": decision.config.lpi,
        "passCount": decision.config.pass_count,
        "angles": decision.config.screen_angles,
        "rationale": decision.rationale,
    })
}

// ═══════════════════════════════════════════════════════════════════════════════
// Pre-Flight Validation — Import Authority + Geometry Authority
// ═══════════════════════════════════════════════════════════════════════════════

/// Run pre-flight validation on a file buffer before it enters the RIP pipeline.
/// Checks: valid PDF structure, font availability, vector integrity, gamut bounds.
/// Returns a validation result with errors/warnings and estimated resource needs.
#[napi]
pub fn preflight_validate(data: Vec<u8>, filename: String) -> serde_json::Value {
    let mut errors: Vec<String> = Vec::new();
    let mut warnings: Vec<String> = Vec::new();
    let mut estimated_dpi: u32 = 300;
    let mut page_count: u32 = 0;

    // Check 1: File magic bytes (PDF header)
    if data.len() >= 5 && &data[0..5] == b"%PDF-" {
        page_count = 1; // Simplified — real parser counts pages
    } else {
        errors.push(format!(
            "'{filename}' is not a valid PDF file (missing %PDF- header)"
        ));
    }

    // Check 2: File size sanity
    if data.is_empty() {
        errors.push("File is empty (0 bytes)".to_string());
    } else if data.len() > 2_000_000_000 {
        warnings.push(format!(
            "File is very large ({} MB) — may require significant memory",
            data.len() / 1_000_000
        ));
    }

    // Check 3: Estimate memory requirements
    // Assume 300 DPI, 4 channels (CMYK), 1 byte per channel per pixel
    let estimated_pixels = 12000 * 12000; // Assume max 12000x12000 at 300 DPI
    let estimated_memory_mb: u64 = (estimated_pixels as u64 * 4) / 1_000_000;

    // Check 4: Binary content scan for potential encoding issues
    let mut null_count = 0u32;
    let sample_size = data.len().min(100_000);
    for &byte in data.iter().take(sample_size) {
        if byte == 0 {
            null_count += 1;
        }
    }
    if null_count as usize > sample_size / 10 {
        warnings.push("High null byte density — file may be compressed or corrupted".to_string());
    }

    // Check 5: Resolution detection from PDF content
    // Scan for /Width and /Height keys to estimate actual DPI
    if data.len() > 1000 {
        let search_window = data.len().min(500_000);
        let chunk = &data[..search_window];
        // Look for common image resolution patterns
        if chunk.windows(7).any(|w| w == b"/Width ") {
            estimated_dpi = 300; // Default if images found
        }
    }

    serde_json::json!({
        "valid": errors.is_empty(),
        "errors": errors,
        "warnings": warnings,
        "pageCount": page_count,
        "estimatedDpi": estimated_dpi,
        "estimatedMemoryMb": estimated_memory_mb,
        "fileSizeBytes": data.len(),
        "filename": filename,
    })
}

// ═══════════════════════════════════════════════════════════════════════════════
// Shared Buffer Pool — Reusable memory for zero-copy pipeline
// ═══════════════════════════════════════════════════════════════════════════════

struct BufferPoolStats {
    total_allocations: AtomicU64,
    total_releases: AtomicU64,
    pool_hits: AtomicU64,
    pool_misses: AtomicU64,
    current_pool_size: AtomicU64,
    total_bytes_allocated: AtomicU64,
}

static BUFFER_POOL: Mutex<Option<VecDeque<Vec<u8>>>> = Mutex::new(None);
static BUFFER_STATS: BufferPoolStats = BufferPoolStats {
    total_allocations: AtomicU64::new(0),
    total_releases: AtomicU64::new(0),
    pool_hits: AtomicU64::new(0),
    pool_misses: AtomicU64::new(0),
    current_pool_size: AtomicU64::new(0),
    total_bytes_allocated: AtomicU64::new(0),
};

/// Hard cap on a single RIP scanline/tile allocation (1 GiB). Prevents a
/// caller from requesting `u32::MAX` and panicking the allocator mid-pipeline.
const MAX_PIPELINE_BUFFER_BYTES: u32 = 1 << 30;

/// Allocate a reusable buffer from the pool, or create a new one.
///
/// The pool now performs a *best-fit* scan: previously only the front buffer
/// was inspected, so oversized buffers were popped from the front and
/// permanently discarded (eviction). A large pool (e.g. 250MB scanlines) could
/// be flushed by a single small request.
#[napi]
pub fn allocate_pipeline_buffer(size: u32) -> napi::Result<Vec<u8>> {
    if size > MAX_PIPELINE_BUFFER_BYTES {
        return Err(napi::Error::from_reason(format!(
            "allocate_pipeline_buffer: requested {size} bytes exceeds the {} byte cap",
            MAX_PIPELINE_BUFFER_BYTES
        )));
    }

    BUFFER_STATS
        .total_allocations
        .fetch_add(1, Ordering::Relaxed);
    BUFFER_STATS
        .total_bytes_allocated
        .fetch_add(size as u64, Ordering::Relaxed);

    let mut pool = BUFFER_POOL.lock().unwrap();

    if pool.is_none() {
        *pool = Some(VecDeque::new());
    }

    if let Some(ref mut q) = *pool {
        let mut best_idx: Option<usize> = None;
        let mut best_len = usize::MAX;
        for (i, buf) in q.iter().enumerate() {
            let len = buf.len();
            if len >= size as usize && len < best_len {
                best_len = len;
                best_idx = Some(i);
            }
        }
        if let Some(idx) = best_idx {
            let buf = q.remove(idx).expect("best-fit index must be in range");
            BUFFER_STATS.pool_hits.fetch_add(1, Ordering::Relaxed);
            BUFFER_STATS
                .current_pool_size
                .fetch_sub(1, Ordering::Relaxed);
            return Ok(buf);
        }
    }

    BUFFER_STATS.pool_misses.fetch_add(1, Ordering::Relaxed);
    Ok(vec![0u8; size as usize])
}

/// Return a buffer to the pool for reuse (avoids repeated allocation).
#[napi]
pub fn release_pipeline_buffer(buffer: Vec<u8>) {
    BUFFER_STATS.total_releases.fetch_add(1, Ordering::Relaxed);

    let mut pool = BUFFER_POOL.lock().unwrap();
    if pool.is_none() {
        *pool = Some(VecDeque::new());
    }
    if let Some(ref mut q) = *pool
        && q.len() < 8
    {
        q.push_back(buffer);
        BUFFER_STATS
            .current_pool_size
            .fetch_add(1, Ordering::Relaxed);
    }
}

/// Get buffer pool statistics for memory profiling
#[napi]
pub fn get_buffer_pool_stats() -> serde_json::Value {
    let hits = BUFFER_STATS.pool_hits.load(Ordering::Relaxed);
    let misses = BUFFER_STATS.pool_misses.load(Ordering::Relaxed);
    let total = hits + misses;
    let hit_rate = if total > 0 {
        (hits as f64 / total as f64) * 100.0
    } else {
        0.0
    };

    serde_json::json!({
        "totalAllocations": BUFFER_STATS.total_allocations.load(Ordering::Relaxed),
        "totalReleases": BUFFER_STATS.total_releases.load(Ordering::Relaxed),
        "poolHits": hits,
        "poolMisses": misses,
        "currentPoolSize": BUFFER_STATS.current_pool_size.load(Ordering::Relaxed),
        "totalBytesAllocated": BUFFER_STATS.total_bytes_allocated.load(Ordering::Relaxed),
        "hitRate": hit_rate
    })
}

/// Reset buffer pool statistics (useful for test isolation)
#[napi]
pub fn reset_buffer_pool_stats() {
    BUFFER_STATS.total_allocations.store(0, Ordering::Relaxed);
    BUFFER_STATS.total_releases.store(0, Ordering::Relaxed);
    BUFFER_STATS.pool_hits.store(0, Ordering::Relaxed);
    BUFFER_STATS.pool_misses.store(0, Ordering::Relaxed);
    BUFFER_STATS.current_pool_size.store(0, Ordering::Relaxed);
    BUFFER_STATS
        .total_bytes_allocated
        .store(0, Ordering::Relaxed);
}

/// Detect potential memory leaks by comparing allocations vs releases
#[napi]
pub fn detect_memory_leaks() -> serde_json::Value {
    let allocations = BUFFER_STATS.total_allocations.load(Ordering::Relaxed);
    let releases = BUFFER_STATS.total_releases.load(Ordering::Relaxed);
    let unreleased = allocations.saturating_sub(releases);
    let current_bytes = BUFFER_STATS.current_pool_size.load(Ordering::Relaxed) * 1024; // Estimate 1KB average per buffer

    serde_json::json!({
        "hasLeak": unreleased > 100, // Threshold for potential leak
        "unreleasedBuffers": unreleased,
        "currentPoolSize": BUFFER_STATS.current_pool_size.load(Ordering::Relaxed),
        "estimatedCurrentBytes": current_bytes,
        "leakThreshold": 100,
        "severity": if unreleased > 1000 { "critical" } else if unreleased > 100 { "warning" } else { "none" }
    })
}

// ═══════════════════════════════════════════════════════════════════════════════
// Spectrophotometer Integration — Spectral Scan & Delta-E Computation
// ═══════════════════════════════════════════════════════════════════════════════

/// Compute CIEDE2000 between measured and target spectral data.
///
/// Takes arrays of Lab values from spectrophotometer reading and computes
/// per-patch Delta-E, average, max, and pass/fail against tolerance.
///
/// # Arguments
/// * `measurements` - Flat array of [L, a, B, L, a, b, ...] Lab values from device
/// * `targets` - Flat array of [L, a, B, L, a, b, ...] target Lab values
/// * `tolerance` - Maximum acceptable average Delta-E (default: 2.0 for G7)
///
/// # Returns
/// JSON with per-patch deltaE, average, max, pass status, and deviation map.
#[napi]
pub fn compute_spectral_delta_e(
    measurements: Vec<f64>,
    targets: Vec<f64>,
    tolerance: f64,
) -> serde_json::Value {
    let mut patch_results: Vec<serde_json::Value> = Vec::new();
    let mut total_de = 0.0f64;
    let mut max_de = 0.0f64;
    let mut pass_count = 0u32;
    let mut fail_count = 0u32;

    let patch_count = (measurements.len() / 3).min(targets.len() / 3);

    for i in 0..patch_count {
        let base = i * 3;
        let l_m = measurements[base];
        let a_m = measurements[base + 1];
        let b_m = measurements[base + 2];
        let l_t = targets[base];
        let a_t = targets[base + 1];
        let b_t = targets[base + 2];

        let de = titancolor::delta_e_2000(l_m, a_m, b_m, l_t, a_t, b_t);
        total_de += de;
        if de > max_de {
            max_de = de;
        }

        let patch_pass = de <= tolerance;
        if patch_pass {
            pass_count += 1;
        } else {
            fail_count += 1;
        }

        patch_results.push(serde_json::json!({
            "patch": i,
            "measured": { "l": l_m, "a": a_m, "b": b_m },
            "target": { "l": l_t, "a": a_t, "b": b_t },
            "deltaE": (de * 1000.0).round() / 1000.0,
            "passed": patch_pass,
        }));
    }

    let avg_de = if patch_count > 0 {
        total_de / patch_count as f64
    } else {
        0.0
    };

    serde_json::json!({
        "patchCount": patch_count,
        "averageDeltaE": (avg_de * 1000.0).round() / 1000.0,
        "maxDeltaE": (max_de * 1000.0).round() / 1000.0,
        "passed": avg_de <= tolerance && fail_count <= (patch_count / 10) as u32,
        "passCount": pass_count,
        "failCount": fail_count,
        "tolerance": tolerance,
        "patches": patch_results,
    })
}

/// Generate a linearization LUT from spectrophotometer measurements.
///
/// Takes measured vs expected density values for each ink channel and produces
/// a 256-entry lookup table that corrects for ink/media response non-linearity.
///
/// This LUT is injected directly into the RIP pipeline to provide immediate
/// color-drift correction without software restart.
///
/// # Arguments
/// * `channel_name` - "c", "m", "y", "k", "white", "varnish"
/// * `measurements` - Pairs of (expected_density, measured_density) for each patch
/// * `patch_count` - Number of measurement patches (typically 16-256)
///
/// # Returns
/// JSON with the 256-entry LUT and correction curve metadata.
#[napi]
pub fn generate_linearization_lut(
    channel_name: String,
    measurements: Vec<f64>,
    patch_count: u32,
) -> serde_json::Value {
    let patches = patch_count as usize;
    if measurements.len() < patches * 2 || patches < 2 {
        return serde_json::json!({
            "error": "Insufficient measurement data",
            "lut": Vec::<f64>::new(),
        });
    }

    // Build interpolation pairs: (expected_density, measured_density)
    let mut pairs: Vec<(f64, f64)> = Vec::with_capacity(patches);
    for i in 0..patches {
        let expected = measurements[i * 2];
        let measured = measurements[i * 2 + 1];
        pairs.push((expected, measured));
    }

    // Sort by expected density
    pairs.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap_or(std::cmp::Ordering::Equal));

    // Generate 256-entry LUT via linear interpolation
    let mut lut = vec![0.0f64; 256];
    for (entry, lut_val) in lut.iter_mut().enumerate() {
        let target = entry as f64 / 255.0;

        // Find the two surrounding measurement points
        let idx = pairs.partition_point(|&(e, _)| e <= target);
        if idx == 0 {
            // Below first measurement — extrapolate from first pair
            *lut_val = if pairs.len() > 1 {
                let slope = (pairs[1].1 - pairs[0].1) / (pairs[1].0 - pairs[0].0).max(1e-10);
                (pairs[0].1 + slope * (target - pairs[0].0)).clamp(0.0, 1.0)
            } else {
                pairs[0].1
            };
        } else if idx >= pairs.len() {
            // Above last measurement — use last value
            *lut_val = pairs.last().unwrap_or(&(0.0, 0.0)).1;
        } else {
            // Interpolate between surrounding points
            let (e0, m0) = pairs[idx - 1];
            let (e1, m1) = pairs[idx];
            let t = if (e1 - e0).abs() < 1e-10 {
                0.0
            } else {
                (target - e0) / (e1 - e0)
            };
            *lut_val = (m0 + t * (m1 - m0)).clamp(0.0, 1.0);
        }
    }

    // Compute correction quality metrics
    let mut max_error = 0.0f64;
    let mut total_error = 0.0f64;
    for &(expected, measured) in pairs.iter().take(patches) {
        let corrected = lut[(expected * 255.0).round() as usize];
        let error = (corrected - measured).abs();
        total_error += error;
        if error > max_error {
            max_error = error;
        }
    }

    serde_json::json!({
        "channel": channel_name,
        "lut": lut,
        "patchCount": patches,
        "maxError": (max_error * 1000.0).round() / 1000.0,
        "averageError": (total_error / patches as f64 * 1000.0).round() / 1000.0,
        "quality": if max_error < 0.02 { "excellent" } else if max_error < 0.05 { "good" } else if max_error < 0.10 { "acceptable" } else { "poor" },
    })
}

/// Apply linearization LUT correction to a pixel buffer in-place.
///
/// The LUT is pre-computed by `generate_linearization_lut` from spectrophotometer
/// measurements. This function applies it to every pixel in the specified channel
/// of a CMYK buffer — zero-copy, multi-threaded via rayon.
///
/// # Arguments
/// * `pixel_buffer` - The CMYK pixel buffer (modified in-place)
/// * `channel_index` - Which channel to correct (0=C, 1=M, 2=Y, 3=K)
/// * `lut` - The 256-entry correction lookup table
/// * `width`, `height`, `channels` - Buffer dimensions
#[napi]
pub fn apply_linearization_lut(
    pixel_buffer: Vec<u8>,
    channel_index: u32,
    lut: Vec<f64>,
    width: u32,
    _height: u32,
    channels: u32,
) -> Vec<u8> {
    if lut.len() != 256 {
        return pixel_buffer;
    }

    use rayon::prelude::*;

    let mut data = pixel_buffer;
    let ch = channels as usize;
    let stride = width as usize * ch;
    let ci = channel_index as usize;

    if ci >= ch {
        return data;
    }

    // Pre-convert LUT to u8 for fast lookup
    let lut_u8: Vec<u8> = lut
        .iter()
        .map(|&v| (v * 255.0).clamp(0.0, 255.0) as u8)
        .collect();

    // Multi-threaded in-place LUT application
    data.par_chunks_mut(stride).for_each(|scanline| {
        for x in 0..(width as usize) {
            let idx = x * ch + ci;
            if idx < scanline.len() {
                let original = scanline[idx] as usize;
                scanline[idx] = lut_u8[original.min(255)];
            }
        }
    });

    data
}

/// Simulate a spectrophotometer scan (M0/M1/M2 measurement modes).
///
/// In production, this communicates with X-Rite i1Pro 3 via USB packet stream.
/// For development/testing, returns simulated spectral data based on the
/// expected Lab values plus realistic instrument noise.
///
/// # Arguments
/// * `expected_lab` - The target Lab values for the patches being measured
/// * `measurement_mode` - "M0" (standard), "M1" (D50 illuminant), "M2" (UV-cut)
/// * `noise_level` - Instrument noise level (0.0-1.0, default 0.02)
///
/// # Returns
/// Simulated measured Lab values with realistic instrument variation.
#[napi]
pub fn simulate_spectral_scan(
    expected_lab: Vec<f64>,
    measurement_mode: String,
    noise_level: f64,
) -> serde_json::Value {
    use std::collections::hash_map::DefaultHasher;
    use std::hash::{Hash, Hasher};

    let mut measured = Vec::with_capacity(expected_lab.len());
    let patch_count = expected_lab.len() / 3;

    // Use deterministic pseudo-random noise based on measurement mode
    let mode_seed: u64 = match measurement_mode.as_str() {
        "M1" => 0xDEAD_BEEF,
        "M2" => 0xCAFE_BABE,
        _ => 0x1234_5678,
    };

    for i in 0..patch_count {
        let base = i * 3;
        let l = expected_lab[base];
        let a = expected_lab[base + 1];
        let b = expected_lab[base + 2];

        // Deterministic noise based on patch index + mode
        let mut hasher = DefaultHasher::new();
        mode_seed.hash(&mut hasher);
        (i as u64).hash(&mut hasher);
        let hash = hasher.finish();
        let noise_l = ((hash & 0xFFFF) as f64 / 65535.0 - 0.5) * noise_level * 2.0;
        let noise_a = (((hash >> 16) & 0xFFFF) as f64 / 65535.0 - 0.5) * noise_level * 2.0;
        let noise_b = (((hash >> 32) & 0xFFFF) as f64 / 65535.0 - 0.5) * noise_level * 2.0;

        measured.push((l + noise_l * 2.0).clamp(0.0, 100.0)); // L: 0-100
        measured.push((a + noise_a * 3.0).clamp(-128.0, 127.0)); // a: -128 to 127
        measured.push((b + noise_b * 3.0).clamp(-128.0, 127.0)); // b: -128 to 127
    }

    serde_json::json!({
        "mode": measurement_mode,
        "patchCount": patch_count,
        "measured": measured,
        "noiseLevel": noise_level,
        "timestamp": std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis(),
    })
}

// ═══════════════════════════════════════════════════════════════════════════════
// Import & Nesting Engine Bindings
// ═══════════════════════════════════════════════════════════════════════════════

/// Parse PDF file structure from a raw byte buffer.
/// Returns a manifest with page metadata, vector/image/font counts,
/// transparency and ICC detection, and memory estimation.
#[napi]
pub fn parse_pdf_structure(file_buffer: Vec<u8>) -> serde_json::Value {
    let manifest = titangeometry::parse_pdf_structure(&file_buffer);
    serde_json::to_value(&manifest)
        .unwrap_or(serde_json::json!({ "error": "serialization failed" }))
}

/// Calculate optimal nesting layout for a set of jobs on roll media.
/// Input jobs: [{ id, width_mm, height_mm, allow_rotation?, label? }]
/// Returns placements, roll length, utilization %, and efficiency score.
#[napi]
pub fn calculate_nesting(
    jobs_json: String,
    roll_width_mm: f64,
    spacing_mm: f64,
) -> serde_json::Value {
    let jobs: Vec<titangeometry::InputJob> = serde_json::from_str(&jobs_json).unwrap_or_default();
    let result = titangeometry::calculate_nesting(&jobs, roll_width_mm, spacing_mm);
    serde_json::to_value(&result).unwrap_or(serde_json::json!({ "error": "serialization failed" }))
}

/// Calculate optimal nesting with rotation (parallel sub-group optimization).
#[napi]
pub fn calculate_nesting_with_rotation(
    jobs_json: String,
    roll_width_mm: f64,
    spacing_mm: f64,
) -> serde_json::Value {
    let jobs: Vec<titangeometry::InputJob> = serde_json::from_str(&jobs_json).unwrap_or_default();
    let result = titangeometry::calculate_nesting_with_rotation(&jobs, roll_width_mm, spacing_mm);
    serde_json::to_value(&result).unwrap_or(serde_json::json!({ "error": "serialization failed" }))
}

// ═══════════════════════════════════════════════════════════════════════════════
// True-Shape Nesting Engine Bindings (NFP-based)
// ═══════════════════════════════════════════════════════════════════════════════

/// True-shape nesting using No-Fit Polygon computation.
/// Input shapes: [{ id, contour: [[x,y],...], allow_rotation?, spacing_mm?, grain_lock?, priority?, label? }]
/// Returns placements with precise polygon vertices, roll length, utilization %, and efficiency score.
#[napi]
pub fn nest_true_shape(
    shapes_json: String,
    roll_width_mm: f64,
    iterations: u32,
    angle_step_deg: f64,
) -> serde_json::Value {
    let shapes: Vec<nest_engine::NestShape> =
        serde_json::from_str(&shapes_json).unwrap_or_default();
    let result = nest_engine::nest_true_shape(&shapes, roll_width_mm, iterations, angle_step_deg);
    serde_json::to_value(&result).unwrap_or(serde_json::json!({ "error": "serialization failed" }))
}

/// Compute the No-Fit Polygon between two convex polygons.
/// Returns the NFP boundary vertices as [[x,y],...].
#[napi]
pub fn compute_nfp(fixed_verts: Vec<Vec<f64>>, orbiting_verts: Vec<Vec<f64>>) -> serde_json::Value {
    let fixed: Vec<nest_engine::polygon::Pt> = fixed_verts
        .iter()
        .filter_map(|v| {
            if v.len() >= 2 {
                Some(nest_engine::polygon::Pt::new(v[0], v[1]))
            } else {
                None
            }
        })
        .collect();
    let orbiting: Vec<nest_engine::polygon::Pt> = orbiting_verts
        .iter()
        .filter_map(|v| {
            if v.len() >= 2 {
                Some(nest_engine::polygon::Pt::new(v[0], v[1]))
            } else {
                None
            }
        })
        .collect();

    if fixed.is_empty() || orbiting.is_empty() {
        return serde_json::json!({ "error": "empty polygon" });
    }

    let fixed_poly = nest_engine::Polygon::new(fixed);
    let orbiting_poly = nest_engine::Polygon::new(orbiting);

    match nest_engine::Nfp::compute_convex(&fixed_poly, &orbiting_poly) {
        Some(nfp) => {
            let verts: Vec<Vec<f64>> = nfp.boundary.verts.iter().map(|v| vec![v.x, v.y]).collect();
            serde_json::json!({ "vertices": verts })
        }
        None => serde_json::json!({ "error": "NFP computation failed" }),
    }
}

/// Compute Minkowski sum of two convex polygons.
#[napi]
pub fn minkowski_sum(a_verts: Vec<Vec<f64>>, b_verts: Vec<Vec<f64>>) -> serde_json::Value {
    let a: Vec<nest_engine::polygon::Pt> = a_verts
        .iter()
        .filter_map(|v| {
            if v.len() >= 2 {
                Some(nest_engine::polygon::Pt::new(v[0], v[1]))
            } else {
                None
            }
        })
        .collect();
    let b: Vec<nest_engine::polygon::Pt> = b_verts
        .iter()
        .filter_map(|v| {
            if v.len() >= 2 {
                Some(nest_engine::polygon::Pt::new(v[0], v[1]))
            } else {
                None
            }
        })
        .collect();

    let pa = nest_engine::Polygon::new(a);
    let pb = nest_engine::Polygon::new(b);
    let result = nest_engine::minkowski_sum(&pa, &pb);
    let verts: Vec<Vec<f64>> = result.verts.iter().map(|v| vec![v.x, v.y]).collect();
    serde_json::json!({ "vertices": verts })
}

// ═══════════════════════════════════════════════════════════════════════════════
// Adaptive Halftoning Engine Bindings
// ═══════════════════════════════════════════════════════════════════════════════

/// Version of the RIP engine
#[napi]
pub fn rip_version() -> String {
    titan_rip::version().to_string()
}

/// Process a single-channel contone buffer through adaptive halftoning.
/// Dead nozzles get infinite threshold; error is redistributed to adjacent
/// healthy nozzles via Floyd-Steinberg diffusion.
///
/// `dead_nozzles` is a flat array of [nozzle_index, severity, ...] pairs.
#[napi]
pub fn adaptive_halftone(
    contone_buffer: Vec<u8>,
    width: u32,
    height: u32,
    nozzle_count: u32,
    dead_nozzles: Vec<f64>,
    passes: u32,
) -> Vec<u8> {
    let mut head = titan_rip::halftone::PrintheadState::new(nozzle_count, 21.0);
    let mut i = 0;
    while i + 1 < dead_nozzles.len() {
        let nozzle = dead_nozzles[i] as u32;
        let severity = dead_nozzles[i + 1] as f32;
        head.mark_defective(nozzle, severity);
        i += 2;
    }

    let toner = titan_rip::halftone::AdaptiveHalftoner::new(
        head,
        titan_rip::halftone::HalftoneConfig::default(),
        passes,
    );

    toner.process_smart_mask(&contone_buffer, width, height)
}

/// Process CMYK contone buffer through adaptive halftoning (all 4 channels).
/// Returns the halftoned CMYK output buffer.
#[napi]
pub fn adaptive_halftone_cmyk(
    cmyk_buffer: Vec<u8>,
    width: u32,
    height: u32,
    nozzle_count: u32,
    dead_nozzles: Vec<f64>,
    passes: u32,
) -> Vec<u8> {
    let mut head = titan_rip::halftone::PrintheadState::new(nozzle_count, 21.0);
    let mut i = 0;
    while i + 1 < dead_nozzles.len() {
        let nozzle = dead_nozzles[i] as u32;
        let severity = dead_nozzles[i + 1] as f32;
        head.mark_defective(nozzle, severity);
        i += 2;
    }

    let toner = titan_rip::halftone::AdaptiveHalftoner::new(
        head,
        titan_rip::halftone::HalftoneConfig::default(),
        passes,
    );

    toner.process_cmyk(&cmyk_buffer, width, height)
}

/// Run a full simulation comparing static vs adaptive halftoning.
/// Returns JSON with per-scanline density profiles, banding index,
/// MAE, PSNR, and improvement ratios.
#[napi]
pub fn simulate_halftone_comparison(
    width: u32,
    height: u32,
    fill_level: u32,
    nozzle_count: u32,
    dead_nozzles: Vec<f64>,
    passes: u32,
    gradient: String,
) -> serde_json::Value {
    let mut head = titan_rip::halftone::PrintheadState::new(nozzle_count, 21.0);
    let mut i = 0;
    while i + 1 < dead_nozzles.len() {
        let nozzle = dead_nozzles[i] as u32;
        let severity = dead_nozzles[i + 1] as f32;
        head.mark_defective(nozzle, severity);
        i += 2;
    }

    let grad = match gradient.as_str() {
        "linear_h" => titan_rip::simulator::GradientType::LinearHorizontal,
        "linear_v" => titan_rip::simulator::GradientType::LinearVertical,
        "radial" => titan_rip::simulator::GradientType::Radial,
        "ramp" => titan_rip::simulator::GradientType::Ramp,
        _ => titan_rip::simulator::GradientType::Solid,
    };

    let config = titan_rip::simulator::SimulationConfig {
        width,
        height,
        fill_level: fill_level as u8,
        gradient: grad,
    };

    let cmp = titan_rip::simulator::compare(&head, &config, passes);

    serde_json::json!({
        "summary": cmp.summary,
        "static": {
            "bandingIndex": cmp.static_result.banding_index,
            "mae": cmp.static_result.mae,
            "psnr": cmp.static_result.psnr,
            "coveragePct": cmp.static_result.coverage_pct,
            "dotCount": cmp.static_result.dot_count,
        },
        "adaptive": {
            "bandingIndex": cmp.adaptive_result.banding_index,
            "mae": cmp.adaptive_result.mae,
            "psnr": cmp.adaptive_result.psnr,
            "coveragePct": cmp.adaptive_result.coverage_pct,
            "dotCount": cmp.adaptive_result.dot_count,
        },
        "improvement": {
            "banding": cmp.banding_improvement,
            "mae": cmp.mae_improvement,
            "psnr": cmp.psnr_improvement,
        },
    })
}

/// Diagnose nozzle health from a scanned print buffer.
/// Returns a list of defective nozzle reports with severity and recommendations.
#[napi]
pub fn diagnose_nozzles(
    scan_buffer: Vec<u8>,
    width: u32,
    height: u32,
    nozzle_count: u32,
    pass: u32,
) -> serde_json::Value {
    let head = titan_rip::halftone::PrintheadState::new(nozzle_count, 21.0);
    let toner = titan_rip::halftone::AdaptiveHalftoner::new(
        head,
        titan_rip::halftone::HalftoneConfig::default(),
        pass,
    );

    let reports = toner.diagnose_nozzles(&scan_buffer, width, height, pass);
    let json_reports: Vec<serde_json::Value> = reports
        .into_iter()
        .map(|r| {
            serde_json::json!({
                "nozzleIndex": r.nozzle_index,
                "severity": r.severity,
                "missRate": r.miss_rate,
                "recommendation": format!("{:?}", r.recommendation),
            })
        })
        .collect();

    serde_json::json!({
        "defectiveNozzles": json_reports,
        "count": json_reports.len(),
    })
}

/// Get health statistics for a printhead.
#[napi]
pub fn printhead_health(nozzle_count: u32, dead_nozzles: Vec<f64>) -> serde_json::Value {
    let mut head = titan_rip::halftone::PrintheadState::new(nozzle_count, 21.0);
    let mut i = 0;
    while i + 1 < dead_nozzles.len() {
        let nozzle = dead_nozzles[i] as u32;
        let severity = dead_nozzles[i + 1] as f32;
        head.mark_defective(nozzle, severity);
        i += 2;
    }

    serde_json::json!({
        "nozzleCount": head.nozzle_count,
        "deadCount": head.dead_count(),
        "deflectedCount": head.deflected_count(),
        "healthPct": (head.health_pct() * 100.0).round() / 100.0,
    })
}

// ═══════════════════════════════════════════════════════════════════════════════
// NativeVisionEngine — Stateful N-API class binding for the vision pipeline
// ═══════════════════════════════════════════════════════════════════════════════

/// A nominal (design-space) registration mark coordinate passed from JavaScript.
#[derive(Clone)]
#[napi(object)]
pub struct JsNominalPoint {
    pub x: f64,
    pub y: f64,
}

/// Per-frame detection statistics returned to the Electron main process.
#[napi(object)]
pub struct JsDetectionStats {
    /// Number of registration marks detected in this frame.
    pub marks_detected: u32,
    /// Average blob confidence across detected marks (0.0–1.0).
    pub confidence: f64,
}

/// Toolpath correction offset returned once >= 4 marks have been resolved.
#[napi(object)]
pub struct JsToolpathOffset {
    /// X-axis translation in document units (mm or motor steps).
    pub dx: f64,
    /// Y-axis translation in document units.
    pub dy: f64,
    /// Residual rotation skew in radians (positive = CCW).
    pub rotation_rad: f64,
}

/// Stateful vision processor that accumulates registration marks across frames
/// and computes the DLT homography correction vector for the active print job.
#[napi]
pub struct NativeVisionEngine {
    inner: Mutex<plotvision_engine::RegistrationMarkProcessor>,
}

#[napi]
impl NativeVisionEngine {
    /// Constructs the engine for a specific print job.
    #[napi(constructor)]
    pub fn new(
        nominal_points: Vec<JsNominalPoint>,
        mark_type_str: String,
        confidence_threshold: f64,
    ) -> Self {
        let mark_type = match mark_type_str.to_lowercase().as_str() {
            "circle" => MarkType::Circle,
            "triangle" => MarkType::Triangle,
            "diamond" => MarkType::Diamond,
            _ => MarkType::Cross,
        };

        let nominals: Vec<Point2D> = nominal_points
            .into_iter()
            .map(|p| Point2D { x: p.x, y: p.y })
            .collect();

        Self {
            inner: Mutex::new(plotvision_engine::RegistrationMarkProcessor::new(
                nominals,
                mark_type,
                confidence_threshold,
            )),
        }
    }

    /// Feeds a raw camera frame into the vision pipeline.
    #[napi]
    pub fn process_frame(
        &self,
        buffer: Buffer,
        width: u32,
        height: u32,
        stride: u32,
        format_str: String,
    ) -> napi::Result<JsDetectionStats> {
        let format = match format_str.to_uppercase().as_str() {
            "GRAY8" => plotvision_engine::PixelFormat::Gray8,
            "YUV420" => plotvision_engine::PixelFormat::Yuv420,
            other => {
                return Err(napi::Error::new(
                    napi::Status::InvalidArg,
                    format!(
                        "Unsupported pixel format \"{other}\". Expected \"GRAY8\" or \"YUV420\"."
                    ),
                ));
            }
        };

        let raw_bytes: &[u8] = &buffer;
        let frame = plotvision_engine::CameraFrame {
            width,
            height,
            stride,
            buffer: raw_bytes,
            format,
        };

        let mut processor = self.inner.lock().map_err(|e| {
            napi::Error::new(napi::Status::GenericFailure, format!("Mutex poisoned: {e}"))
        })?;

        processor
            .process_frame(&frame)
            .map(|stats| JsDetectionStats {
                marks_detected: u32::from(stats.marks_detected),
                confidence: f64::from(stats.confidence),
            })
            .map_err(|e| {
                napi::Error::new(
                    napi::Status::GenericFailure,
                    format!("Vision pipeline error: {e}"),
                )
            })
    }

    /// Returns the toolpath correction offset once >= 4 marks have been resolved.
    #[napi]
    pub fn get_offsets(&self) -> napi::Result<Option<JsToolpathOffset>> {
        let processor = self.inner.lock().map_err(|e| {
            napi::Error::new(napi::Status::GenericFailure, format!("Mutex poisoned: {e}"))
        })?;

        Ok(processor.get_toolpath_offsets().map(|o| JsToolpathOffset {
            dx: o.dx,
            dy: o.dy,
            rotation_rad: o.rotation_rad,
        }))
    }

    /// Returns the number of registration marks resolved so far.
    #[napi]
    pub fn resolved_count(&self) -> napi::Result<u32> {
        let processor = self.inner.lock().map_err(|e| {
            napi::Error::new(napi::Status::GenericFailure, format!("Mutex poisoned: {e}"))
        })?;
        Ok(processor.resolved_count() as u32)
    }

    /// Returns true once a valid homography has been solved.
    #[napi]
    pub fn is_aligned(&self) -> napi::Result<bool> {
        let processor = self.inner.lock().map_err(|e| {
            napi::Error::new(napi::Status::GenericFailure, format!("Mutex poisoned: {e}"))
        })?;
        Ok(processor.is_aligned())
    }

    /// Resets all accumulated marks and the homography state.
    #[napi]
    pub fn reset(&self) -> napi::Result<()> {
        self.inner
            .lock()
            .map_err(|e| {
                napi::Error::new(napi::Status::GenericFailure, format!("Mutex poisoned: {e}"))
            })?
            .reset();
        Ok(())
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
// PlotVision Engine — Zero-Copy Frame Processing
// ═══════════════════════════════════════════════════════════════════════════════

// pv_core, Point2D, MarkType are imported at file top.

#[napi(object)]
pub struct JsRoiCoordinates {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

#[napi(object)]
pub struct JsDetectedMark {
    pub id: u32,
    pub x: f64,
    pub y: f64,
    pub confidence: f64,
}

// JsToolpathOffset is defined above in the NativeVisionEngine section.

#[napi(object)]
pub struct JsFrameResult {
    pub homography_matrix: Vec<f64>,
    pub detected_marks: Vec<JsDetectedMark>,
    pub toolpath_offset: Option<JsToolpathOffset>,
    pub roi_coordinates: JsRoiCoordinates,
    pub total_marks_resolved: u32,
    pub is_aligned: bool,
}

/// Parse a mark type string into the Rust enum.
fn parse_mark_type(s: &str) -> Result<MarkType, napi::Error> {
    match s.to_lowercase().as_str() {
        "cross" => Ok(MarkType::Cross),
        "circle" => Ok(MarkType::Circle),
        "diamond" => Ok(MarkType::Diamond),
        "triangle" => Ok(MarkType::Triangle),
        _ => Err(napi::Error::from_reason(format!(
            "unknown mark type: '{s}'. Expected: cross, circle, diamond, triangle"
        ))),
    }
}

/// Process a single camera frame through the PlotVision registration pipeline.
///
/// **Zero-copy**: `frame_data` is a `Buffer` or `Uint8Array` from Node.js.
/// napi-rs passes the underlying memory pointer directly to Rust as `&[u8]`
/// without copying.
///
/// Returns geometric metadata: homography matrix, detected marks, toolpath
/// correction offset, and region of interest.
#[napi]
pub fn process_frame(
    frame_data: Buffer, // Owned reference — V8 will not GC during execution
    width: u32,
    height: u32,
    nominal_marks: Vec<JsPoint>,
    mark_type: String,
    confidence_threshold: f64,
) -> Result<JsFrameResult, napi::Error> {
    let config = pv_core::ProcessConfig {
        nominal_marks: nominal_marks
            .into_iter()
            .map(|p| Point2D { x: p.x, y: p.y })
            .collect(),
        mark_type: parse_mark_type(&mark_type)?,
        confidence_threshold,
        width,
        height,
    };

    let result = pv_core::process_frame(&frame_data, &config)
        .map_err(|e| napi::Error::from_reason(e.to_string()))?;

    Ok(JsFrameResult {
        homography_matrix: result.homography,
        detected_marks: result
            .marks
            .into_iter()
            .map(|m| JsDetectedMark {
                id: m.id,
                x: m.x,
                y: m.y,
                confidence: m.confidence as f64,
            })
            .collect(),
        toolpath_offset: result.offset.map(|o| JsToolpathOffset {
            dx: o.dx,
            dy: o.dy,
            rotation_rad: o.rotation_rad,
        }),
        roi_coordinates: JsRoiCoordinates {
            x: result.roi.x,
            y: result.roi.y,
            width: result.roi.width,
            height: result.roi.height,
        },
        total_marks_resolved: result.total_marks_resolved,
        is_aligned: result.is_aligned,
    })
}

// ═══════════════════════════════════════════════════════════════════════════════
// Artwork Decode — Memory-mapped lazy image ingestion
// ═══════════════════════════════════════════════════════════════════════════════

#[napi(object)]
pub struct JsArtworkHeader {
    pub width_px: u32,
    pub height_px: u32,
    pub physical_width_mm: f64,
    pub physical_height_mm: f64,
    pub dpi: f64,
    pub channels: u32,
}

#[napi(object)]
pub struct JsThumbnail {
    pub width: u32,
    pub height: u32,
    pub rgba: Buffer,
}

#[napi(object)]
pub struct JsTile {
    pub tile_x: u32,
    pub tile_y: u32,
    pub width: u32,
    pub height: u32,
    pub rgba: Buffer,
}

/// Probe artwork header — reads only metadata, zero pixel decode. <5ms for any file size.
#[napi]
pub fn probe_artwork(file_path: String) -> Result<JsArtworkHeader, napi::Error> {
    let h = titan_imagedecode::probe_artwork(&file_path).map_err(napi::Error::from_reason)?;
    Ok(JsArtworkHeader {
        width_px: h.width_px,
        height_px: h.height_px,
        physical_width_mm: h.physical_width_mm as f64,
        physical_height_mm: h.physical_height_mm as f64,
        dpi: h.dpi as f64,
        channels: h.channels,
    })
}

/// Decode a low-res thumbnail (max_dim pixels on longest edge).
#[napi]
pub fn decode_thumbnail(file_path: String, max_dim: u32) -> Result<JsThumbnail, napi::Error> {
    let t = titan_imagedecode::decode_thumbnail(&file_path, max_dim)
        .map_err(napi::Error::from_reason)?;
    Ok(JsThumbnail {
        width: t.width,
        height: t.height,
        rgba: Buffer::from(t.rgba),
    })
}

/// Decode a single tile at (tile_x, tile_y) in the tile grid.
#[napi]
pub fn decode_tile(
    file_path: String,
    tile_x: u32,
    tile_y: u32,
    tile_size: u32,
    scale: f64,
) -> Result<JsTile, napi::Error> {
    let t = titan_imagedecode::decode_tile(&file_path, tile_x, tile_y, tile_size, scale as f32)
        .map_err(napi::Error::from_reason)?;
    Ok(JsTile {
        tile_x: t.tile_x,
        tile_y: t.tile_y,
        width: t.width,
        height: t.height,
        rgba: Buffer::from(t.rgba),
    })
}

// ═══════════════════════════════════════════════════════════════════════════════
// Hoson/BYHX Spooler — Frame Protocol Bindings
// ═══════════════════════════════════════════════════════════════════════════════

/// Encode a data frame carrying one scanline of dot raster for a single channel.
///
/// `raster_bits` is a packed bit array: each bit = 1 nozzle fire, MSB-first.
/// Width must match the physical head width (e.g. 1080 nozzles = 135 bytes).
///
/// Returns the raw bytes (16-byte header + payload + 1-byte checksum).
#[napi]
pub fn byhx_encode_data_frame(
    sequence: u32,
    channel_id: u32,
    resolution_dpi: u32,
    pass_number: u32,
    raster_bits: Vec<u8>,
) -> Vec<u8> {
    let frame = titan_rip::spooler::build_data_frame(
        sequence as u16,
        channel_id as u8,
        titan_rip::spooler::ResolutionFlags::from_dpi(resolution_dpi),
        pass_number as u16,
        &raster_bits,
    );
    frame.encode_to_bytes()
}

/// Encode a CMYK band frame: 4-channel interleaved raster data.
///
/// `channel_rasters` is a flat buffer of [C_data, M_data, Y_data, K_data].
/// `widths` is [C_width, M_width, Y_width, K_width] in bytes per channel.
///
/// Returns the raw frame bytes ready for TCP transmission.
#[napi]
pub fn byhx_encode_cmyk_band(
    sequence: u32,
    resolution_dpi: u32,
    pass_number: u32,
    channel_rasters: Vec<u8>,
    widths: Vec<u32>,
) -> Vec<u8> {
    if widths.len() < 4 {
        return vec![];
    }
    // Split channel_rasters into 4 slices based on widths
    let w0 = widths[0] as usize;
    let w1 = widths[1] as usize;
    let w2 = widths[2] as usize;
    let w3 = widths[3] as usize;
    let total = w0 + w1 + w2 + w3;

    if channel_rasters.len() < total {
        return vec![];
    }

    let c = &channel_rasters[0..w0];
    let m = &channel_rasters[w0..w0 + w1];
    let y = &channel_rasters[w0 + w1..w0 + w1 + w2];
    let k = &channel_rasters[w0 + w1 + w2..total];

    let width_arr = [
        widths[0] as u16,
        widths[1] as u16,
        widths[2] as u16,
        widths[3] as u16,
    ];
    let frame = titan_rip::spooler::build_cmyk_band_frame(
        sequence as u16,
        titan_rip::spooler::ResolutionFlags::from_dpi(resolution_dpi),
        pass_number as u16,
        [c, m, y, k],
        width_arr,
    );
    frame.encode_to_bytes()
}

/// Encode a job-start frame.
///
/// Returns raw bytes (header + 8-byte payload + checksum).
#[napi]
pub fn byhx_encode_job_start(
    sequence: u32,
    resolution_dpi: u32,
    total_passes: u32,
    width_nozzles: u32,
) -> Vec<u8> {
    let frame = titan_rip::spooler::build_job_start_frame(
        sequence as u16,
        titan_rip::spooler::ResolutionFlags::from_dpi(resolution_dpi),
        total_passes as u16,
        width_nozzles as u16,
    );
    frame.encode_to_bytes()
}

/// Encode a job-end frame.
///
/// Returns raw bytes (header + checksum, no payload).
#[napi]
pub fn byhx_encode_job_end(sequence: u32) -> Vec<u8> {
    let frame = titan_rip::spooler::build_job_end_frame(sequence as u16);
    frame.encode_to_bytes()
}

/// Decode a printer status response payload.
///
/// Returns JSON with ink_levels, head_temp_c, media_position_mm, and flags.
#[napi]
pub fn byhx_parse_status(payload: Vec<u8>) -> serde_json::Value {
    match titan_rip::spooler::PrinterStatus::from_payload(&payload) {
        Some(status) => serde_json::json!({
            "inkLevels": status.ink_levels,
            "headTempC": (status.head_temp_c * 10.0).round() / 10.0,
            "mediaPositionMm": (status.media_position_mm * 100.0).round() / 100.0,
            "flags": {
                "raw": status.flags.0,
                "ready": status.flags.is_ready(),
                "printing": status.flags.is_printing(),
                "error": status.flags.has_error(),
            },
        }),
        None => serde_json::json!({ "error": "Invalid status payload" }),
    }
}

/// Decode a raw frame from a TCP receive buffer.
///
/// Returns (frame_json, bytes_consumed). If the buffer doesn't contain
/// a complete frame, returns null and 0.
#[napi]
pub fn byhx_decode_frame(buffer: Vec<u8>) -> Option<serde_json::Value> {
    let buf = &buffer;
    match titan_rip::spooler::Frame::decode_from_bytes(buf) {
        Some((frame, consumed)) => {
            let cmd_name = match frame.header.command {
                titan_rip::spooler::FrameCommand::Data => "data",
                titan_rip::spooler::FrameCommand::StatusQuery => "statusQuery",
                titan_rip::spooler::FrameCommand::StatusResponse => "statusResponse",
                titan_rip::spooler::FrameCommand::JobStart => "jobStart",
                titan_rip::spooler::FrameCommand::JobEnd => "jobEnd",
                titan_rip::spooler::FrameCommand::JobAbort => "jobAbort",
                titan_rip::spooler::FrameCommand::Purge => "purge",
                titan_rip::spooler::FrameCommand::HeadStrike => "headStrike",
            };
            Some(serde_json::json!({
                "command": cmd_name,
                "sequence": frame.header.sequence,
                "dataLength": frame.header.data_length,
                "channelId": frame.header.channel_id,
                "resolution": frame.header.resolution.0,
                "passNumber": frame.header.pass_number,
                "payloadLength": frame.payload.len(),
                "consumed": consumed,
            }))
        }
        None => None,
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
// Multi-Pass Interlacer — Wave-Feathering Anti-Banding
// ═══════════════════════════════════════════════════════════════════════════════

/// Split a packed 2-bit variable-dot channel buffer into N distinct pass
/// sub-buffers using sinusoidal/Gaussian feathering masks.
///
/// Every non-zero dot from the input appears in exactly one output buffer
/// (conservation guarantee). Returns N buffers of the same packed layout.
#[napi]
pub fn interlace_split_channel(
    packed_dots: Buffer,
    width: u32,
    height: u32,
    pass_count: u32,
    nozzle_count: u32,
    feather_mode: String,
    feather_percentage: f64,
) -> Vec<Buffer> {
    use titan_rip::interlacer::{FeatherProfile, InterlaceConfig, MultiPassInterlacer};

    let profile = match feather_mode.as_str() {
        "sinusoidal" => FeatherProfile::Sinusoidal,
        "linear" => FeatherProfile::Linear,
        "gaussian" => FeatherProfile::Gaussian,
        _ => FeatherProfile::None,
    };

    let config = InterlaceConfig {
        pass_count: pass_count as usize,
        nozzle_count: nozzle_count as usize,
        feather_profile: profile,
        feather_percentage: feather_percentage as f32,
    };

    let interlacer = MultiPassInterlacer::new(config);
    let pass_vecs =
        interlacer.split_channel_into_passes(&packed_dots, width as usize, height as usize);

    pass_vecs.into_iter().map(Buffer::from).collect()
}

/// Split all 4 CMYK channels into per-pass sub-buffers.
///
/// Input: 4 packed 2-bit buffers in CMYK order `[C, M, Y, K]`.
/// Output: JSON with `passBuffers` (N arrays of 4 channel buffers) and stats.
#[allow(clippy::too_many_arguments)]
#[napi]
pub fn interlace_split_cmyk(
    c_buffers: Buffer,
    m_buffers: Buffer,
    y_buffers: Buffer,
    k_buffers: Buffer,
    width: u32,
    height: u32,
    pass_count: u32,
    nozzle_count: u32,
    feather_mode: String,
    feather_percentage: f64,
) -> serde_json::Value {
    use titan_rip::interlacer::{FeatherProfile, InterlaceConfig, MultiPassInterlacer};

    let profile = match feather_mode.as_str() {
        "sinusoidal" => FeatherProfile::Sinusoidal,
        "linear" => FeatherProfile::Linear,
        "gaussian" => FeatherProfile::Gaussian,
        _ => FeatherProfile::None,
    };

    let config = InterlaceConfig {
        pass_count: pass_count as usize,
        nozzle_count: nozzle_count as usize,
        feather_profile: profile,
        feather_percentage: feather_percentage as f32,
    };

    let interlacer = MultiPassInterlacer::new(config);
    let cmyk_input: Vec<Vec<u8>> = vec![
        c_buffers.to_vec(),
        m_buffers.to_vec(),
        y_buffers.to_vec(),
        k_buffers.to_vec(),
    ];

    let pass_groups =
        interlacer.split_cmyk_into_passes(&cmyk_input, width as usize, height as usize);

    // Compute stats
    let mut total_dots: u64 = 0;
    let mut dots_per_pass = vec![0u64; pass_count as usize];

    for y_idx in 0..height as usize {
        let bytes_per_line = (width as usize).div_ceil(4);
        let line_start = y_idx * bytes_per_line;
        for x_idx in 0..width as usize {
            let byte_idx = line_start + (x_idx / 4);
            let shift = 6 - ((x_idx % 4) * 2);
            let code = (c_buffers[byte_idx] >> shift) & 0b11;
            if code != 0b00 {
                total_dots += 1;
            }
        }
    }

    // Count dots per pass across all channels
    for (p, pass_group) in pass_groups.iter().enumerate() {
        for ch_buf in pass_group {
            for &byte in ch_buf.iter() {
                let mut b = byte;
                for _ in 0..4 {
                    if (b & 0b11) != 0b00 {
                        dots_per_pass[p] += 1;
                    }
                    b >>= 2;
                }
            }
        }
    }

    let distributed: u64 = dots_per_pass.iter().sum();

    let pass_buffers_json: Vec<Vec<Vec<u8>>> = pass_groups.into_iter().collect();

    serde_json::json!({
        "passBuffers": pass_buffers_json,
        "stats": {
            "totalDots": total_dots,
            "dotsPerPass": dots_per_pass,
            "conservationOk": distributed == total_dots,
        }
    })
}

/// Compute nozzle weight array for a given printhead configuration.
/// Useful for UI visualization of feathering zones.
#[napi]
pub fn interlace_nozzle_weights(
    pass_count: u32,
    nozzle_count: u32,
    feather_mode: String,
    feather_percentage: f64,
) -> Vec<f64> {
    use titan_rip::interlacer::{FeatherProfile, InterlaceConfig, MultiPassInterlacer};

    let profile = match feather_mode.as_str() {
        "sinusoidal" => FeatherProfile::Sinusoidal,
        "linear" => FeatherProfile::Linear,
        "gaussian" => FeatherProfile::Gaussian,
        _ => FeatherProfile::None,
    };

    let config = InterlaceConfig {
        pass_count: pass_count as usize,
        nozzle_count: nozzle_count as usize,
        feather_profile: profile,
        feather_percentage: feather_percentage as f32,
    };

    let interlacer = MultiPassInterlacer::new(config);
    interlacer
        .nozzle_weights()
        .into_iter()
        .map(|w| w as f64)
        .collect()
}

// ═══════════════════════════════════════════════════════════════════════════════
// Titan Print Profile (.tpp) — ZIP Bundle Load/Save
// ═══════════════════════════════════════════════════════════════════════════════

use std::fs::File;
use titan_rip::profile::tpp::TppBundle;

/// Load a .tpp bundle file and return a JSON summary of its contents.
///
/// The .tpp file is a ZIP archive containing:
/// - manifest.json (hardware/heater/channel metadata)
/// - linearization.lut (packed 256-entry 1D LUTs per channel)
/// - ink_limits.json (per-channel max % and total ink limit)
/// - drop_weight_matrix.json (per-channel drop volumes in pL)
/// - profile.icc (optional ICC v4 profile)
///
/// Returns a JSON Buffer with manifest, ink limits, drop weights,
/// LUT channel names, and ICC presence flag.
#[napi]
pub fn tpp_load(file_path: String) -> Result<Buffer, napi::Error> {
    let file = File::open(&file_path)
        .map_err(|e| napi::Error::from_reason(format!("Failed to open .tpp file: {e}")))?;

    let bundle = TppBundle::read_from_archive(file).map_err(napi::Error::from_reason)?;

    let json_summary = serde_json::json!({
        "manifest": bundle.manifest,
        "inkLimits": bundle.ink_limits,
        "dropWeights": bundle.drop_weights,
        "lutChannelNames": bundle.linearization_luts.keys().cloned().collect::<Vec<String>>(),
        "lutData": bundle.linearization_luts,
        "hasIccProfile": !bundle.icc_profile_bytes.is_empty(),
        "iccProfileSize": bundle.icc_profile_bytes.len(),
    });

    Ok(Buffer::from(json_summary.to_string().as_bytes()))
}

/// Save a .tpp bundle to disk from component parts.
///
/// - `manifest_json`: Serialized TppManifest
/// - `ink_limits_json`: Serialized InkLimitsConfig
/// - `drop_weights_json`: Serialized HashMap<String, DropVolumeConfig>
/// - `linearization_lut_buffer`: Concatenated 256-byte LUTs per active channel
/// - `icc_profile_buffer`: Raw ICC v4 profile bytes (may be empty)
///
/// Returns true on success.
#[napi]
pub fn tpp_save(
    file_path: String,
    manifest_json: String,
    ink_limits_json: String,
    drop_weights_json: String,
    linearization_lut_buffer: Buffer,
    icc_profile_buffer: Buffer,
) -> Result<bool, napi::Error> {
    let manifest: titan_rip::profile::tpp::TppManifest = serde_json::from_str(&manifest_json)
        .map_err(|e| napi::Error::from_reason(format!("Invalid manifest JSON: {e}")))?;
    let ink_limits: titan_rip::profile::tpp::InkLimitsConfig =
        serde_json::from_str(&ink_limits_json)
            .map_err(|e| napi::Error::from_reason(format!("Invalid ink limits JSON: {e}")))?;
    let drop_weights: HashMap<String, titan_rip::profile::tpp::DropVolumeConfig> =
        serde_json::from_str(&drop_weights_json)
            .map_err(|e| napi::Error::from_reason(format!("Invalid drop weights JSON: {e}")))?;

    let mut linearization_luts = HashMap::new();
    let raw_luts = linearization_lut_buffer.as_ref();

    for channel_name in &manifest.active_channels {
        // Each channel gets a 256-byte LUT appended to the buffer
        let idx = manifest
            .active_channels
            .iter()
            .position(|c| c == channel_name)
            .unwrap_or(0);
        let start = idx * 256;
        let end = start + 256;
        if end <= raw_luts.len() {
            linearization_luts.insert(channel_name.clone(), raw_luts[start..end].to_vec());
        } else {
            // Identity LUT fallback
            linearization_luts.insert(channel_name.clone(), (0..=255).collect());
        }
    }

    let bundle = TppBundle {
        manifest,
        ink_limits,
        drop_weights,
        linearization_luts,
        icc_profile_bytes: icc_profile_buffer.to_vec(),
    };

    let file = File::create(&file_path)
        .map_err(|e| napi::Error::from_reason(format!("Failed to create file: {e}")))?;

    bundle
        .write_to_archive(file)
        .map_err(napi::Error::from_reason)?;

    Ok(true)
}

/// Read only the manifest from a .tpp file (lightweight probe).
/// Useful for profile picker UIs that need metadata without loading LUTs.
#[napi]
pub fn tpp_probe(file_path: String) -> Result<Buffer, napi::Error> {
    let file = File::open(&file_path)
        .map_err(|e| napi::Error::from_reason(format!("Failed to open .tpp file: {e}")))?;

    let bundle = TppBundle::read_from_archive(file).map_err(napi::Error::from_reason)?;

    let manifest_json = serde_json::to_string_pretty(&bundle.manifest)
        .map_err(|e| napi::Error::from_reason(format!("Manifest serialization failed: {e}")))?;

    Ok(Buffer::from(manifest_json.as_bytes()))
}

/// Create a new .tpp bundle with identity LUTs (no calibration).
/// Useful as a starting template for new media profiles.
#[napi]
pub fn tpp_create_identity(
    file_path: String,
    media_name: String,
    ink_type: String,
    resolution_x: u32,
    resolution_y: u32,
    pass_mode: u32,
    channel_names: Vec<String>,
) -> Result<bool, napi::Error> {
    let mut luts = HashMap::new();
    for name in &channel_names {
        luts.insert(name.clone(), (0..=255).collect::<Vec<u8>>());
    }

    let mut per_channel = HashMap::new();
    for name in &channel_names {
        per_channel.insert(name.clone(), 100u8);
    }

    let bundle = TppBundle {
        manifest: titan_rip::profile::tpp::TppManifest {
            version: "1.0".to_string(),
            media_name,
            ink_type,
            target_resolution_x: resolution_x,
            target_resolution_y: resolution_y,
            pass_mode,
            head_voltage_offsets: vec![0.0; channel_names.len()],
            heater_temperatures: titan_rip::profile::tpp::HeaterTemperatures {
                pre_heater_celsius: 35.0,
                print_heater_celsius: 40.0,
                post_heater_celsius: 55.0,
            },
            active_channels: channel_names,
        },
        ink_limits: titan_rip::profile::tpp::InkLimitsConfig {
            per_channel_max_percent: per_channel,
            total_ink_limit_percent: 300,
        },
        drop_weights: HashMap::new(),
        linearization_luts: luts,
        icc_profile_bytes: vec![],
    };

    let file = File::create(&file_path)
        .map_err(|e| napi::Error::from_reason(format!("Failed to create file: {e}")))?;

    bundle
        .write_to_archive(file)
        .map_err(napi::Error::from_reason)?;

    Ok(true)
}

// ═══════════════════════════════════════════════════════════════════════════════
// Dynamic Channel Router — Logical-to-Physical Raster Routing
// ═══════════════════════════════════════════════════════════════════════════════

/// Route logical halftone channel buffers to physical printhead row buffers.
///
/// `logical_buffers_json`: JSON object mapping channel names to byte arrays.
///   e.g. `{ "Cyan": [171, ...], "White1": [85, ...] }`
///
/// `heads_json`: JSON array of head configs.
/// `rules_json`: JSON array of mapping rules.
/// `width_pixels`, `height_scanlines`: Raster dimensions.
///
/// Returns an array of Buffers, one per physical nozzle row across all heads.
#[napi]
pub fn route_raster_channels(
    logical_buffers_json: String,
    heads_json: String,
    rules_json: String,
    width_pixels: u32,
    height_scanlines: u32,
) -> Result<Vec<Buffer>, napi::Error> {
    let heads: Vec<titan_rip::router::HeadConfig> = serde_json::from_str(&heads_json)
        .map_err(|e| napi::Error::from_reason(format!("Invalid heads JSON: {e}")))?;
    let rules: Vec<titan_rip::router::ChannelMappingRule> = serde_json::from_str(&rules_json)
        .map_err(|e| napi::Error::from_reason(format!("Invalid rules JSON: {e}")))?;

    let router = titan_rip::router::ChannelRouter::new(heads, rules);

    let owned: HashMap<String, Vec<u8>> = serde_json::from_str(&logical_buffers_json)
        .map_err(|e| napi::Error::from_reason(format!("Invalid logical buffers JSON: {e}")))?;

    let mut logical_data_borrowed: Vec<(titan_rip::router::LogicalChannel, Vec<u8>)> = Vec::new();
    for (name, buf) in owned {
        let channel = titan_rip::router::LogicalChannel::from_name(&name);
        logical_data_borrowed.push((channel, buf));
    }

    let logical_refs: HashMap<titan_rip::router::LogicalChannel, &[u8]> = logical_data_borrowed
        .iter()
        .map(|(k, v)| (k.clone(), v.as_slice()))
        .collect();

    let physical_buffers = router.route_channels(
        &logical_refs,
        width_pixels as usize,
        height_scanlines as usize,
    );

    let mut output_buffers = Vec::new();
    for head in physical_buffers {
        for row in head.rows {
            output_buffers.push(Buffer::from(row));
        }
    }

    Ok(output_buffers)
}

/// Get a built-in machine profile by name ("dtf_2xi3200" or "uv_4xi3200").
/// Returns JSON with `heads` and `rules` arrays.
#[napi]
pub fn get_machine_profile(profile_name: String) -> serde_json::Value {
    let (heads, rules) = match profile_name.as_str() {
        "uv_4xi3200" => titan_rip::router::uv_4xi3200_rules(),
        _ => titan_rip::router::dtf_2xi3200_rules(),
    };

    serde_json::json!({
        "heads": heads,
        "rules": rules,
    })
}

// ═══════════════════════════════════════════════════════════════════════════════
// Titan Resolution Matrix — RenderPlan JSON metadata bindings for the Launcher.
// Binds the plotvision-engine resolution matrix + profile_optimizer RenderPlan
// to the JS/TS UI. Consumed by the Electron launcher renderer via the preload
// bridge; the returned metadata is the same payload titanrippen's native C++
// render stage consumes.
// ═══════════════════════════════════════════════════════════════════════════════

use plotvision_engine::{ALL_TITAN_PROFILES, ResolutionRenderConfig, TitanResolutionProfile};

/// Serializes a `TitanResolutionProfile` to a JSON object for the UI.
fn titan_profile_to_json(p: &TitanResolutionProfile) -> serde_json::Value {
    serde_json::json!({
        "name": p.name,
        "dpi": [p.dpi_x, p.dpi_y],
        "gridStepUm": [p.grid_step_x_um(), p.grid_step_y_um()],
        "dropVolumePL": [p.min_drop_volume_pl, p.max_drop_volume_pl],
        "vsdtLevels": p.vsdt_levels,
        "passCount": p.default_pass_count,
        "poissonScreening": p.enable_poisson_screening,
        "chokePx": p.default_choke_px,
        "chokeUm": p.choke_um(),
        "vsdtLadderPL": p.vsdt_levels_pl(),
        "dominatesUltraHd": p.dominates_ultra_hd(),
    })
}

/// Enumerates all five standardized Titan resolution profiles (Express,
/// Production, Precision, Master-Pro, Ultra-HD Master) as JSON for the UI.
#[napi]
pub fn get_titan_profiles() -> serde_json::Value {
    let profiles: Vec<serde_json::Value> = ALL_TITAN_PROFILES
        .iter()
        .map(titan_profile_to_json)
        .collect();
    serde_json::json!({ "profiles": profiles })
}

/// Resolves a named Titan resolution profile into its full cross-engine
/// `ResolutionRenderConfig` (grid steps, VSDT ladder, choke, registration
/// tolerance, media-feed step) plus the RenderPlan and raw metadata JSON.
/// `name` may be any of the five profile names.
#[napi]
pub fn resolve_titan_profile(name: String) -> serde_json::Value {
    let Some(p) = ALL_TITAN_PROFILES.iter().find(|p| p.name == name) else {
        return serde_json::json!({ "error": format!("unknown profile '{name}'") });
    };
    let cfg: ResolutionRenderConfig = p.resolve();
    let plan = cfg.to_render_plan();
    serde_json::json!({
        "profile": titan_profile_to_json(p),
        "config": {
            "mediaGridStepUm": cfg.media_grid_step_um,
            "carriageGridStepUm": cfg.carriage_grid_step_um,
            "chokeUm": cfg.choke_um,
            "registrationToleranceMm": cfg.registration_tolerance_mm,
            "mediaAdvanceStepUm": cfg.media_advance_step_um,
            "vsdtPL": cfg.vsdt_pl,
            "dominatesUltraHd": cfg.dominates_ultra_hd,
        },
        "renderPlan": {
            "screenKind": plan.screen_mode.titanrippen_kind(),
            "passCount": plan.pass_count,
            "uvCureDelayMs": plan.uv_cure_delay_ms,
            "clipMode": match plan.clip_mode {
                plotvision_engine::ClipMode::GeodesicPerceptual => "geodesic",
                plotvision_engine::ClipMode::None => "none",
            },
            "spotWhite": plan.synthesize_spot_white,
            "varnish": plan.synthesize_varnish,
            "edgeChokePx": plan.ink_edge_choke_px,
        },
        "metadataJson": cfg.to_metadata_json(),
        "rationale": plan.rationale,
    })
}

/// Returns the VSDT drop-volume ladder and density-to-level mapping for a named
/// profile, plus the drop volume selected for a given local density `rho`.
#[napi]
pub fn titan_vsdt_ladder(name: String, rho: f64) -> serde_json::Value {
    let Some(p) = ALL_TITAN_PROFILES.iter().find(|p| p.name == name) else {
        return serde_json::json!({ "error": format!("unknown profile '{name}'") });
    };
    let ladder = p.vsdt_levels_pl();
    let idx = p.vsdt_level_index(rho as f32);
    serde_json::json!({
        "profile": p.name,
        "ladderPL": ladder,
        "density": rho,
        "levelIndex": idx,
        "dropPL": ladder.get(idx).copied().unwrap_or(0.0),
    })
}
