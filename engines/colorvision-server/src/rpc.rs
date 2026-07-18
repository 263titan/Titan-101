use titancolor::spectral::{SPECTRAL_BANDS, SpectralProfile};

use crate::colorvision::v1::color_vision_service_server::ColorVisionService;
use crate::colorvision::v1::*;
use crate::tables;

#[derive(Debug, Default)]
pub struct ColorVisionServiceImpl;

#[tonic::async_trait]
impl ColorVisionService for ColorVisionServiceImpl {
    async fn spectral_to_lab(
        &self,
        request: tonic::Request<SpectralToLabRequest>,
    ) -> Result<tonic::Response<SpectralToLabResponse>, tonic::Status> {
        let req = request.into_inner();

        let raw = req
            .spectrum
            .ok_or_else(|| tonic::Status::invalid_argument("Missing spectrum payload"))?;

        let profile = SpectralProfile::try_from_vec(raw.bands)
            .map_err(|e| tonic::Status::invalid_argument(format!("{e}")))?;

        let illuminant = resolve_illuminant(req.illuminant, req.custom_illuminant.as_ref())?;

        let lab = profile.to_lab(illuminant);

        Ok(tonic::Response::new(SpectralToLabResponse {
            lab: Some(LabColor {
                l: lab.l,
                a: lab.a,
                b: lab.b,
            }),
        }))
    }

    async fn estimate_spectral(
        &self,
        request: tonic::Request<SpectralEstimationRequest>,
    ) -> Result<tonic::Response<SpectralEstimationResponse>, tonic::Status> {
        let req = request.into_inner();

        let lab = match req.source_color {
            Some(spectral_estimation_request::SourceColor::Lab(l)) => titancolor::Lab {
                l: l.l as f64,
                a: l.a as f64,
                b: l.b as f64,
            },
            Some(spectral_estimation_request::SourceColor::CmykDensities(d)) => {
                if d.len() < 4 {
                    return Err(tonic::Status::invalid_argument(
                        "CMYK densities requires at least 4 bytes",
                    ));
                }
                let c = f64::from(d[0]) / 255.0;
                let m = f64::from(d[1]) / 255.0;
                let y = f64::from(d[2]) / 255.0;
                let k = f64::from(d[3]) / 255.0;
                let r = (1.0 - c) * (1.0 - k);
                let g = (1.0 - m) * (1.0 - k);
                let b = (1.0 - y) * (1.0 - k);
                titancolor::srgb_to_lab(r, g, b)
            }
            None => {
                return Err(tonic::Status::invalid_argument(
                    "Missing source_color (lab or cmyk_densities)",
                ));
            }
        };

        let substrate_reflectance = tables::get_substrate_reflectance(&req.substrate_id);

        let mut bands = [0.0f32; SPECTRAL_BANDS];
        let l_norm = (lab.l / 100.0).clamp(0.0, 1.0) as f32;

        for i in 0..SPECTRAL_BANDS {
            let chroma_factor = 1.0 + 0.001 * ((lab.a * lab.a + lab.b * lab.b).sqrt() as f32);
            bands[i] = (substrate_reflectance[i] * l_norm * chroma_factor).clamp(0.0, 1.0);
        }

        let confidence = if req.substrate_id.is_empty() {
            0.6
        } else {
            0.85
        };

        Ok(tonic::Response::new(SpectralEstimationResponse {
            estimated_spectrum: Some(SpectralVector {
                bands: bands.to_vec(),
            }),
            confidence_score: confidence,
        }))
    }

    async fn evaluate_metamerism(
        &self,
        request: tonic::Request<MetamerismRequest>,
    ) -> Result<tonic::Response<MetamerismResponse>, tonic::Status> {
        let req = request.into_inner();

        let ref_raw = req
            .reference_spectrum
            .ok_or_else(|| tonic::Status::invalid_argument("Missing reference_spectrum"))?;
        let samp_raw = req
            .sample_spectrum
            .ok_or_else(|| tonic::Status::invalid_argument("Missing sample_spectrum"))?;

        let ref_profile = SpectralProfile::try_from_vec(ref_raw.bands)
            .map_err(|e| tonic::Status::invalid_argument(format!("{e}")))?;
        let samp_profile = SpectralProfile::try_from_vec(samp_raw.bands)
            .map_err(|e| tonic::Status::invalid_argument(format!("{e}")))?;

        let illuminants = if req.test_illuminants.is_empty() {
            vec![
                StandardIlluminant::D50 as i32,
                StandardIlluminant::D65 as i32,
                StandardIlluminant::F11 as i32,
            ]
        } else {
            req.test_illuminants
        };

        let mut results = Vec::with_capacity(illuminants.len());
        let mut passes = true;

        for ill_val in &illuminants {
            let ill_enum =
                StandardIlluminant::try_from(*ill_val).unwrap_or(StandardIlluminant::D50);
            let spd = resolve_illuminant_spd(ill_enum)
                .map_err(|e| tonic::Status::internal(format!("{e}")))?;

            let lab_ref = ref_profile.to_lab(spd);
            let lab_samp = samp_profile.to_lab(spd);
            let de = lab_ref.delta_e_2000(&lab_samp);

            if de > 2.0 {
                passes = false;
            }

            results.push(MetamerismResult {
                illuminant: ill_enum.into(),
                delta_e_2000: de,
            });
        }

        Ok(tonic::Response::new(MetamerismResponse {
            results,
            passes_threshold: passes,
        }))
    }

    async fn optimize_ink_recipe(
        &self,
        request: tonic::Request<OptimizeInkRecipeRequest>,
    ) -> Result<tonic::Response<OptimizeInkRecipeResponse>, tonic::Status> {
        let req = request.into_inner();

        let raw_target = req
            .target_spectrum
            .ok_or_else(|| tonic::Status::invalid_argument("Missing target_spectrum"))?;
        let target = SpectralProfile::try_from_vec(raw_target.bands)
            .map_err(|e| tonic::Status::invalid_argument(format!("{e}")))?;

        let substrate_reflectance = tables::get_substrate_reflectance(&req.substrate_id);
        let substrate = titancolor::spectral_optimizer::Substrate {
            reflectance: substrate_reflectance,
            surface_r1: 0.04,
        };

        let mut config = titancolor::spectral_optimizer::OptimizerConfig::default();
        if req.total_ink_limit > 0.0 {
            config.total_ink_limit = req.total_ink_limit;
        }
        if req.channel_limit > 0.0 {
            config.channel_limit = req.channel_limit;
        }
        if req.max_iterations > 0 {
            config.max_iterations = req.max_iterations as usize;
        }

        let result = titancolor::spectral_optimizer::optimize(&target, &substrate, &config)
            .map_err(|e| tonic::Status::internal(format!("Optimization failed: {e}")))?;

        let r = result.recipe;
        let mi = &result.metameric;

        Ok(tonic::Response::new(OptimizeInkRecipeResponse {
            recipe: Some(InkRecipe {
                cyan: r[0],
                magenta: r[1],
                yellow: r[2],
                key: r[3],
                orange: r[4],
                green: r[5],
                violet: r[6],
            }),
            predicted_spectrum: Some(SpectralVector {
                bands: result.predicted.bands.to_vec(),
            }),
            spectral_rms: result.spectral_rms,
            delta_e_2000: result.delta_e_d65,
            metameric_index: Some(MetamericIndex {
                delta_e_d65: mi.delta_e_per_illuminant[0],
                delta_e_d50: mi.delta_e_per_illuminant[1],
                delta_e_a: mi.delta_e_per_illuminant[2],
                delta_e_f11: mi.delta_e_per_illuminant[3],
                max_delta_e: mi.max_delta_e,
                is_metameric: mi.is_metameric,
            }),
            total_ink_coverage: result.total_ink,
            iterations: result.iterations as u32,
            converged: result.converged,
        }))
    }

    async fn health_check(
        &self,
        _request: tonic::Request<HealthCheckRequest>,
    ) -> Result<tonic::Response<HealthCheckResponse>, tonic::Status> {
        Ok(tonic::Response::new(HealthCheckResponse {
            healthy: true,
            version: env!("CARGO_PKG_VERSION").to_string(),
        }))
    }
}

#[allow(clippy::result_large_err)]
fn resolve_illuminant(
    ill: i32,
    custom: Option<&CustomIlluminant>,
) -> Result<&'static [f32; SPECTRAL_BANDS], tonic::Status> {
    let ill_enum = StandardIlluminant::try_from(ill).unwrap_or(StandardIlluminant::D50);
    match ill_enum {
        StandardIlluminant::D50 => Ok(&titancolor::spectral::ILLUMINANT_D50),
        StandardIlluminant::D65 => Ok(&titancolor::spectral::ILLUMINANT_D65),
        StandardIlluminant::F11 => Ok(&titancolor::spectral::ILLUMINANT_F11),
        StandardIlluminant::Led3000k => Ok(&titancolor::spectral::ILLUMINANT_LED_3000K),
        StandardIlluminant::Custom => {
            let c = custom.ok_or_else(|| {
                tonic::Status::invalid_argument(
                    "CUSTOM illuminant requires spectral_power_distribution",
                )
            })?;
            let spd = c
                .spectral_power_distribution
                .as_ref()
                .ok_or_else(|| tonic::Status::invalid_argument("Missing custom SPD"))?;
            if spd.bands.len() != SPECTRAL_BANDS {
                return Err(tonic::Status::invalid_argument(format!(
                    "Custom illuminant requires {} bands, got {}",
                    SPECTRAL_BANDS,
                    spd.bands.len()
                )));
            }
            let mut boxed = Box::new([0.0f32; SPECTRAL_BANDS]);
            for (i, &v) in spd.bands.iter().enumerate().take(SPECTRAL_BANDS) {
                boxed[i] = v;
            }
            Ok(Box::leak(boxed))
        }
        StandardIlluminant::Unspecified => Ok(&titancolor::spectral::ILLUMINANT_D50),
    }
}

fn resolve_illuminant_spd(
    ill: StandardIlluminant,
) -> Result<&'static [f32; SPECTRAL_BANDS], titancolor::spectral::ColorError> {
    match ill {
        StandardIlluminant::D50 => Ok(&titancolor::spectral::ILLUMINANT_D50),
        StandardIlluminant::D65 => Ok(&titancolor::spectral::ILLUMINANT_D65),
        StandardIlluminant::F11 => Ok(&titancolor::spectral::ILLUMINANT_F11),
        StandardIlluminant::Led3000k => Ok(&titancolor::spectral::ILLUMINANT_LED_3000K),
        _ => Ok(&titancolor::spectral::ILLUMINANT_D50),
    }
}
