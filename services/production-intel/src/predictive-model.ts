// ─────────────────────────────────────────────────────────────────────────────
// ML Predictive Maintenance Model
// Weibull degradation curves, exponential smoothing, confidence intervals.
// ─────────────────────────────────────────────────────────────────────────────

export interface HealthObservation {
  timestamp: number;
  health: number;
  jobCount: number;
  operatingHours: number;
}

export interface ComponentWearModel {
  beta: number;
  eta: number;
  confidence: number;
}

export interface PredictionResult {
  component: string;
  healthPercent: number;
  estimatedHoursRemaining: number;
  confidence: number;
  severity: 'low' | 'medium' | 'high' | 'critical';
  failureProbability72h: number;
  failureProbability7d: number;
  trend: 'improving' | 'stable' | 'degrading';
  degradationRate: number;
  recommendation: string;
  lastReplacedAt?: string;
}

// ── Weibull distribution utilities ──────────────────────────────────────────

// weibullCDF(t,β,η)  = 1 - exp(-(t/η)^β)   — used offline for parameter fitting
// weibullHazardRate(t,β,η) = (β/η)·(t/η)^(β-1) — instantaneous failure rate

function weibullReliability(t: number, beta: number, eta: number): number {
  return Math.exp(-((t / eta) ** beta));
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function weibullMedianLife(beta: number, eta: number): number {
  return eta * Math.pow(-Math.log(0.5), 1 / beta);
}

// ── Exponential smoothing ──────────────────────────────────────────────────

function exponentialSmoothing(
  series: number[],
  alpha: number = 0.3,
): { level: number; trend: number; forecast: number[] } {
  if (series.length === 0) return { level: 0, trend: 0, forecast: [] };
  if (series.length === 1) return { level: series[0]!, trend: 0, forecast: [series[0]!] };

  let level = series[0]!;
  let trend = series[1]! - series[0]!;
  const forecasts: number[] = [level + trend];

  for (let i = 1; i < series.length; i++) {
    const prev = level + trend;
    level = alpha * series[i]! + (1 - alpha) * prev;
    trend = alpha * (level - prev) + (1 - alpha) * trend;
    forecasts.push(level + trend);
  }

  return { level, trend, forecast: forecasts };
}

// ── Linear regression ──────────────────────────────────────────────────────

function linearRegression(
  x: number[],
  y: number[],
): { slope: number; intercept: number; r2: number } {
  const n = x.length;
  if (n < 2) return { slope: 0, intercept: y[0] ?? 0, r2: 0 };

  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumX2 = 0;
  for (let i = 0; i < n; i++) {
    sumX += x[i]!;
    sumY += y[i]!;
    sumXY += x[i]! * y[i]!;
    sumX2 += x[i]! * x[i]!;
  }
  const denom = n * sumX2 - sumX * sumX;
  if (denom === 0) return { slope: 0, intercept: sumY / n, r2: 0 };

  const slope = (n * sumXY - sumX * sumY) / denom;
  const intercept = (sumY - slope * sumX) / n;

  const ssRes = y.reduce((s, yi, i) => s + (yi - (slope * x[i]! + intercept)) ** 2, 0);
  const meanY = sumY / n;
  const ssTot = y.reduce((s, yi) => s + (yi - meanY) ** 2, 0);
  const r2 = ssTot === 0 ? 0 : 1 - ssRes / ssTot;

  return { slope, intercept, r2 };
}

// ── Weibull parameter estimation from health history ───────────────────────

function estimateWeibullParams(
  observations: HealthObservation[],
  componentName: string,
): ComponentWearModel {
  if (observations.length < 3) {
    return { beta: 1.5, eta: 2000, confidence: 0.3 };
  }

  const healthValues = observations.map(o => o.health);
  const operatingHours = observations.map(o => o.operatingHours);

  const { slope, r2 } = linearRegression(
    operatingHours.map((_, i) => i),
    healthValues,
  );

  const degradationRate = -slope;

  const componentDefaults: Record<string, { beta: number; eta: number }> = {
    'Blade': { beta: 2.5, eta: 1500 },
    'Print Head': { beta: 1.8, eta: 3000 },
    'Media Roller': { beta: 3.0, eta: 5000 },
    'Capping Station': { beta: 2.0, eta: 2500 },
    'Wiper Blade': { beta: 2.2, eta: 1800 },
  };

  const defaults = componentDefaults[componentName] ?? { beta: 2.0, eta: 2000 };

  let beta = defaults.beta;
  let eta = defaults.eta;

  if (degradationRate > 0.05) {
    beta = 1.2 + degradationRate * 10;
    eta = (100 / degradationRate) * 0.8;
  } else if (degradationRate > 0.01) {
    beta = 2.0 + degradationRate * 5;
    eta = (100 / degradationRate);
  }

  beta = Math.max(0.5, Math.min(beta, 5.0));
  eta = Math.max(100, Math.min(eta, 10000));

  const confidence = Math.min(0.95, 0.4 + r2 * 0.4 + (observations.length / 60) * 0.15);

  return { beta, eta, confidence };
}

// ── Main prediction function ───────────────────────────────────────────────

export function predictComponentMaintenance(
  componentName: string,
  currentHealth: number,
  observations: HealthObservation[],
  lastReplacedAt?: string,
): PredictionResult {
  const wearModel = estimateWeibullParams(observations, componentName);

  const { trend } = exponentialSmoothing(
    observations.map(o => o.health),
    0.3,
  );

  const healthTrend: PredictionResult['trend'] =
    trend > 1 ? 'improving' : trend < -1 ? 'degrading' : 'stable';

  const degradationRate = Math.abs(trend);
  const currentHour = observations.length > 0
    ? observations[observations.length - 1]!.operatingHours
    : 0;

  const estimatedHoursRemaining = currentHealth > 0
    ? (currentHealth / (degradationRate || 0.05)) * 1.2
    : 0;

  const hours72 = currentHour + 72;
  const hours7d = currentHour + 168;
  const failureProb72h = 1 - weibullReliability(hours72, wearModel.beta, wearModel.eta);
  const failureProb7d = 1 - weibullReliability(hours7d, wearModel.beta, wearModel.eta);

  let severity: PredictionResult['severity'];
  if (currentHealth > 70 && failureProb72h < 0.15) severity = 'low';
  else if (currentHealth > 40 && failureProb72h < 0.4) severity = 'medium';
  else if (currentHealth > 20 || failureProb7d < 0.7) severity = 'high';
  else severity = 'critical';

  const recommendation = generateRecommendation(
    componentName,
    severity,
    currentHealth,
    degradationRate,
    healthTrend,
  );

  return {
    component: componentName,
    healthPercent: Math.round(currentHealth * 10) / 10,
    estimatedHoursRemaining: Math.round(estimatedHoursRemaining * 10) / 10,
    confidence: Math.round(wearModel.confidence * 100),
    severity,
    failureProbability72h: Math.round(failureProb72h * 1000) / 10,
    failureProbability7d: Math.round(failureProb7d * 1000) / 10,
    trend: healthTrend,
    degradationRate: Math.round(degradationRate * 10000) / 10000,
    recommendation,
    ...(lastReplacedAt ? { lastReplacedAt } : {}),
  };
}

// ── Health forecast (RUL) — TS mirror of the Rust telemetry-engine ──────────

export const HEALTH_FAILURE_FLOOR = 20;
const HOURS_30D = 720;

export interface HealthForecast {
  component: string;
  healthPercent: number;
  remainingHours: number;
  optimisticHours: number;
  pessimisticHours: number;
  confidence: number;
  failureProbability30d: number;
  slopePerHour: number;
  trend: 'improving' | 'stable' | 'degrading';
  designLifeHours: number;
}

// Mirrors `PrintheadModel` constants in telemetry-engine degradation.rs.
const HEAD_FAMILY_MODELS: Record<
  string,
  { beta: number; etaHours: number; thermalCoeff: number; dropoutCoeff: number }
> = {
  'eco-solvent': { beta: 2.4, etaHours: 4200, thermalCoeff: 0.012, dropoutCoeff: 0.02 },
  latex: { beta: 2.0, etaHours: 3600, thermalCoeff: 0.018, dropoutCoeff: 0.015 },
  uv: { beta: 2.8, etaHours: 5200, thermalCoeff: 0.01, dropoutCoeff: 0.025 },
};

export const REFERENCE_TEMPERATURE_C = 25;

/**
 * Remaining-useful-life forecast from health history. `PrintHead` predictions
 * with a `headFamily` use the per-family degradation curve; everything else
 * relies on a least-squares slope projected to the failure floor. Pure and
 * deterministic — no RNG, mirroring the Rust engine (rul.rs / degradation.rs).
 */
export function predictHealthForecast(options: {
  component: string;
  observations: HealthObservation[];
  currentHealth: number;
  currentOperatingHours: number;
  designLifeHours: number;
  headFamily?: string;
  temperatureC?: number;
  dropoutRatio?: number;
}): HealthForecast {
  const { component, observations, designLifeHours } = options;
  const currentHealth = clamp(options.currentHealth, 0, 100);
  const currentOperatingHours = Math.max(0, options.currentOperatingHours);
  const safeDesignLife = Math.max(1, designLifeHours);

  const n = observations.length;
  let slope: number;
  let fitR2: number;
  if (n >= 2) {
    const fit = linearRegression(
      observations.map((_, i) => i),
      observations.map(o => o.health),
    );
    slope = fit.slope;
    fitR2 = clamp(fit.r2, 0, 1);
  } else {
    slope = -(100 - currentHealth) / safeDesignLife;
    fitR2 = 0;
  }
  const fallbackSlope = -(100 - currentHealth) / safeDesignLife;
  const effectiveSlope = n >= 2 ? slope : fallbackSlope;
  const sampleWeight = Math.min(n, 90);

  const headModel =
    component === 'Print Head' && options.headFamily ? HEAD_FAMILY_MODELS[options.headFamily] : undefined;

  let healthPercent: number;
  let remainingHours: number;
  let confidence: number;
  let failureProbability30d: number;

  if (headModel) {
    const temperatureC = options.temperatureC ?? REFERENCE_TEMPERATURE_C;
    const dropoutRatio = clamp(options.dropoutRatio ?? 0, 0, 1);
    const thermal = Math.max(0, temperatureC - REFERENCE_TEMPERATURE_C) * headModel.thermalCoeff;
    const dropout = dropoutRatio * 100 * headModel.dropoutCoeff;
    const eta = headModel.etaHours * clamp(1 - thermal - dropout, 0.15, 1);
    const beta = headModel.beta;

    healthPercent = weibullReliability(currentOperatingHours, beta, eta) * 100;
    const medianLife = weibullMedianLife(beta, eta);
    remainingHours = Math.max(0, medianLife - currentOperatingHours);
    confidence = clamp(0.4 + (sampleWeight / 90) * 0.4 + fitR2 * 0.15, 0.3, 0.95);
    failureProbability30d = 1 - weibullReliability(currentOperatingHours + HOURS_30D, beta, eta);
  } else {
    healthPercent = currentHealth;
    remainingHours =
      effectiveSlope < -1e-9
        ? Math.max(0, (currentHealth - HEALTH_FAILURE_FLOOR) / -effectiveSlope)
        : safeDesignLife;
    remainingHours = Math.min(remainingHours, safeDesignLife * 3);
    confidence = clamp(0.2 + (sampleWeight / 90) * 0.6 + fitR2 * (sampleWeight / 90) * 0.15, 0.2, 0.95);

    const medianLife = currentOperatingHours + remainingHours;
    const beta = 2.0;
    const eta = medianLife > 0 ? medianLife / Math.pow(-Math.log(0.5), 1 / beta) : safeDesignLife;
    failureProbability30d = 1 - weibullReliability(currentOperatingHours + HOURS_30D, beta, eta);
  }

  const trend: HealthForecast['trend'] =
    slope > 0.05 ? 'improving' : slope < -0.05 ? 'degrading' : 'stable';

  return {
    component,
    healthPercent: Math.round(healthPercent * 10) / 10,
    remainingHours: Math.round(remainingHours * 10) / 10,
    optimisticHours: Math.round(remainingHours * 25) / 20,
    pessimisticHours: Math.round(remainingHours * 7) / 10,
    confidence: Math.round(confidence * 100),
    failureProbability30d: Math.round(failureProbability30d * 1000) / 10,
    slopePerHour: Math.round(slope * 10000) / 10000,
    trend,
    designLifeHours: safeDesignLife,
  };
}

// ── Recommendation engine ──────────────────────────────────────────────────

function generateRecommendation(
  component: string,
  severity: string,
  health: number,
  degradationRate: number,
  trend: PredictionResult['trend'],
): string {
  const parts: string[] = [];

  if (severity === 'critical') {
    parts.push(`URGENT: ${component} is at ${Math.round(health)}% health and requires immediate attention.`);
  } else if (severity === 'high') {
    parts.push(`${component} is degrading (${trend}). Schedule replacement within the next maintenance window.`);
  } else if (severity === 'medium') {
    parts.push(`${component} health is declining. Monitor closely and plan replacement.`);
  } else {
    parts.push(`${component} is in good condition.`);
  }

  if (degradationRate > 0.3) {
    parts.push('Abnormal wear detected — check for material or environmental issues.');
  }

  if (component === 'Blade') {
    if (health < 50) parts.push('Replace blade now to prevent material tearing and incomplete cuts.');
    else parts.push('Replace blade to maintain clean cuts and prevent material tearing.');
  } else if (component === 'Print Head') {
    if (health < 50) parts.push('Replace printhead and run calibration routine immediately.');
    else parts.push('Schedule printhead cleaning and alignment to maintain color accuracy.');
  } else if (component === 'Media Roller') {
    parts.push('Inspect rollers for wear, debris, and uneven surface damage.');
  } else if (component === 'Capping Station') {
    parts.push('Clean capping station to prevent nozzle clogging and ink drying.');
  } else if (component === 'Wiper Blade') {
    parts.push('Replace wiper blade to maintain printhead cleanliness.');
  }

  if (trend === 'improving') {
    parts.push('Health is improving — current maintenance is effective.');
  }

  return parts.join(' ');
}
