# TitanGeometry Engine — API Reference

## Core Types

```rust
pub struct Point { pub x: f64, pub y: f64 }
pub struct Segment { pub start: Point, pub end: Point }
pub struct BezierCubic { pub p0: Point, pub p1: Point, pub p2: Point, pub p3: Point }
pub struct Path { pub segments: Vec<PathSegment>, pub closed: bool }
pub struct BoundingBox { pub min: Point, pub max: Point }
pub struct Transform { pub matrix: [f64; 6] }  // 2D affine matrix
```

## Functions

### Path Operations

```rust
pub fn flatten_bezier(curve: &BezierCubic, tolerance: f64) -> Vec<Point>;
pub fn path_length(path: &Path) -> f64;
pub fn point_at_t(path: &Path, t: f64) -> Point;
pub fn bounding_box(path: &Path) -> BoundingBox;
pub fn point_in_polygon(point: Point, path: &Path) -> bool;
pub fn nearest_point_on_path(path: &Path, target: Point) -> (Point, f64); // (point, distance)
```

### Transforms

```rust
pub fn translate(dx: f64, dy: f64) -> Transform;
pub fn rotate(degrees: f64, origin: Point) -> Transform;
pub fn scale(sx: f64, sy: f64, origin: Point) -> Transform;
pub fn apply_transform(path: &Path, transform: &Transform) -> Path;
pub fn compose(a: &Transform, b: &Transform) -> Transform;
```

### Spatial Queries

```rust
pub struct AabbTree { /* ... */ }
impl AabbTree {
    pub fn build(paths: &[Path]) -> Self;
    pub fn query(&self, region: BoundingBox) -> Vec<usize>; // indices of intersecting paths
}
```

## N-API Bindings (Node.js / TypeScript)

```ts
import { flattenBezier, pathLength, boundingBox } from '@titan/engines/titangeometry';

const points = flattenBezier(curve, 0.1);
const length = pathLength(path);
const bbox = boundingBox(path);
```

## Error Handling

All fallible operations return `Result<T, GeometryError>`:

```rust
pub enum GeometryError {
    DegeneratePath,
    InvalidParameter(String),
    NumericalInstability,
}
```
