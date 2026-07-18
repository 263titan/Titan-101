//! `TitanOffset` Engine — Path offsetting and stroke expansion.
//! Implements Minkowski-sum offset for closed polygons and
//! parallel-curve offset for open polylines.
use std::f64::consts::PI;

// ---------------------------------------------------------------------------
// Core types
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Point {
    pub x: f64,
    pub y: f64,
}

impl Point {
    pub fn new(x: f64, y: f64) -> Self {
        Self { x, y }
    }
    pub fn zero() -> Self {
        Self { x: 0.0, y: 0.0 }
    }
    pub fn distance_to(&self, other: &Point) -> f64 {
        ((self.x - other.x).powi(2) + (self.y - other.y).powi(2)).sqrt()
    }
    pub fn cross(&self, other: &Point) -> f64 {
        self.x * other.y - self.y * other.x
    }
    pub fn dot(&self, other: &Point) -> f64 {
        self.x * other.x + self.y * other.y
    }
    pub fn lerp(&self, other: &Point, t: f64) -> Point {
        Point {
            x: self.x + (other.x - self.x) * t,
            y: self.y + (other.y - self.y) * t,
        }
    }
    pub fn normalise(&self) -> Point {
        let m = self.magnitude();
        if m < 1e-12 {
            Point::zero()
        } else {
            Point {
                x: self.x / m,
                y: self.y / m,
            }
        }
    }
    pub fn magnitude(&self) -> f64 {
        (self.x * self.x + self.y * self.y).sqrt()
    }
    pub fn perp_left(&self) -> Point {
        Point::new(-self.y, self.x)
    }
    pub fn perp_right(&self) -> Point {
        Point::new(self.y, -self.x)
    }
}

impl std::ops::Add for Point {
    type Output = Point;
    fn add(self, rhs: Point) -> Point {
        Point {
            x: self.x + rhs.x,
            y: self.y + rhs.y,
        }
    }
}
impl std::ops::Sub for Point {
    type Output = Point;
    fn sub(self, rhs: Point) -> Point {
        Point {
            x: self.x - rhs.x,
            y: self.y - rhs.y,
        }
    }
}
impl std::ops::Mul<f64> for Point {
    type Output = Point;
    fn mul(self, s: f64) -> Point {
        Point {
            x: self.x * s,
            y: self.y * s,
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct Polygon {
    pub vertices: Vec<Point>,
}

impl Polygon {
    pub fn new(vertices: Vec<Point>) -> Self {
        Self { vertices }
    }

    pub fn area(&self) -> f64 {
        let n = self.vertices.len();
        if n < 3 {
            return 0.0;
        }
        let mut area = 0.0;
        for i in 0..n {
            let j = (i + 1) % n;
            area += self.vertices[i].x * self.vertices[j].y;
            area -= self.vertices[j].x * self.vertices[i].y;
        }
        area / 2.0
    }

    pub fn ensure_ccw(&mut self) {
        if self.area() < 0.0 {
            self.vertices.reverse();
        }
    }

    pub fn ensure_cw(&mut self) {
        if self.area() > 0.0 {
            self.vertices.reverse();
        }
    }

    pub fn len(&self) -> usize {
        self.vertices.len()
    }

    pub fn is_empty(&self) -> bool {
        self.vertices.is_empty()
    }

    /// Perimeter length.
    pub fn perimeter(&self) -> f64 {
        let n = self.vertices.len();
        if n < 2 {
            return 0.0;
        }
        (0..n)
            .map(|i| self.vertices[i].distance_to(&self.vertices[(i + 1) % n]))
            .sum()
    }
}

// ---------------------------------------------------------------------------
// Offset result types
// ---------------------------------------------------------------------------

#[derive(Debug, Clone)]
pub enum OffsetResult {
    /// Single result polygon.
    Single(Polygon),
    /// Multiple disjoint result polygons.
    Multiple(Vec<Polygon>),
    /// Result degenerated to nothing.
    Empty,
}

/// Corner join style for offset.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum JoinStyle {
    /// Miter join: extend edges until they meet.
    Miter,
    /// Round join: arc at corners.
    Round,
    /// Bevel join: flat cut at corners.
    Bevel,
}

/// Cap style for open polyline offset.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CapStyle {
    /// No cap (abrupt end).
    Butt,
    /// Rounded cap (semicircle).
    Round,
    /// Square cap (extends by distance).
    Square,
}

#[derive(Debug, Clone)]
pub struct OffsetOptions {
    pub distance: f64,
    pub join: JoinStyle,
    pub cap: CapStyle,
    pub miter_limit: f64,
    pub tolerance: f64,
}

impl Default for OffsetOptions {
    fn default() -> Self {
        Self {
            distance: 0.0,
            join: JoinStyle::Round,
            cap: CapStyle::Round,
            miter_limit: 2.0,
            tolerance: 0.1,
        }
    }
}

// ---------------------------------------------------------------------------
// Polygon offset (closed path)
// ---------------------------------------------------------------------------

/// Offset a closed polygon by the given distance.
/// Positive = outward (expand), negative = inward (contract).
/// Uses the edge-intersection method: offset each edge, then intersect adjacent offset edges.
pub fn offset_polygon(polygon: &Polygon, opts: &OffsetOptions) -> OffsetResult {
    if polygon.len() < 3 || opts.distance.abs() < 1e-12 {
        return OffsetResult::Single(polygon.clone());
    }

    let mut poly = polygon.clone();
    poly.ensure_ccw();

    let n = poly.len();
    let offset = opts.distance;

    // Step 1: For each edge, compute the offset edge (as two points: point + normal * offset)
    // For a CCW polygon, perp_right gives the outward-pointing normal.
    let mut offset_edges: Vec<(Point, Point)> = Vec::with_capacity(n);
    for i in 0..n {
        let a = poly.vertices[i];
        let b = poly.vertices[(i + 1) % n];
        let edge = (b - a).normalise();
        let normal = edge.perp_right(); // outward for CCW polygon
        let shift = normal * offset;
        offset_edges.push((a + shift, b + shift));
    }

    // Step 2: For each vertex, intersect the two adjacent offset edges
    let mut result_vertices: Vec<Point> = Vec::with_capacity(n);
    for i in 0..n {
        let prev_edge = offset_edges[(i + n - 1) % n];
        let curr_edge = offset_edges[i];

        if let Some(ip) = line_line_intersect(
            prev_edge.0,
            prev_edge.1,
            curr_edge.0,
            curr_edge.1,
        ) {
            // Check miter limit
            let dist_to_vertex = ip.distance_to(&poly.vertices[i]);
            if opts.join == JoinStyle::Miter
                && dist_to_vertex > opts.miter_limit * offset.abs()
            {
                let bevel_pt1 = poly.vertices[i] + (prev_edge.1 - prev_edge.0).normalise().perp_right() * offset;
                let bevel_pt2 = poly.vertices[i] + (curr_edge.1 - curr_edge.0).normalise().perp_right() * offset;
                result_vertices.push(bevel_pt1);
                result_vertices.push(bevel_pt2);
            } else if opts.join == JoinStyle::Round {
                let normal_in = (prev_edge.1 - prev_edge.0).normalise().perp_right();
                let normal_out = (curr_edge.1 - curr_edge.0).normalise().perp_right();
                let steps = 8;
                let angle_start = normal_in.y.atan2(normal_in.x);
                let angle_end = normal_out.y.atan2(normal_out.x);
                let mut angle_diff = angle_end - angle_start;
                if angle_diff > PI {
                    angle_diff -= 2.0 * PI;
                }
                if angle_diff < -PI {
                    angle_diff += 2.0 * PI;
                }
                for s in 0..=steps {
                    let t = s as f64 / steps as f64;
                    let angle = angle_start + angle_diff * t;
                    result_vertices.push(Point::new(
                        poly.vertices[i].x + offset * angle.cos(),
                        poly.vertices[i].y + offset * angle.sin(),
                    ));
                }
            } else {
                result_vertices.push(ip);
            }
        } else {
            // Edges are parallel — just shift the vertex along the normal
            let normal = ((poly.vertices[(i + 1) % n] - poly.vertices[i])
                .normalise())
            .perp_right();
            result_vertices.push(poly.vertices[i] + normal * offset);
        }
    }

    let cleaned = clean_polygon(&result_vertices, opts.tolerance);

    if cleaned.len() < 3 {
        OffsetResult::Empty
    } else {
        OffsetResult::Single(Polygon::new(cleaned))
    }
}

/// Intersect two lines defined by (a0,a1) and (b0,b1), returning the intersection point.
fn line_line_intersect(a0: Point, a1: Point, b0: Point, b1: Point) -> Option<Point> {
    let da = a1 - a0;
    let db = b1 - b0;
    let denom = da.cross(&db);
    if denom.abs() < 1e-12 {
        return None;
    }
    let r = ((b0.x - a0.x) * db.y - (b0.y - a0.y) * db.x) / denom;
    Some(Point::new(a0.x + r * da.x, a0.y + r * da.y))
}

// ---------------------------------------------------------------------------
// Polyline offset (open path)
// ---------------------------------------------------------------------------

/// Offset an open polyline by the given distance.
/// Returns the offset vertices (left side if distance > 0).
pub fn offset_polyline_open(
    points: &[Point],
    distance: f64,
    cap: CapStyle,
    tolerance: f64,
) -> Vec<Point> {
    if points.len() < 2 {
        return points.to_vec();
    }

    let mut left = Vec::new();
    let mut right = Vec::new();
    let n = points.len();

    // Compute left and right offset polylines
    for i in 0..n {
        let normal = if i == 0 {
            let edge = (points[1] - points[0]).normalise();
            edge.perp_left()
        } else if i == n - 1 {
            let edge = (points[n - 1] - points[n - 2]).normalise();
            edge.perp_left()
        } else {
            let edge_in = (points[i] - points[i - 1]).normalise();
            let edge_out = (points[i + 1] - points[i]).normalise();
            let n_in = edge_in.perp_left();
            let n_out = edge_out.perp_left();
            let bisector = (n_in + n_out).normalise();
            let cos_half = n_in.dot(&n_out);
            if cos_half.abs() > 1e-10 {
                bisector * (distance / cos_half)
            } else {
                n_in * distance
            }
        };

        let offset = if i == 0 || i == n - 1 {
            normal * distance
        } else {
            normal
        };

        left.push(points[i] + offset);
        right.push(points[i] + offset * -1.0);
    }

    right.reverse();

    // Build result: left side + cap + right side reversed
    let mut result = left;

    // Add end cap
    match cap {
        CapStyle::Round => {
            let center = match points.last() {
                Some(p) => *p,
                None => return clean_polygon(&result, tolerance),
            };
            let start = match result.last() {
                Some(p) => *p,
                None => return clean_polygon(&result, tolerance),
            };
            let end = right[0];
            let radius = distance.abs();
            let steps = 8;
            let angle_start = (start.y - center.y).atan2(start.x - center.x);
            let angle_end = (end.y - center.y).atan2(end.x - center.x);
            let mut angle_diff = angle_end - angle_start;
            if angle_diff > PI {
                angle_diff -= 2.0 * PI;
            }
            if angle_diff < -PI {
                angle_diff += 2.0 * PI;
            }
            for s in 1..steps {
                let t = s as f64 / steps as f64;
                let angle = angle_start + angle_diff * t;
                result.push(Point::new(
                    center.x + radius * angle.cos(),
                    center.y + radius * angle.sin(),
                ));
            }
        }
        CapStyle::Square => {
            let end_dir = (points[n - 1] - points[n - 2]).normalise();
            let ext = end_dir * distance.abs();
            let last_left = match result.last() {
                Some(p) => *p,
                None => return clean_polygon(&result, tolerance),
            };
            let first_right = right[0];
            result.push(last_left + ext);
            result.push(first_right + ext);
        }
        CapStyle::Butt => { /* no extension */ }
    }

    result.extend(right);

    // Add start cap
    match cap {
        CapStyle::Round => {
            let center = points[0];
            let start = result[result.len() - 1];
            let end = result[0];
            let radius = distance.abs();
            let steps = 8;
            let angle_start = (start.y - center.y).atan2(start.x - center.x);
            let angle_end = (end.y - center.y).atan2(end.x - center.x);
            let mut angle_diff = angle_end - angle_start;
            if angle_diff > PI {
                angle_diff -= 2.0 * PI;
            }
            if angle_diff < -PI {
                angle_diff += 2.0 * PI;
            }
            for s in 1..steps {
                let t = s as f64 / steps as f64;
                let angle = angle_start + angle_diff * t;
                result.push(Point::new(
                    center.x + radius * angle.cos(),
                    center.y + radius * angle.sin(),
                ));
            }
        }
        CapStyle::Square => {
            let start_dir = (points[1] - points[0]).normalise();
            let ext = start_dir * distance.abs();
            let last_right = match result.last() {
                Some(p) => *p,
                None => return clean_polygon(&result, tolerance),
            };
            let first_left = result[0];
            result.push(last_right - ext);
            result.push(first_left - ext);
        }
        CapStyle::Butt => { /* no extension */ }
    }

    clean_polygon(&result, tolerance)
}

// ---------------------------------------------------------------------------
// Stroke expansion
// ---------------------------------------------------------------------------

/// Expand a path by a given stroke width, producing a closed polygon.
/// The result is the union of the left and right offset polylines plus caps.
pub fn stroke_to_fill(
    points: &[Point],
    stroke_width: f64,
    _join: JoinStyle,
    cap: CapStyle,
    tolerance: f64,
) -> Polygon {
    let half_width = stroke_width / 2.0;
    let left = offset_polyline_open(points, half_width, cap, tolerance);
    let mut right = offset_polyline_open(points, -half_width, cap, tolerance);
    right.reverse();

    let mut combined = left;
    combined.extend(right);

    let cleaned = clean_polygon(&combined, tolerance);
    Polygon::new(cleaned)
}

// ---------------------------------------------------------------------------
// Cleaning helpers
// ---------------------------------------------------------------------------

/// Remove degenerate consecutive points and near-duplicate points.
fn clean_polygon(points: &[Point], tolerance: f64) -> Vec<Point> {
    if points.len() < 3 {
        return points.to_vec();
    }
    let mut result: Vec<Point> = Vec::with_capacity(points.len());
    for p in points {
        if result.is_empty() || p.distance_to(result.last().expect("clean_polygon: result non-empty")) > tolerance {
            result.push(*p);
        }
    }
    // Close if not already closed
    if result.len() > 2 && result.first() == result.last() {
        result.pop();
    }
    result
}

/// Simplify a polygon using the Visvalingam-Whyatt algorithm (area-based).
pub fn simplify_polygon(points: &[Point], min_area: f64) -> Vec<Point> {
    if points.len() <= 3 {
        return points.to_vec();
    }

    let result = points.to_vec();
    let mut removed = vec![false; result.len()];

    loop {
        let n = result
            .iter()
            .enumerate()
            .filter(|(i, _)| !removed[*i])
            .count();
        if n <= 3 {
            break;
        }

        let mut min_tri_area = f64::INFINITY;
        let mut min_idx = None;

        for i in 0..result.len() {
            if removed[i] {
                continue;
            }
            let prev = prev_visible(&result, &removed, i);
            let next = next_visible(&result, &removed, i);
            if let (Some(p), Some(n)) = (prev, next) {
                let area = triangle_area(result[p], result[i], result[n]);
                if area < min_tri_area {
                    min_tri_area = area;
                    min_idx = Some(i);
                }
            }
        }

        if min_tri_area >= min_area || min_idx.is_none() {
            break;
        }

        removed[min_idx.expect("simplify_polygon: min_idx was checked")] = true;
    }

    result
        .iter()
        .enumerate()
        .filter(|(i, _)| !removed[*i])
        .map(|(_, p)| *p)
        .collect()
}

fn prev_visible(points: &[Point], removed: &[bool], from: usize) -> Option<usize> {
    let mut i = from;
    loop {
        i = (i + points.len() - 1) % points.len();
        if i == from {
            return None;
        }
        if !removed[i] {
            return Some(i);
        }
    }
}

fn next_visible(points: &[Point], removed: &[bool], from: usize) -> Option<usize> {
    let mut i = from;
    loop {
        i = (i + 1) % points.len();
        if i == from {
            return None;
        }
        if !removed[i] {
            return Some(i);
        }
    }
}

fn triangle_area(a: Point, b: Point, c: Point) -> f64 {
    ((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)).abs() * 0.5
}

// ---------------------------------------------------------------------------
// Public constructors
// ---------------------------------------------------------------------------

pub fn rect_polygon(x: f64, y: f64, w: f64, h: f64) -> Polygon {
    Polygon::new(vec![
        Point::new(x, y),
        Point::new(x + w, y),
        Point::new(x + w, y + h),
        Point::new(x, y + h),
    ])
}

pub fn circle_polygon(center: Point, radius: f64, segments: usize) -> Polygon {
    let vertices: Vec<Point> = (0..segments)
        .map(|i| {
            let angle = (i as f64 / segments as f64) * 2.0 * PI;
            Point::new(
                center.x + radius * angle.cos(),
                center.y + radius * angle.sin(),
            )
        })
        .collect();
    Polygon::new(vertices)
}

/// Library version
pub const fn version() -> &'static str {
    env!("CARGO_PKG_VERSION")
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;
    use proptest::prelude::*;

    fn pt(x: f64, y: f64) -> Point {
        Point::new(x, y)
    }

    #[test]
    fn offset_square_outward() {
        let sq = rect_polygon(0.0, 0.0, 10.0, 10.0);
        let opts = OffsetOptions {
            distance: 1.0,
            join: JoinStyle::Miter,
            ..Default::default()
        };
        match offset_polygon(&sq, &opts) {
            OffsetResult::Single(p) => {
                assert!(p.area() > sq.area());
            }
            _ => panic!("Expected single polygon"),
        }
    }

    #[test]
    fn offset_square_inward() {
        let sq = rect_polygon(0.0, 0.0, 10.0, 10.0);
        let opts = OffsetOptions {
            distance: -1.0,
            join: JoinStyle::Miter,
            ..Default::default()
        };
        match offset_polygon(&sq, &opts) {
            OffsetResult::Single(p) => {
                assert!(p.area() < sq.area());
                assert!(p.area() > 0.0);
            }
            _ => panic!("Expected single polygon"),
        }
    }

    #[test]
    fn offset_circle_expands() {
        let c = circle_polygon(pt(0.0, 0.0), 5.0, 32);
        let opts = OffsetOptions {
            distance: 2.0,
            join: JoinStyle::Round,
            ..Default::default()
        };
        match offset_polygon(&c, &opts) {
            OffsetResult::Single(p) => {
                assert!(p.area() > c.area());
            }
            _ => panic!("Expected single polygon"),
        }
    }

    #[test]
    fn offset_polyline_round_cap() {
        let pts = vec![pt(0.0, 0.0), pt(10.0, 0.0), pt(10.0, 10.0)];
        let result = offset_polyline_open(&pts, 1.0, CapStyle::Round, 0.1);
        assert!(result.len() > 4);
    }

    #[test]
    fn offset_polyline_butt_cap() {
        let pts = vec![pt(0.0, 0.0), pt(10.0, 0.0)];
        let result = offset_polyline_open(&pts, 1.0, CapStyle::Butt, 0.1);
        assert!(result.len() >= 2);
    }

    #[test]
    fn stroke_to_fill_produces_polygon() {
        let pts = vec![pt(0.0, 0.0), pt(10.0, 0.0), pt(20.0, 0.0), pt(20.0, 10.0)];
        let poly = stroke_to_fill(&pts, 2.0, JoinStyle::Round, CapStyle::Round, 0.1);
        assert!(poly.len() >= 3);
    }

    #[test]
    fn polygon_perimeter() {
        let sq = rect_polygon(0.0, 0.0, 3.0, 4.0);
        assert!((sq.perimeter() - 14.0).abs() < 1e-10);
    }

    #[test]
    fn polygon_area_ccw() {
        let mut sq = rect_polygon(0.0, 0.0, 4.0, 4.0);
        sq.ensure_ccw();
        assert!(sq.area() > 0.0);
    }

    #[test]
    fn simplify_colinear() {
        let pts = vec![pt(0.0, 0.0), pt(1.0, 0.0), pt(2.0, 0.0), pt(3.0, 0.0)];
        let simplified = simplify_polygon(&pts, 0.01);
        assert!(simplified.len() <= 3);
    }

    #[test]
    fn zero_offset_identity() {
        let sq = rect_polygon(0.0, 0.0, 5.0, 5.0);
        let opts = OffsetOptions {
            distance: 0.0,
            ..Default::default()
        };
        match offset_polygon(&sq, &opts) {
            OffsetResult::Single(p) => {
                assert!((p.area() - sq.area()).abs() < 1e-8);
            }
            _ => panic!("Expected identity"),
        }
    }

    proptest! {
        #[test]
        fn offset_area_direction(w in 2.0f64..50.0, h in 2.0f64..50.0, d in 0.1f64..10.0) {
            let sq = rect_polygon(0.0, 0.0, w, h);
            let opts = OffsetOptions { distance: d, join: JoinStyle::Miter, ..Default::default() };
            match offset_polygon(&sq, &opts) {
                OffsetResult::Single(p) => prop_assert!(p.area() > sq.area()),
                _ => prop_assert!(false, "Expected single polygon"),
            }
        }

        #[test]
        fn polyline_offset_closed(pts in prop::collection::vec(-50.0f64..50.0, 4..20).prop_map(|v| {
            let mut pairs: Vec<Point> = Vec::new();
            let mut iter = v.into_iter();
            while let Some(x) = iter.next() {
                if let Some(y) = iter.next() {
                    pairs.push(Point::new(x, y));
                }
            }
            pairs
        }), dist in 0.1f64..10.0) {
            let result = offset_polyline_open(&pts, dist, CapStyle::Round, 0.1);
            prop_assert!(result.len() >= 2);
        }
    }
}
