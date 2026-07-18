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

function weibullCDF(t: number, beta: number, eta: number): number {
  if (t <= 0) return 0;
  return 1 - Math.exp(-((t / eta) ** beta));
}

function weibullReliability(t: number, beta: number, eta: number): number {
  return Math.exp(-((t / eta) ** beta));
}

function weibullHazardRate(t: number, beta: number, eta: number): number {
  if (t <= 0) return 0;
  return (beta / eta) * ((t / eta) ** (beta - 1));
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
  let sumY2 = 0;
  for (let i = 0; i < n; i++) {
    sumX += x[i]!;
    sumY += y[i]!;
    sumXY += x[i]! * y[i]!;
    sumX2 += x[i]! * x[i]!;
    sumY2 += y[i]! * y[i]!;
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

  const { level, trend } = exponentialSmoothing(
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
