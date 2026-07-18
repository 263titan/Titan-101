interface FeatureFlags {
  CLOUD_SYNC: boolean;
  MOBILE_SYNC: boolean;
  PRODUCTION_INTEL: boolean;
}

interface AppConfig {
  PORT: number;
  DATABASE_URL: string;
  CLOUD_API_URL: string;
  CLOUD_API_KEY: string;
  JWT_SECRET: string;
  WEBHOOK_SECRET: string;
  SYNC_INTERVAL_MS: number;
  MAX_BATCH_SIZE: number;
  FEATURE_FLAGS: FeatureFlags;
}

function env(name: string, fallback = ''): string {
  return process.env[name] ?? fallback;
}

function envInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isNaN(parsed) ? fallback : parsed;
}

function envBool(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  return raw !== 'false' && raw !== '0';
}

export const config: AppConfig = {
  PORT: envInt('PORT', 8080),
  DATABASE_URL: env('DATABASE_URL', 'postgresql://localhost:5432/titan'),
  CLOUD_API_URL: env('CLOUD_API_URL', 'https://api.titan.cloud'),
  CLOUD_API_KEY: env('CLOUD_API_KEY'),
  JWT_SECRET: env('JWT_SECRET', 'dev-secret'),
  WEBHOOK_SECRET: env('WEBHOOK_SECRET', 'dev-webhook-secret'),
  SYNC_INTERVAL_MS: envInt('SYNC_INTERVAL_MS', 30_000),
  MAX_BATCH_SIZE: envInt('MAX_BATCH_SIZE', 50),
  FEATURE_FLAGS: {
    CLOUD_SYNC: envBool('TITAN_FEAT_CLOUD_SYNC', true),
    MOBILE_SYNC: envBool('TITAN_FEAT_MOBILE_SYNC', true),
    PRODUCTION_INTEL: envBool('TITAN_FEAT_INTEL', true),
  },
};
