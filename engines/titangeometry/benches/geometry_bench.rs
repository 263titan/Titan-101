use criterion::{Criterion, criterion_group, criterion_main};
use std::hint::black_box;
use titangeometry::bezier::flatten_bezier;
use titangeometry::types::{BezierCubic, Point};

fn bench_flatten(c: &mut Criterion) {
    let curve = BezierCubic::new(
        Point::new(0.0, 0.0),
        Point::new(0.0, 100.0),
        Point::new(100.0, 100.0),
        Point::new(100.0, 0.0),
    );
    c.bench_function("flatten_bezier_0.1", |b| {
        b.iter(|| flatten_bezier(black_box(&curve), 0.1))
    });
    c.bench_function("flatten_bezier_0.01", |b| {
        b.iter(|| flatten_bezier(black_box(&curve), 0.01))
    });
}

criterion_group!(benches, bench_flatten);
criterion_main!(benches);
