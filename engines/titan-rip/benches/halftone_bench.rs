use criterion::{black_box, criterion_group, criterion_main, Criterion};
use titan_rip::halftone::{
    AdaptiveHalftoner, HalftoneConfig, PrintheadState, ScreeningMethod,
};
use titan_rip::simulator::{create_banded_head, create_defective_head};

fn bench_floyd_steinberg_clean(c: &mut Criterion) {
    let head = PrintheadState::new(1080, 21.2);
    let toner = AdaptiveHalftoner::new(head, HalftoneConfig::default(), 4);
    let input = vec![128u8; 1200 * 1200];

    c.bench_function("floyd_steinberg_1200x1200_clean", |b| {
        b.iter(|| {
            black_box(toner.process_smart_mask(
                black_box(&input),
                1200,
                1200,
            ))
        });
    });
}

fn bench_floyd_steinberg_defective(c: &mut Criterion) {
    let head = create_defective_head(1080, &[100, 200, 300, 400, 500], 21.2);
    let toner = AdaptiveHalftoner::new(head, HalftoneConfig::default(), 4);
    let input = vec![128u8; 1200 * 1200];

    c.bench_function("floyd_steinberg_1200x1200_defective", |b| {
        b.iter(|| {
            black_box(toner.process_smart_mask(
                black_box(&input),
                1200,
                1200,
            ))
        });
    });
}

fn bench_stucki_clean(c: &mut Criterion) {
    let head = PrintheadState::new(1080, 21.2);
    let config = HalftoneConfig {
        method: ScreeningMethod::Stucki,
        ..Default::default()
    };
    let toner = AdaptiveHalftoner::new(head, config, 4);
    let input = vec![128u8; 1200 * 1200];

    c.bench_function("stucki_1200x1200_clean", |b| {
        b.iter(|| {
            black_box(toner.process_smart_mask(
                black_box(&input),
                1200,
                1200,
            ))
        });
    });
}

fn bench_jjn_banded(c: &mut Criterion) {
    let head = create_banded_head(1080, 500, 20, 21.2);
    let config = HalftoneConfig {
        method: ScreeningMethod::JarvisJudiceNinke,
        ..Default::default()
    };
    let toner = AdaptiveHalftoner::new(head, config, 4);
    let input = vec![200u8; 800 * 800];

    c.bench_function("jjn_800x800_banded", |b| {
        b.iter(|| {
            black_box(toner.process_smart_mask(
                black_box(&input),
                800,
                800,
            ))
        });
    });
}

fn bench_cmyk_pipeline(c: &mut Criterion) {
    let head = create_defective_head(1080, &[50, 150], 21.2);
    let toner = AdaptiveHalftoner::new(head, HalftoneConfig::default(), 4);
    let cmyk = vec![128u8; 600 * 600 * 4];

    c.bench_function("cmyk_600x600_defective", |b| {
        b.iter(|| {
            black_box(toner.process_cmyk(
                black_box(&cmyk),
                600,
                600,
            ))
        });
    });
}

criterion_group!(
    benches,
    bench_floyd_steinberg_clean,
    bench_floyd_steinberg_defective,
    bench_stucki_clean,
    bench_jjn_banded,
    bench_cmyk_pipeline,
);
criterion_main!(benches);
