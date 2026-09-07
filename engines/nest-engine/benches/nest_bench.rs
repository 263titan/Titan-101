use criterion::{Criterion, criterion_group, criterion_main};
use nest_engine::nest::{NestShape, nest_true_shape};
use std::hint::black_box;

fn make_squares(n: usize) -> Vec<NestShape> {
    (0..n)
        .map(|i| NestShape {
            id: i as u32,
            contour: vec![(-10.0, -10.0), (10.0, -10.0), (10.0, 10.0), (-10.0, 10.0)],
            allow_rotation: true,
            spacing_mm: 2.0,
            grain_lock: None,
            priority: 0,
            label: None,
        })
        .collect()
}

fn bench_nest_10(c: &mut Criterion) {
    let shapes = make_squares(10);
    c.bench_function("nest_10_squares", |b| {
        b.iter(|| nest_true_shape(black_box(&shapes), 1200.0, 1, 90.0))
    });
}

fn bench_nest_50(c: &mut Criterion) {
    let shapes = make_squares(50);
    c.bench_function("nest_50_squares", |b| {
        b.iter(|| nest_true_shape(black_box(&shapes), 1200.0, 1, 90.0))
    });
}

criterion_group!(benches, bench_nest_10, bench_nest_50);
criterion_main!(benches);
