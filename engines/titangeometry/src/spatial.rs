//! Spatial indexing — simple grid-based AABB lookup for path intersection testing.
use crate::bounds::{BoundingBox, path_bounds};
use crate::types::Path;

pub struct AabbTree {
    cells: std::collections::HashMap<(i32, i32), Vec<usize>>,
    bounds: Vec<BoundingBox>,
    cell_size: f64,
}

impl AabbTree {
    pub fn build(paths: &[Path], cell_size: f64) -> Self {
        let mut tree = Self {
            cells: Default::default(),
            bounds: Vec::with_capacity(paths.len()),
            cell_size,
        };
        for (i, path) in paths.iter().enumerate() {
            let bb = path_bounds(path);
            tree.bounds.push(bb);
            let (x0, y0) = (
                (bb.min.x / cell_size).floor() as i32,
                (bb.min.y / cell_size).floor() as i32,
            );
            let (x1, y1) = (
                (bb.max.x / cell_size).ceil() as i32,
                (bb.max.y / cell_size).ceil() as i32,
            );
            for cx in x0..=x1 {
                for cy in y0..=y1 {
                    tree.cells.entry((cx, cy)).or_default().push(i);
                }
            }
        }
        tree
    }

    pub fn query(&self, region: &BoundingBox) -> Vec<usize> {
        let (x0, y0) = (
            (region.min.x / self.cell_size).floor() as i32,
            (region.min.y / self.cell_size).floor() as i32,
        );
        let (x1, y1) = (
            (region.max.x / self.cell_size).ceil() as i32,
            (region.max.y / self.cell_size).ceil() as i32,
        );
        let mut result = std::collections::HashSet::new();
        for cx in x0..=x1 {
            for cy in y0..=y1 {
                if let Some(indices) = self.cells.get(&(cx, cy)) {
                    for &i in indices {
                        if self.bounds[i].intersects(region) {
                            result.insert(i);
                        }
                    }
                }
            }
        }
        result.into_iter().collect()
    }
}
