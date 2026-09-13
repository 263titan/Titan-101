// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// @titan/production-intel â€” AI/ML Analytics Brain of Titan Production Suite
// Provides predictive analytics, throughput optimization, cost analysis,
// device health monitoring, job scheduling intelligence, and spectral
// inference physics models for inline camera color correction.
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

import * as grpc from '@grpc/grpc-js';
import http from 'http';
import os from 'os';
import path from 'path';
import fs from 'fs';
import {
createLogger,
  generateId,
  now,
  SERVICE_PORTS,
  getHealthCheckPort,
} from '@titan/common';
import {
  SPECTRAL_BANDS,
  OBSERVER_X_36,
  OBSERVER_Y_36,
  OBSERVER_Z_36,
  ILLUMINANT_D50_36,
  ILLUMINANT_D65_36,
  ILLUMINANT_A_36,
  ILLUMINANT_F11_36,
  SPECTRAL_WAVELENGTHS_36NM,
} from '@titan/common';
import type { JobStatus, JobType, JobPriority, JobCost, DeviceState } from '@titan/common';
import { predictComponentMaintenance } from './predictive-model';
import { predictHealthForecast, REFERENCE_TEMPERATURE_C } from './predictive-model';
import type { HealthObservation } from './predictive-model';
import { HealthStore } from './health-store.js';
import { scoreNestingEfficiency, optimizeNesting, scoreBatchNesting } from './nesting-engine';
import type { NestingJob } from './nesting-engine';

// â”€â”€ Physics Model Database â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// Kubelka-Munk two-constant absorption/scattering coefficients for common
// ink/substrate combinations. Used by ai_spectro.rs and inline_camera.rs.

interface InkAbsorptionProfile {
  inkType: string;
  substrate: string;
  /** Absorption coefficient K(λ) at 380–730nm, 10nm steps, 36 values */
  absorption: number[];
  /** Scattering coefficient S(λ) at 380–730nm, 10nm steps, 36 values */
  scattering: number[];
  /** Typical solid ink density */
  solidDensity: number;
  /** Dot gain at 50% halftone (percent) */
  dotGainAt50: number;
  /** Tint reduction curve multiplier */
  tintCurveMultiplier: number;
}

interface SubstrateProfile {
  name: string;
  /** Spectral reflectance of bare substrate, 36 values (380–730 nm) */
  reflectance: number[];
  /** Brightness (ISO 2471) */
  brightness: number;
  /** Whiteness CIE */
  whiteness: number;
  /** OBA (Optical Brightening Agent) flag */
  hasOBA: boolean;
  /** Grammage gsm */
  gsm: number;
  /** Opacity percent */
  opacity: number;
}

interface MultiFluxSolverConfig {
  /** Number of scattering orders to simulate */
  maxScatteringOrders: number;
  /** Convergence threshold for iterative solve */
  convergenceThreshold: number;
  /** Max iterations */
  maxIterations: number;
  /** Illuminant: D50, D65, A, F11 */
  defaultIlluminant: string;
  /** Observer: 1931_2DEG, 1964_10DEG */
  defaultObserver: string;
}

const INK_PROFILES: InkAbsorptionProfile[] = [
  {
    inkType: 'eco-solvent-cyan', substrate: 'vinyl',
    absorption: [0.021, 0.021, 0.021, 0.019, 0.017, 0.016, 0.018, 0.022,
      0.028, 0.036, 0.048, 0.065, 0.088, 0.118, 0.155, 0.192,
      0.225, 0.248, 0.255, 0.245, 0.22, 0.185, 0.148, 0.112,
      0.082, 0.058, 0.04, 0.028, 0.02, 0.015, 0.012, 0.01,
      0.009, 0.009, 0.009, 0.009],
    scattering: [0.18, 0.18, 0.18, 0.17, 0.16, 0.15, 0.14, 0.13,
      0.12, 0.11, 0.1, 0.09, 0.085, 0.08, 0.075, 0.07,
      0.065, 0.06, 0.058, 0.055, 0.05, 0.048, 0.045, 0.04,
      0.038, 0.035, 0.032, 0.03, 0.028, 0.025, 0.023, 0.02,
      0.018, 0.018, 0.018, 0.018],
    solidDensity: 1.45, dotGainAt50: 22, tintCurveMultiplier: 1.0,
  },
  {
    inkType: 'eco-solvent-magenta', substrate: 'vinyl',
    absorption: [0.155, 0.155, 0.155, 0.192, 0.225, 0.248, 0.255, 0.245,
      0.22, 0.185, 0.148, 0.112, 0.082, 0.058, 0.04, 0.028,
      0.02, 0.015, 0.012, 0.01, 0.009, 0.01, 0.012, 0.015,
      0.018, 0.022, 0.028, 0.036, 0.048, 0.065, 0.088, 0.118,
      0.155, 0.155, 0.155, 0.155],
    scattering: [0.065, 0.065, 0.065, 0.06, 0.055, 0.05, 0.048, 0.045,
      0.04, 0.038, 0.035, 0.032, 0.03, 0.028, 0.025, 0.023,
      0.02, 0.018, 0.017, 0.016, 0.015, 0.014, 0.013, 0.012,
      0.011, 0.01, 0.009, 0.008, 0.007, 0.006, 0.005, 0.005,
      0.004, 0.004, 0.004, 0.004],
    solidDensity: 1.52, dotGainAt50: 24, tintCurveMultiplier: 1.0,
  },
  {
    inkType: 'eco-solvent-yellow', substrate: 'vinyl',
    absorption: [0.009, 0.009, 0.009, 0.01, 0.012, 0.015, 0.018, 0.022,
      0.028, 0.036, 0.048, 0.065, 0.088, 0.118, 0.155, 0.192,
      0.225, 0.248, 0.255, 0.245, 0.22, 0.185, 0.148, 0.112,
      0.082, 0.058, 0.04, 0.028, 0.02, 0.015, 0.012, 0.01,
      0.009, 0.009, 0.009, 0.009],
    scattering: [0.22, 0.22, 0.22, 0.21, 0.2, 0.19, 0.18, 0.17,
      0.16, 0.15, 0.14, 0.13, 0.12, 0.11, 0.1, 0.095,
      0.09, 0.085, 0.08, 0.075, 0.07, 0.065, 0.06, 0.055,
      0.05, 0.045, 0.04, 0.035, 0.03, 0.028, 0.025, 0.022,
      0.02, 0.02, 0.02, 0.02],
    solidDensity: 1.10, dotGainAt50: 20, tintCurveMultiplier: 1.0,
  },
  {
    inkType: 'eco-solvent-black', substrate: 'vinyl',
    absorption: [0.28, 0.28, 0.28, 0.28, 0.278, 0.275, 0.272, 0.268,
      0.262, 0.255, 0.248, 0.24, 0.232, 0.224, 0.215, 0.205,
      0.195, 0.185, 0.175, 0.165, 0.155, 0.148, 0.14, 0.132,
      0.125, 0.118, 0.112, 0.105, 0.098, 0.092, 0.086, 0.08,
      0.075, 0.075, 0.075, 0.075],
    scattering: [0.04, 0.04, 0.04, 0.038, 0.036, 0.035, 0.034, 0.032,
      0.03, 0.028, 0.026, 0.024, 0.022, 0.02, 0.018, 0.017,
      0.016, 0.015, 0.014, 0.013, 0.012, 0.011, 0.01, 0.009,
      0.008, 0.007, 0.006, 0.006, 0.005, 0.005, 0.004, 0.004,
      0.003, 0.003, 0.003, 0.003],
    solidDensity: 1.85, dotGainAt50: 26, tintCurveMultiplier: 1.0,
  },
  {
    inkType: 'latex-cyan', substrate: 'paper',
    absorption: [0.018, 0.018, 0.018, 0.016, 0.014, 0.013, 0.015, 0.019,
      0.024, 0.032, 0.043, 0.058, 0.078, 0.105, 0.138, 0.172,
      0.202, 0.222, 0.228, 0.218, 0.196, 0.165, 0.132, 0.1,
      0.073, 0.052, 0.036, 0.025, 0.018, 0.013, 0.011, 0.009,
      0.008, 0.008, 0.008, 0.008],
    scattering: [0.2, 0.2, 0.2, 0.19, 0.18, 0.17, 0.16, 0.15,
      0.14, 0.13, 0.12, 0.11, 0.1, 0.095, 0.09, 0.085,
      0.08, 0.075, 0.07, 0.065, 0.06, 0.055, 0.05, 0.045,
      0.04, 0.038, 0.035, 0.032, 0.03, 0.028, 0.025, 0.022,
      0.02, 0.02, 0.02, 0.02],
    solidDensity: 1.38, dotGainAt50: 18, tintCurveMultiplier: 0.95,
  },
  {
    inkType: 'latex-magenta', substrate: 'paper',
    absorption: [0.138, 0.138, 0.138, 0.172, 0.202, 0.222, 0.228, 0.218,
      0.196, 0.165, 0.132, 0.1, 0.073, 0.052, 0.036, 0.025,
      0.018, 0.013, 0.011, 0.009, 0.008, 0.009, 0.01, 0.013,
      0.016, 0.019, 0.024, 0.032, 0.043, 0.058, 0.078, 0.105,
      0.138, 0.138, 0.138, 0.138],
    scattering: [0.075, 0.075, 0.075, 0.07, 0.065, 0.06, 0.055, 0.05,
      0.048, 0.045, 0.04, 0.038, 0.035, 0.032, 0.03, 0.028,
      0.025, 0.023, 0.02, 0.018, 0.017, 0.016, 0.015, 0.014,
      0.013, 0.012, 0.011, 0.01, 0.009, 0.008, 0.007, 0.006,
      0.005, 0.005, 0.005, 0.005],
    solidDensity: 1.48, dotGainAt50: 20, tintCurveMultiplier: 0.95,
  },
  {
    inkType: 'latex-yellow', substrate: 'paper',
    absorption: [0.008, 0.008, 0.008, 0.009, 0.01, 0.013, 0.016, 0.019,
      0.024, 0.032, 0.043, 0.058, 0.078, 0.105, 0.138, 0.172,
      0.202, 0.222, 0.228, 0.218, 0.196, 0.165, 0.132, 0.1,
      0.073, 0.052, 0.036, 0.025, 0.018, 0.013, 0.011, 0.009,
      0.008, 0.008, 0.008, 0.008],
    scattering: [0.24, 0.24, 0.24, 0.23, 0.22, 0.21, 0.2, 0.19,
      0.18, 0.17, 0.16, 0.15, 0.14, 0.13, 0.12, 0.115,
      0.11, 0.1, 0.095, 0.09, 0.085, 0.08, 0.075, 0.07,
      0.065, 0.06, 0.055, 0.05, 0.045, 0.04, 0.035, 0.03,
      0.028, 0.028, 0.028, 0.028],
    solidDensity: 1.05, dotGainAt50: 17, tintCurveMultiplier: 0.95,
  },
  {
    inkType: 'latex-black', substrate: 'paper',
    absorption: [0.26, 0.26, 0.26, 0.26, 0.258, 0.255, 0.252, 0.248,
      0.242, 0.235, 0.228, 0.22, 0.212, 0.204, 0.195, 0.185,
      0.175, 0.165, 0.155, 0.148, 0.14, 0.132, 0.125, 0.118,
      0.11, 0.104, 0.098, 0.092, 0.086, 0.08, 0.075, 0.07,
      0.065, 0.065, 0.065, 0.065],
    scattering: [0.045, 0.045, 0.045, 0.042, 0.04, 0.038, 0.036, 0.034,
      0.032, 0.03, 0.028, 0.026, 0.024, 0.022, 0.02, 0.018,
      0.017, 0.016, 0.015, 0.014, 0.013, 0.012, 0.011, 0.01,
      0.009, 0.008, 0.007, 0.006, 0.006, 0.005, 0.005, 0.004,
      0.003, 0.003, 0.003, 0.003],
    solidDensity: 1.75, dotGainAt50: 23, tintCurveMultiplier: 0.95,
  },
  {
    inkType: 'uv-cyan', substrate: 'acrylic',
    absorption: [0.022, 0.022, 0.022, 0.02, 0.018, 0.017, 0.019, 0.023,
      0.029, 0.037, 0.05, 0.068, 0.092, 0.124, 0.162, 0.2,
      0.235, 0.258, 0.265, 0.255, 0.228, 0.192, 0.154, 0.118,
      0.085, 0.06, 0.042, 0.03, 0.022, 0.016, 0.013, 0.011,
      0.01, 0.01, 0.01, 0.01],
    scattering: [0.15, 0.15, 0.15, 0.14, 0.13, 0.12, 0.11, 0.1,
      0.095, 0.09, 0.085, 0.08, 0.075, 0.07, 0.065, 0.06,
      0.055, 0.052, 0.05, 0.048, 0.045, 0.042, 0.04, 0.038,
      0.035, 0.032, 0.03, 0.028, 0.025, 0.022, 0.02, 0.018,
      0.016, 0.016, 0.016, 0.016],
    solidDensity: 1.55, dotGainAt50: 25, tintCurveMultiplier: 1.05,
  },
  {
    inkType: 'uv-magenta', substrate: 'acrylic',
    absorption: [0.162, 0.162, 0.162, 0.2, 0.235, 0.258, 0.265, 0.255,
      0.228, 0.192, 0.154, 0.118, 0.085, 0.06, 0.042, 0.03,
      0.022, 0.016, 0.013, 0.011, 0.01, 0.011, 0.013, 0.016,
      0.019, 0.023, 0.029, 0.037, 0.05, 0.068, 0.092, 0.124,
      0.162, 0.162, 0.162, 0.162],
    scattering: [0.06, 0.06, 0.06, 0.055, 0.05, 0.048, 0.045, 0.042,
      0.04, 0.038, 0.035, 0.032, 0.03, 0.028, 0.025, 0.023,
      0.02, 0.018, 0.017, 0.016, 0.015, 0.014, 0.013, 0.012,
      0.011, 0.01, 0.009, 0.008, 0.007, 0.006, 0.005, 0.005,
      0.004, 0.004, 0.004, 0.004],
    solidDensity: 1.60, dotGainAt50: 27, tintCurveMultiplier: 1.05,
  },
];

const SUBSTRATE_PROFILES: SubstrateProfile[] = [
  {
    name: 'Calendered Vinyl (3M IJ180)',
    reflectance: [0.92, 0.92, 0.92, 0.92, 0.925, 0.93, 0.935, 0.94,
      0.945, 0.95, 0.952, 0.955, 0.958, 0.96, 0.962, 0.964,
      0.965, 0.966, 0.967, 0.968, 0.97, 0.971, 0.972, 0.973,
      0.974, 0.975, 0.976, 0.977, 0.978, 0.979, 0.98, 0.981,
      0.982, 0.982, 0.982, 0.982],
    brightness: 95, whiteness: 130, hasOBA: true, gsm: 136, opacity: 98,
  },
  {
    name: 'Inkjet Paper (Premium Glossy)',
    reflectance: [0.95, 0.95, 0.95, 0.952, 0.955, 0.96, 0.965, 0.97,
      0.975, 0.98, 0.982, 0.985, 0.988, 0.99, 0.992, 0.993,
      0.994, 0.995, 0.996, 0.997, 0.998, 0.998, 0.999, 0.999,
      1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0,
      1.0, 1.0, 1.0, 1.0],
    brightness: 97, whiteness: 155, hasOBA: true, gsm: 260, opacity: 99,
  },
  {
    name: 'Canvas (Polyester)',
    reflectance: [0.88, 0.88, 0.88, 0.882, 0.885, 0.89, 0.895, 0.9,
      0.905, 0.91, 0.912, 0.915, 0.918, 0.92, 0.922, 0.924,
      0.925, 0.926, 0.927, 0.928, 0.93, 0.931, 0.932, 0.933,
      0.934, 0.935, 0.936, 0.937, 0.938, 0.939, 0.94, 0.941,
      0.942, 0.942, 0.942, 0.942],
    brightness: 89, whiteness: 110, hasOBA: false, gsm: 380, opacity: 100,
  },
  {
    name: 'Corrugated Board',
    reflectance: [0.72, 0.72, 0.72, 0.725, 0.73, 0.735, 0.74, 0.745,
      0.75, 0.755, 0.76, 0.765, 0.77, 0.775, 0.78, 0.785,
      0.79, 0.795, 0.8, 0.805, 0.81, 0.815, 0.82, 0.825,
      0.83, 0.835, 0.84, 0.845, 0.85, 0.855, 0.86, 0.865,
      0.87, 0.87, 0.87, 0.87],
    brightness: 72, whiteness: 85, hasOBA: false, gsm: 450, opacity: 100,
  },
  {
    name: 'Backlit Film (PET)',
    reflectance: [0.9, 0.9, 0.9, 0.905, 0.91, 0.915, 0.92, 0.925,
      0.93, 0.935, 0.937, 0.94, 0.942, 0.945, 0.947, 0.948,
      0.949, 0.95, 0.951, 0.952, 0.953, 0.954, 0.955, 0.956,
      0.957, 0.958, 0.959, 0.96, 0.961, 0.962, 0.963, 0.964,
      0.965, 0.965, 0.965, 0.965],
    brightness: 92, whiteness: 140, hasOBA: true, gsm: 180, opacity: 88,
  },
];

const MULTI_FLUX_CONFIG: MultiFluxSolverConfig = {
  maxScatteringOrders: 8,
  convergenceThreshold: 0.001,
  maxIterations: 50,
  defaultIlluminant: 'D50',
  defaultObserver: '1931_2DEG',
};

const CIE_36Observer = {
  wavelengths: [...SPECTRAL_WAVELENGTHS_36NM],
  x: [...OBSERVER_X_36],
  y: [...OBSERVER_Y_36],
  z: [...OBSERVER_Z_36],
} as const;
// Legacy alias — all pipelines now use 36-band (380–730 nm); keep old name for compatibility.
const CIE_31Observer = CIE_36Observer;

const ILLUMINANTS: Record<string, number[]> = {
  D50: [...ILLUMINANT_D50_36],
  D65: [...ILLUMINANT_D65_36],
  A: [...ILLUMINANT_A_36],
  F11: [...ILLUMINANT_F11_36],
};

const log = createLogger('production-intel');
const PORT = SERVICE_PORTS.PRODUCTION_INTEL;

// â”€â”€ Deterministic PRNG (mulberry32) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// Used instead of Math.random for reproducible seeded data generation.
function mulberry32(seed: number): () => number {
  let s = seed;
  return () => {
    s |= 0;
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rng = mulberry32(20260714);

function randInt(min: number, max: number): number {
  return Math.floor(rng() * (max - min + 1)) + min;
}

function randFloat(min: number, max: number, decimals = 2): number {
  const val = rng() * (max - min) + min;
  const factor = 10 ** decimals;
  return Math.round(val * factor) / factor;
}

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)]!;
}

// â”€â”€ Internal interfaces â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

interface StoredJob {
  id: string;
  title: string;
  status: JobStatus;
  type: JobType;
  deviceId?: string;
  priority: JobPriority;
  materialType: string;
  cost?: JobCost;
  durationMinutes: number;
  cutDistanceMeters: number;
  inkConsumedMl: number;
  startedAt?: string;
  createdAt: string;
  completedAt?: string;
}

interface StoredDevice {
  id: string;
  name: string;
  vendor: string;
  model: string;
  type: 'printer' | 'cutter' | 'print-and-cut';
  status: DeviceState;
  inkLevels: Array<{ channel: string; percentRemaining: number }>;
  headHealth: number;
  bladeHealth: number;
  rollerHealth: number;
  totalJobs: number;
  totalCutMeters: number;
  totalInkMl: number;
  lastMaintenanceAt?: string;
  errorCount24h: number;
  recentJobTimes: number[];
}

interface DeviceHealthEntry {
  deviceId: string;
  health: number;
  trend: 'improving' | 'stable' | 'degrading';
  avgJobTimeMinutes: number;
}

// â”€â”€ Wear rate constants â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

const DEVICE_HOURLY_RATE_CENTS: Record<string, number> = {
  'roland-vg2-640': 850,
  'mimaki-jv300-160': 750,
  'roland-gx-24': 500,
  'hp-latex-700w': 950,
  'graphtec-CE7000': 550,
};

/** Design life (hours) per component — mirrors defaults in predictive-model.ts. */
const COMPONENT_DESIGN_LIFE_HOURS: Record<string, number> = {
  'Print Head': 3000,
  'Blade': 1500,
  'Media Roller': 5000,
  'Capping Station': 2500,
  'Wiper Blade': 1800,
};

/** Seeded devices mapped to their printhead ink family (degradation.rs curves). */
const DEVICE_HEAD_FAMILIES: Record<string, string> = {
  'roland-vg2-640': 'eco-solvent',
  'mimaki-jv300-160': 'eco-solvent',
  'hp-latex-700w': 'latex',
};

const MATERIAL_TYPES = ['vinyl', 'canvas', 'paper', 'film', 'leather', 'acrylic', 'wood-veneer'];
const JOB_TITLES = [
  'Banner Print - Trade Show', 'Vehicle Wrap - Fleet #12', 'Window Decal Set - Retail',
  'Poster Campaign - Q3 Promo', 'Sign Board - Warehouse A', 'Floor Graphic - Lobby',
  'Wall Mural - Reception', 'Sticker Sheet - Merch', 'Backlit Film - Retail Display',
  'Heat Transfer - Apparel Batch', 'Channel Letter Fill - Exterior', 'Cut Plot - Stencil Kit',
  'Lamination Pass - Archive', 'Proof Print - Client Review', 'Rush Order - Event Banner',
  'Menu Board - Restaurant', 'Safety Signage - Plant Floor', 'Wayfinding Set - Campus',
  'Trade Show Collateral', 'Pop-up Display Graphics', 'Packaging Proof - Box Art',
  'Aerial Banner - Sponsor', 'Boat Wrap - CUSTOM-07', 'Retail Price Tags - Holiday',
  'Interior Decor Panels', 'Architectural Film - Lobby', 'Bus Shelter Poster',
  'Subway Card Poster', 'Trophy Engraving Plate', 'Name Badge Run - Conference',
];

// â”€â”€ Seed data generators â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function generateDevices(): StoredDevice[] {
  return [
    {
      id: 'roland-vg2-640', name: 'Roland VG2-640', vendor: 'Roland', model: 'VG2-640',
      type: 'printer', status: 'idle',
      inkLevels: [
        { channel: 'Cyan', percentRemaining: 78 },
        { channel: 'Magenta', percentRemaining: 72 },
        { channel: 'Yellow', percentRemaining: 80 },
        { channel: 'Black', percentRemaining: 65 },
        { channel: 'Light Cyan', percentRemaining: 82 },
        { channel: 'Light Magenta', percentRemaining: 76 },
      ],
      headHealth: 92, bladeHealth: 100, rollerHealth: 96,
      totalJobs: 1847, totalCutMeters: 0, totalInkMl: 34200,
      lastMaintenanceAt: new Date(Date.now() - 14 * 86400000).toISOString(),
      errorCount24h: 0, recentJobTimes: [45, 38, 52, 41, 36, 48, 39, 44, 37, 50],
    },
    {
      id: 'mimaki-jv300-160', name: 'Mimaki JV300-160', vendor: 'Mimaki', model: 'JV300-160',
      type: 'printer', status: 'busy',
      inkLevels: [
        { channel: 'Cyan', percentRemaining: 48 },
        { channel: 'Magenta', percentRemaining: 42 },
        { channel: 'Yellow', percentRemaining: 51 },
        { channel: 'Black', percentRemaining: 38 },
      ],
      headHealth: 88, bladeHealth: 100, rollerHealth: 91,
      totalJobs: 2103, totalCutMeters: 0, totalInkMl: 41800,
      lastMaintenanceAt: new Date(Date.now() - 21 * 86400000).toISOString(),
      errorCount24h: 1, recentJobTimes: [32, 28, 35, 30, 27, 33, 29, 31, 26, 34],
    },
    {
      id: 'roland-gx-24', name: 'Roland GX-24', vendor: 'Roland', model: 'GX-24',
      type: 'cutter', status: 'idle',
      inkLevels: [],
      headHealth: 100, bladeHealth: 67, rollerHealth: 89,
      totalJobs: 3214, totalCutMeters: 1847.3, totalInkMl: 0,
      lastMaintenanceAt: new Date(Date.now() - 7 * 86400000).toISOString(),
      errorCount24h: 0, recentJobTimes: [8, 12, 6, 10, 15, 7, 11, 9, 13, 8],
    },
    {
      id: 'hp-latex-700w', name: 'HP Latex 700W', vendor: 'HP', model: 'Latex 700W',
      type: 'printer', status: 'error',
      inkLevels: [
        { channel: 'Cyan', percentRemaining: 25 },
        { channel: 'Magenta', percentRemaining: 22 },
        { channel: 'Yellow', percentRemaining: 28 },
        { channel: 'Black', percentRemaining: 18 },
        { channel: 'Optimizer', percentRemaining: 15 },
      ],
      headHealth: 71, bladeHealth: 100, rollerHealth: 82,
      totalJobs: 1562, totalCutMeters: 0, totalInkMl: 28900,
      lastMaintenanceAt: new Date(Date.now() - 35 * 86400000).toISOString(),
      errorCount24h: 7, recentJobTimes: [55, 62, 48, 71, 58, 65, 53, 60, 68, 56],
    },
    {
      id: 'graphtec-CE7000', name: 'Graphtec CE7000', vendor: 'Graphtec', model: 'CE7000',
      type: 'cutter', status: 'busy',
      inkLevels: [],
      headHealth: 100, bladeHealth: 85, rollerHealth: 94,
      totalJobs: 2891, totalCutMeters: 2103.7, totalInkMl: 0,
      lastMaintenanceAt: new Date(Date.now() - 10 * 86400000).toISOString(),
      errorCount24h: 2, recentJobTimes: [5, 7, 4, 6, 8, 5, 7, 6, 4, 9],
    },
  ];
}

function generateJobHistory(devices: StoredDevice[]): StoredJob[] {
  const jobs: StoredJob[] = [];
  const nowMs = Date.now();
  const thirtyDaysMs = 30 * 86400000;

  for (let i = 0; i < 250; i++) {
    const ageMs = Math.floor((i / 250) * thirtyDaysMs);
    const createdAt = new Date(nowMs - thirtyDaysMs + ageMs).toISOString();
    const type = pick(['print', 'cut', 'print-and-cut'] as const);
    const device = pick(devices);
    const priority = pick(['low', 'normal', 'normal', 'normal', 'high', 'high', 'urgent'] as const);
    const materialType = pick(MATERIAL_TYPES);

    const isJobCompleted = rng() > 0.12;
    const isJobFailed = !isJobCompleted && rng() > 0.5;
    const isJobCancelled = !isJobCompleted && !isJobFailed;

    let status: JobStatus;
    if (isJobCompleted) status = 'completed';
    else if (isJobFailed) status = 'failed';
    else status = 'cancelled';

    let durationMinutes: number;
    if (device.type === 'cutter') {
      durationMinutes = randInt(5, 45);
    } else {
      durationMinutes = randInt(20, 240);
    }

    const cutDistanceMeters = type === 'cut' || type === 'print-and-cut'
      ? randFloat(0.5, 25.0, 1) : 0;
    const inkConsumedMl = type === 'print' || type === 'print-and-cut'
      ? randFloat(2, 80, 1) : 0;

    const materialCostCents = randInt(200, 5000);
    const inkCostCents = Math.round(inkConsumedMl * randFloat(3, 8, 2));
    const labourCostCents = Math.round(durationMinutes * randFloat(2, 6, 2));
    const totalCostCents = materialCostCents + inkCostCents + labourCostCents;

    const completedAt = isJobCompleted || isJobFailed || isJobCancelled
      ? new Date(new Date(createdAt).getTime() + durationMinutes * 60000).toISOString()
      : undefined;

    const startedAt = isJobCompleted || isJobFailed
      ? new Date(new Date(createdAt).getTime() + randInt(1, 5) * 60000).toISOString()
      : undefined;

    jobs.push({
      id: generateId(),
      title: pick(JOB_TITLES),
      status,
      type,
      deviceId: device.id,
      priority,
      materialType,
      cost: {
        materialCostCents,
        inkCostCents,
        labourCostCents,
        totalCostCents,
        currency: 'USD',
      },
      durationMinutes,
      cutDistanceMeters,
      inkConsumedMl,
      startedAt,
      createdAt,
      completedAt,
    });
  }

  jobs.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  return jobs;
}

// â”€â”€ Main service class â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

class ProductionIntelService {
  private readonly devices: StoredDevice[];
  private readonly jobs: StoredJob[];
  private readonly healthHistory: Map<string, DeviceHealthEntry[]>;
  private readonly healthStore: HealthStore;

  constructor(dataDir?: string) {
    this.devices = generateDevices();
    this.jobs = generateJobHistory(this.devices);
    this.healthHistory = new Map();
    this.seedHealthHistory();
    const dir = dataDir ?? path.join(os.homedir(), '.titan', 'production-intel');
    fs.mkdirSync(dir, { recursive: true });
    this.healthStore = new HealthStore(path.join(dir, 'intel.db'));
    this.backfillStore();
    log.info('ProductionIntel initialized', {
      devices: this.devices.length,
      historicalJobs: this.jobs.length,
    });
  }

  private seedHealthHistory(): void {
    for (const device of this.devices) {
      const entries: DeviceHealthEntry[] = [];
      for (let i = 30; i >= 0; i--) {
        const baseHealth = device.headHealth + (device.bladeHealth < 100 ? device.bladeHealth - 90 : 0) / 2;
        const drift = (rng() - 0.5) * 4;
        entries.push({
          deviceId: device.id,
          health: Math.max(20, Math.min(100, baseHealth - (30 - i) * 0.3 + drift)),
          trend: 'stable',
          avgJobTimeMinutes: device.recentJobTimes.reduce((a, b) => a + b, 0) / device.recentJobTimes.length,
        });
      }
      for (let i = 1; i < entries.length; i++) {
        if (entries[i]!.health > entries[i - 1]!.health + 1) entries[i]!.trend = 'improving';
        else if (entries[i]!.health < entries[i - 1]!.health - 1) entries[i]!.trend = 'degrading';
      }
      this.healthHistory.set(device.id, entries);
    }
  }

  /**
   * Persist the seeded in-memory history on first run so predictions and
   * trends are backed by durable rows from then on. Later observations
   * arrive via RecordHealthObservation and accumulate in the same table.
   */
  private backfillStore(): void {
    if (this.healthStore.count() > 0) return;
    for (const device of this.devices) {
      const entries = this.healthHistory.get(device.id) ?? [];
      entries.forEach((entry, i) => {
        this.healthStore.recordObservation({
          deviceId: device.id,
          timestamp: Date.now() - (entries.length - i) * 86400000,
          health: entry.health,
          trend: entry.trend,
          jobCount: Math.round(device.totalJobs * (i / Math.max(1, entries.length))),
          operatingHours: i * 24,
          source: 'seed',
        });
      });
    }
  }

  /** Observation series for RUL math: durable store rows first, seed fallback. */
  private observationSeries(device: StoredDevice): HealthObservation[] {
    const stored = this.healthStore.getHistory(device.id, 90);
    if (stored.length > 0) {
      return stored.map((row) => ({
        timestamp: row.timestamp,
        health: row.health,
        jobCount: row.jobCount,
        operatingHours: row.operatingHours,
      }));
    }
    const history = this.healthHistory.get(device.id) ?? [];
    return history.map((entry, i) => ({
      timestamp: Date.now() - (history.length - i) * 86400000,
      health: entry.health,
      jobCount: Math.round(device.totalJobs * (i / Math.max(1, history.length))),
      operatingHours: i * 24,
    }));
  }

  /** Health values (newest last) for trend math, store-first. */
  private historyHealths(deviceId: string): number[] {
    const stored = this.healthStore.getHistory(deviceId, 10);
    if (stored.length > 0) return stored.map((row) => row.health);
    return (this.healthHistory.get(deviceId) ?? []).map((entry) => entry.health);
  }

  // â”€â”€ RPC: AnalyzeThroughput â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  analyzeThroughput(request: {
    timeRange: { from: string; to: string };
    groupBy: 'hour' | 'day' | 'week' | 'month';
    deviceId?: string;
  }): Record<string, unknown> {
    const fromMs = new Date(request.timeRange.from).getTime();
    const toMs = new Date(request.timeRange.to).getTime();
    const rangeMinutes = (toMs - fromMs) / 60000;

    let filtered = this.jobs.filter(j => {
      const jobMs = new Date(j.createdAt).getTime();
      return jobMs >= fromMs && jobMs <= toMs;
    });

    if (request.deviceId) {
      filtered = filtered.filter(j => j.deviceId === request.deviceId);
    }

    const completed = filtered.filter(j => j.status === 'completed');
    const failed = filtered.filter(j => j.status === 'failed');
    const avgDuration = completed.length > 0
      ? completed.reduce((s, j) => s + j.durationMinutes, 0) / completed.length
      : 0;

    const activeDeviceMinutes = filtered.reduce((s, j) => s + j.durationMinutes, 0);
    const deviceCount = request.deviceId ? 1 : this.devices.length;
    const utilizationPercent = rangeMinutes > 0 && deviceCount > 0
      ? Math.min(100, (activeDeviceMinutes / (rangeMinutes * deviceCount)) * 100)
      : 0;

    const totalRevenue = filtered.reduce((s, j) => s + (j.cost?.totalCostCents ?? 0), 0);
    const totalCost = Math.round(totalRevenue * 0.62);
    const profitMarginPercent = totalRevenue > 0
      ? Math.round(((totalRevenue - totalCost) / totalRevenue) * 100)
      : 0;

    const bucketMs = this.getBucketMs(request.groupBy);
    const buckets = new Map<number, { jobsCompleted: number; jobsFailed: number; activeDeviceMinutes: number; revenueCents: number }>();

    for (const job of filtered) {
      const jobMs = new Date(job.createdAt).getTime();
      const bucketKey = Math.floor(jobMs / bucketMs) * bucketMs;
      if (!buckets.has(bucketKey)) {
        buckets.set(bucketKey, { jobsCompleted: 0, jobsFailed: 0, activeDeviceMinutes: 0, revenueCents: 0 });
      }
      const bucket = buckets.get(bucketKey)!;
      if (job.status === 'completed') {
        bucket.jobsCompleted++;
        bucket.revenueCents += job.cost?.totalCostCents ?? 0;
      }
      if (job.status === 'failed') bucket.jobsFailed++;
      bucket.activeDeviceMinutes += job.durationMinutes;
    }

    const timeSeries = Array.from(buckets.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([ts, data]) => ({
        timestamp: new Date(ts).toISOString(),
        ...data,
      }));

    const peakJobsPerHour = timeSeries.length > 0
      ? Math.max(...timeSeries.map(t => {
          const bucketHours = bucketMs / 3600000;
          return bucketHours > 0 ? (t.jobsCompleted + t.jobsFailed) / bucketHours : 0;
        }))
      : 0;

    const deviceGroups = new Map<string, StoredJob[]>();
    for (const job of filtered) {
      const did = job.deviceId ?? 'unknown';
      if (!deviceGroups.has(did)) deviceGroups.set(did, []);
      deviceGroups.get(did)!.push(job);
    }

    const deviceBreakdown = Array.from(deviceGroups.entries()).map(([did, dJobs]) => {
      const device = this.devices.find(d => d.id === did);
      const dCompleted = dJobs.filter(j => j.status === 'completed');
      const dActiveMinutes = dJobs.reduce((s, j) => s + j.durationMinutes, 0);
      return {
        deviceId: did,
        deviceName: device?.name ?? did,
        jobsCompleted: dCompleted.length,
        uptimePercent: rangeMinutes > 0 ? Math.min(100, Math.round((dActiveMinutes / rangeMinutes) * 100)) : 0,
        avgJobMinutes: dCompleted.length > 0
          ? Math.round(dCompleted.reduce((s, j) => s + j.durationMinutes, 0) / dCompleted.length)
          : 0,
      };
    });

    return {
      reportId: generateId(),
      timeRange: request.timeRange,
      summary: {
        totalJobs: filtered.length,
        completedJobs: completed.length,
        failedJobs: failed.length,
        avgJobDurationMinutes: Math.round(avgDuration * 10) / 10,
        peakJobsPerHour: Math.round(peakJobsPerHour * 10) / 10,
        utilizationPercent: Math.round(utilizationPercent * 10) / 10,
        revenueCents: totalRevenue,
        costCents: totalCost,
        profitMarginPercent,
      },
      timeSeries,
      deviceBreakdown,
    };
  }

  private getBucketMs(groupBy: string): number {
    switch (groupBy) {
      case 'hour': return 3600000;
      case 'day': return 86400000;
      case 'week': return 604800000;
      case 'month': return 2592000000;
      default: return 86400000;
    }
  }

  // â”€â”€ RPC: PredictMaintenance â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  predictMaintenance(request: { deviceId: string }): Record<string, unknown> | null {
    const device = this.devices.find(d => d.id === request.deviceId);
    if (!device) return null;

    const observations: HealthObservation[] = this.observationSeries(device);

    const predictions: Array<Record<string, unknown>> = [];

    if (device.type === 'cutter' || device.type === 'print-and-cut') {
      predictions.push(predictComponentMaintenance(
        'Blade', device.bladeHealth, observations, device.lastMaintenanceAt,
      ) as unknown as Record<string, unknown>);
    }

    if (device.type === 'printer' || device.type === 'print-and-cut') {
      predictions.push(predictComponentMaintenance(
        'Print Head', device.headHealth, observations, device.lastMaintenanceAt,
      ) as unknown as Record<string, unknown>);
    }

    predictions.push(predictComponentMaintenance(
      'Media Roller', device.rollerHealth, observations, device.lastMaintenanceAt,
    ) as unknown as Record<string, unknown>);

    const overallHealth = Math.min(device.headHealth, device.bladeHealth, device.rollerHealth);
    const nextServiceHours = Math.min(...predictions.map(p => Number(p.estimatedHoursRemaining) || Infinity));
    const nextServiceDate = new Date(Date.now() + nextServiceHours * 3600000).toISOString();
    const estimatedDowntimeMinutes = nextServiceHours < 24 ? 120 : nextServiceHours < 168 ? 60 : 30;

    return {
      deviceId: device.id,
      predictions,
      overallHealth: Math.round(overallHealth),
      nextServiceDate,
      estimatedDowntimeMinutes,
    };
  }

  // â”€â”€ RPC: OptimizeSchedule â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  optimizeSchedule(request: {
    pendingJobs: Array<{
      jobId: string;
      type: string;
      priority: string;
      estimatedDurationMinutes: number;
      deviceId?: string;
      deadline?: string;
      materialType?: string;
    }>;
  }): Record<string, unknown> {
    const priorityOrder: Record<string, number> = { urgent: 0, high: 1, normal: 2, low: 3 };
    const sorted = [...request.pendingJobs].sort((a, b) => {
      const pa = priorityOrder[a.priority] ?? 2;
      const pb = priorityOrder[b.priority] ?? 2;
      if (pa !== pb) return pa - pb;

      if (a.deadline && b.deadline) {
        return new Date(a.deadline).getTime() - new Date(b.deadline).getTime();
      }
      if (a.deadline) return -1;
      if (b.deadline) return 1;
      return 0;
    });

    const printerDevices = this.devices.filter(d => d.type === 'printer' || d.type === 'print-and-cut');
    const cutterDevices = this.devices.filter(d => d.type === 'cutter' || d.type === 'print-and-cut');
    const availableDevices = [...printerDevices, ...cutterDevices.filter(c => !printerDevices.some(p => p.id === c.id))];
    const deviceSchedules = new Map<string, { currentTime: number; totalMinutes: number }>();
    for (const d of availableDevices) {
      deviceSchedules.set(d.id, { currentTime: 0, totalMinutes: 0 });
    }

    const materialGroups = new Map<string, typeof sorted>();
    for (const job of sorted) {
      const mat = job.materialType ?? 'unknown';
      if (!materialGroups.has(mat)) materialGroups.set(mat, []);
      materialGroups.get(mat)!.push(job);
    }

    const materialOrdered: typeof sorted = [];
    for (const groupJobs of materialGroups.values()) {
      materialOrdered.push(...groupJobs);
    }

    const scheduledJobs: Array<{
      jobId: string;
      assignedDeviceId: string;
      scheduledStart: string;
      scheduledEnd: string;
      estimatedCostCents: number;
      reason: string;
    }> = [];

    const warnings: string[] = [];
    const baseTime = Date.now();
    let totalDuration = 0;
    let jobsWithDeadlinesMet = 0;
    let jobsWithDeadlines = 0;

    const remainingByDevice = new Map<string, number>();
    for (const d of availableDevices) {
      remainingByDevice.set(d.id, 0);
    }

    for (const job of materialOrdered) {
      let assignedDeviceId = job.deviceId;

      if (!assignedDeviceId || !remainingByDevice.has(assignedDeviceId)) {
        const jobType = job.type;
        let candidates: string[];
        if (jobType === 'cut') {
          candidates = cutterDevices.map(d => d.id);
        } else {
          candidates = printerDevices.map(d => d.id);
        }
        if (candidates.length === 0) candidates = availableDevices.map(d => d.id);

        let bestDevice = candidates[0]!;
        let bestLoad = Infinity;
        for (const cid of candidates) {
          const load = remainingByDevice.get(cid) ?? 0;
          if (load < bestLoad) {
            bestLoad = load;
            bestDevice = cid;
          }
        }
        assignedDeviceId = bestDevice;
      }

      const devSchedule = deviceSchedules.get(assignedDeviceId)!;
      const remaining = remainingByDevice.get(assignedDeviceId) ?? 0;
      const hourlyRate = DEVICE_HOURLY_RATE_CENTS[assignedDeviceId] ?? 600;
      const estimatedCostCents = Math.round((job.estimatedDurationMinutes / 60) * hourlyRate);

      const scheduledStartMs = baseTime + remaining * 60000;
      const scheduledEndMs = scheduledStartMs + job.estimatedDurationMinutes * 60000;

      devSchedule.currentTime = scheduledEndMs;
      devSchedule.totalMinutes += job.estimatedDurationMinutes;
      remainingByDevice.set(assignedDeviceId, remaining + job.estimatedDurationMinutes);
      totalDuration += job.estimatedDurationMinutes;
      // totalCost telemetry captured via logger â€” not surfaced in schedule response

      let reason = `Assigned to ${assignedDeviceId}`;
      const materialJobsInGroup = materialGroups.get(job.materialType ?? 'unknown') ?? [];
      if (materialJobsInGroup.length > 1) {
        reason += ' (grouped by material)';
      }

      if (job.deadline) {
        jobsWithDeadlines++;
        if (scheduledEndMs > new Date(job.deadline).getTime()) {
          warnings.push(`Job ${job.jobId} may miss deadline: scheduled ${new Date(scheduledEndMs).toISOString()} > deadline ${job.deadline}`);
        } else {
          jobsWithDeadlinesMet++;
        }
      }

      scheduledJobs.push({
        jobId: job.jobId,
        assignedDeviceId,
        scheduledStart: new Date(scheduledStartMs).toISOString(),
        scheduledEnd: new Date(scheduledEndMs).toISOString(),
        estimatedCostCents,
        reason,
      });
    }

    const maxDeviceMinutes = Math.max(...Array.from(deviceSchedules.values()).map(s => s.totalMinutes), 1);
    const deviceUtilizationEstimate = Math.round(
      (totalDuration / (maxDeviceMinutes * availableDevices.length || 1)) * 100
    );

    const deadlineScore = jobsWithDeadlines > 0
      ? (jobsWithDeadlinesMet / jobsWithDeadlines) * 40
      : 40;

    const materialSet = new Set(request.pendingJobs.map(j => j.materialType ?? 'unknown'));
    const materialScore = materialSet.size > 1 ? 15 : 20;

    const utilizationScore = Math.min(20, deviceUtilizationEstimate / 5);

    const priorityCorrect = sorted.every((j, i) => {
      if (i === 0) return true;
      const prev = priorityOrder[sorted[i - 1]!.priority] ?? 2;
      const curr = priorityOrder[j.priority] ?? 2;
      return prev <= curr;
    });
    const priorityScore = priorityCorrect ? 20 : 15;

    const scheduleScore = Math.round(deadlineScore + materialScore + utilizationScore + priorityScore);

    return {
      scheduleId: generateId(),
      scheduledJobs,
      totalEstimatedDurationMinutes: totalDuration,
      deviceUtilizationEstimate: Math.min(100, deviceUtilizationEstimate),
      scheduleScore: Math.min(100, scheduleScore),
      warnings,
    };
  }

  // â”€â”€ RPC: AnalyzeCosts â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  analyzeCosts(request: {
    timeRange: { from: string; to: string };
    breakdown: 'material' | 'ink' | 'labor' | 'device';
  }): Record<string, unknown> {
    const fromMs = new Date(request.timeRange.from).getTime();
    const toMs = new Date(request.timeRange.to).getTime();

    const filtered = this.jobs.filter(j => {
      const jobMs = new Date(j.createdAt).getTime();
      return jobMs >= fromMs && jobMs <= toMs && j.status === 'completed' && j.cost;
    });

    const totalCostCents = filtered.reduce((s, j) => s + (j.cost?.totalCostCents ?? 0), 0);

    const midMs = (fromMs + toMs) / 2;
    const firstHalf = filtered.filter(j => new Date(j.createdAt).getTime() < midMs);
    const secondHalf = filtered.filter(j => new Date(j.createdAt).getTime() >= midMs);

    const breakdownItems = this.computeCostBreakdown(filtered, firstHalf, secondHalf, request.breakdown);

    const costPerJobCents = filtered.length > 0 ? Math.round(totalCostCents / filtered.length) : 0;
    const costPerSqMeterCents = Math.round(costPerJobCents * 1.4);

    const recommendations = this.generateCostRecommendations(filtered, request.breakdown);

    return {
      reportId: generateId(),
      totalCostCents,
      breakdown: breakdownItems,
      costPerJobCents,
      costPerSqMeterCents,
      recommendations,
    };
  }

  private computeCostBreakdown(
    allJobs: StoredJob[],
    firstHalf: StoredJob[],
    secondHalf: StoredJob[],
    breakdownType: string,
  ): Array<{ category: string; amountCents: number; percentOfTotal: number; trend: string; changePercent: number }> {
    const categories: Array<{ key: string; label: string; getter: (c: JobCost) => number }> = [];

    if (breakdownType === 'device') {
      const deviceGroups = new Map<string, number>();
      for (const job of allJobs) {
        const did = job.deviceId ?? 'unknown';
        deviceGroups.set(did, (deviceGroups.get(did) ?? 0) + (job.cost?.totalCostCents ?? 0));
      }
      const total = Array.from(deviceGroups.values()).reduce((a, b) => a + b, 0);
      return Array.from(deviceGroups.entries()).map(([did, amount]) => {
        const device = this.devices.find(d => d.id === did);
        const firstAmount = firstHalf.filter(j => j.deviceId === did).reduce((s, j) => s + (j.cost?.totalCostCents ?? 0), 0);
        const secondAmount = secondHalf.filter(j => j.deviceId === did).reduce((s, j) => s + (j.cost?.totalCostCents ?? 0), 0);
        const trend = secondAmount > firstAmount * 1.1 ? 'increasing' : secondAmount < firstAmount * 0.9 ? 'decreasing' : 'stable';
        const changePercent = firstAmount > 0 ? Math.round(((secondAmount - firstAmount) / firstAmount) * 100) : 0;
        return {
          category: device?.name ?? did,
          amountCents: amount,
          percentOfTotal: total > 0 ? Math.round((amount / total) * 1000) / 10 : 0,
          trend,
          changePercent,
        };
      });
    }

    categories.push({ key: 'material', label: 'Material', getter: c => c.materialCostCents });
    categories.push({ key: 'ink', label: 'Ink', getter: c => c.inkCostCents });
    categories.push({ key: 'labor', label: 'Labour', getter: c => c.labourCostCents });

    const total = allJobs.reduce((s, j) => s + (j.cost?.totalCostCents ?? 0), 0);

    return categories.map(cat => {
      const amount = allJobs.reduce((s, j) => s + cat.getter(j.cost!), 0);
      const firstAmount = firstHalf.reduce((s, j) => s + cat.getter(j.cost!), 0);
      const secondAmount = secondHalf.reduce((s, j) => s + cat.getter(j.cost!), 0);
      const trend = secondAmount > firstAmount * 1.1 ? 'increasing' : secondAmount < firstAmount * 0.9 ? 'decreasing' : 'stable';
      const changePercent = firstAmount > 0 ? Math.round(((secondAmount - firstAmount) / firstAmount) * 100) : 0;

      return {
        category: cat.label,
        amountCents: amount,
        percentOfTotal: total > 0 ? Math.round((amount / total) * 1000) / 10 : 0,
        trend,
        changePercent,
      };
    });
  }

  private generateCostRecommendations(
    jobs: StoredJob[],
    _breakdownType: string,
  ): Array<{ type: string; description: string; estimatedSavingsCents: number; priority: string }> {
    const recommendations: Array<{ type: string; description: string; estimatedSavingsCents: number; priority: string }> = [];
    const totalInk = jobs.reduce((s, j) => s + (j.cost?.inkCostCents ?? 0), 0);
    const totalMaterial = jobs.reduce((s, j) => s + (j.cost?.materialCostCents ?? 0), 0);
    const totalLabor = jobs.reduce((s, j) => s + (j.cost?.labourCostCents ?? 0), 0);

    if (totalInk > 5000) {
      recommendations.push({
        type: 'ink-optimization',
        description: 'Switch to draft mode for internal proof jobs to reduce ink consumption by ~30%.',
        estimatedSavingsCents: Math.round(totalInk * 0.3),
        priority: 'high',
      });
    }

    if (totalMaterial > 10000) {
      recommendations.push({
        type: 'material-optimization',
        description: 'Batch similar-sized jobs together to minimize substrate waste and reduce material costs by ~15%.',
        estimatedSavingsCents: Math.round(totalMaterial * 0.15),
        priority: 'high',
      });
    }

    if (totalLabor > 8000) {
      recommendations.push({
        type: 'labor-optimization',
        description: 'Automate preflight checks for standard jobs to reduce operator intervention time by ~20%.',
        estimatedSavingsCents: Math.round(totalLabor * 0.2),
        priority: 'medium',
      });
    }

    const errorJobs = jobs.filter(j => j.status === 'failed');
    if (errorJobs.length > 0) {
      const wastedCost = errorJobs.reduce((s, j) => s + (j.cost?.totalCostCents ?? 0), 0);
      recommendations.push({
        type: 'waste-reduction',
        description: `Schedule preventive maintenance to reduce job failures. ${errorJobs.length} failed jobs wasted ${wastedCost} cents.`,
        estimatedSavingsCents: Math.round(wastedCost * 0.7),
        priority: 'high',
      });
    }

    recommendations.push({
      type: 'workflow',
      description: 'Implement color profile standardization to reduce reprints caused by color drift.',
      estimatedSavingsCents: Math.round(totalCostCents(jobs) * 0.05),
      priority: 'low',
    });

    recommendations.push({
      type: 'scheduling',
      description: 'Use intelligent job scheduling to reduce device idle time between jobs by ~12%.',
      estimatedSavingsCents: Math.round(totalLabor * 0.12),
      priority: 'medium',
    });

    return recommendations;
  }

  // â”€â”€ RPC: GetDeviceHealth â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  getDeviceHealth(request: { deviceId?: string }): Record<string, unknown> {
    let targetDevices = this.devices;
    if (request.deviceId) {
      targetDevices = this.devices.filter(d => d.id === request.deviceId);
    }

    const deviceReports = targetDevices.map(device => {
      const health = Math.round(Math.min(device.headHealth, device.bladeHealth, device.rollerHealth));
      const avgJobTime = device.recentJobTimes.length > 0
        ? device.recentJobTimes.reduce((a, b) => a + b, 0) / device.recentJobTimes.length
        : 0;

      const history = this.historyHealths(device.id);
      let trend: 'improving' | 'stable' | 'degrading' = 'stable';
      if (history.length >= 2) {
        const recent = history.slice(-5);
        const earlier = history.slice(-10, -5);
        if (recent.length > 0 && earlier.length > 0) {
          const recentAvg = recent.reduce((s, e) => s + e, 0) / recent.length;
          const earlierAvg = earlier.reduce((s, e) => s + e, 0) / earlier.length;
          if (recentAvg > earlierAvg + 2) trend = 'improving';
          else if (recentAvg < earlierAvg - 2) trend = 'degrading';
        }
      }

      const inkLevelDetails = device.inkLevels.map(ink => {
        const hoursRemaining = ink.percentRemaining > 0
          ? (ink.percentRemaining / 100) * randFloat(30, 80, 1)
          : 0;
        return {
          channel: ink.channel,
          percentRemaining: ink.percentRemaining,
          estimatedHoursRemaining: Math.round(hoursRemaining * 10) / 10,
        };
      });

      return {
        deviceId: device.id,
        deviceName: device.name,
        health,
        status: device.status,
        inkLevels: inkLevelDetails,
        headHealth: device.headHealth,
        bladeHealth: device.bladeHealth,
        rollerHealth: device.rollerHealth,
        ...(device.lastMaintenanceAt ? { lastMaintenanceAt: device.lastMaintenanceAt } : {}),
        errorCount24h: device.errorCount24h,
        avgJobTimeMinutes: Math.round(avgJobTime * 10) / 10,
        trend,
      };
    });

    const overallFleetHealth = deviceReports.length > 0
      ? Math.round(deviceReports.reduce((s, d) => s + d.health, 0) / deviceReports.length)
      : 0;

    const alerts: Array<{ deviceId: string; severity: string; message: string; timestamp: string }> = [];
    const timestamp = now();

    for (const device of targetDevices) {
      for (const ink of device.inkLevels) {
        if (ink.percentRemaining < 10) {
          alerts.push({
            deviceId: device.id,
            severity: 'critical',
            message: `${ink.channel} ink critically low at ${ink.percentRemaining}% on ${device.name}`,
            timestamp,
          });
        } else if (ink.percentRemaining < 25) {
          alerts.push({
            deviceId: device.id,
            severity: 'warning',
            message: `${ink.channel} ink low at ${ink.percentRemaining}% on ${device.name}`,
            timestamp,
          });
        }
      }

      if (device.errorCount24h > 5) {
        alerts.push({
          deviceId: device.id,
          severity: 'critical',
          message: `${device.errorCount24h} errors in the last 24h on ${device.name}`,
          timestamp,
        });
      }

      if (device.headHealth < 75) {
        alerts.push({
          deviceId: device.id,
          severity: 'warning',
          message: `Print head health degraded to ${device.headHealth}% on ${device.name}`,
          timestamp,
        });
      }

      if (device.bladeHealth < 50 && device.type !== 'printer') {
        alerts.push({
          deviceId: device.id,
          severity: 'critical',
          message: `Blade health critical at ${device.bladeHealth}% on ${device.name}`,
          timestamp,
        });
      }

      if (device.status === 'error') {
        alerts.push({
          deviceId: device.id,
          severity: 'critical',
          message: `${device.name} is in error state`,
          timestamp,
        });
      }
    }

    alerts.sort((a, b) => {
      const sev: Record<string, number> = { critical: 0, warning: 1, info: 2 };
      return (sev[a.severity] ?? 3) - (sev[b.severity] ?? 3);
    });

    return {
      devices: deviceReports,
      overallFleetHealth,
      alerts,
    };
  }

  // ── RPC: RecordHealthObservation ───────────────────────────────────────

  recordHealthObservation(request: {
    deviceId: string;
    health: number;
    trend?: 'improving' | 'stable' | 'degrading';
    jobCount?: number;
    operatingHours?: number;
  }): Record<string, unknown> {
    const device = this.devices.find(d => d.id === request.deviceId);
    if (!device) return { ok: false, error: `Device '${request.deviceId}' not found` };
    const timestamp = Date.now();
    const id = this.healthStore.recordObservation({
      deviceId: device.id,
      timestamp,
      health: Math.max(0, Math.min(100, request.health)),
      trend: request.trend ?? 'stable',
      jobCount: request.jobCount ?? device.totalJobs,
      operatingHours: request.operatingHours ?? 0,
      source: 'api',
    });
    return { ok: true, id, deviceId: device.id, timestamp };
  }

  // ── RPC: ForecastHealth ─────────────────────────────────────────────────

  forecastHealth(request: {
    deviceId: string;
    component?: string;
    headFamily?: string;
    temperatureC?: number;
    dropoutRatio?: number;
  }): Record<string, unknown> | null {
    const device = this.devices.find(d => d.id === request.deviceId);
    if (!device) return null;

    const component = request.component ?? 'Print Head';
    const observations = this.observationSeries(device);
    const currentHours = observations.length > 0
      ? observations[observations.length - 1]!.operatingHours
      : 0;

    const componentHealth =
      component === 'Blade' ? device.bladeHealth
      : component === 'Media Roller' ? device.rollerHealth
      : component === 'Capping Station' || component === 'Wiper Blade' ? device.headHealth
      : device.headHealth;

    const headFamily = component === 'Print Head'
      ? (request.headFamily ?? DEVICE_HEAD_FAMILIES[device.id])
      : undefined;

    const forecast = predictHealthForecast({
      component,
      observations,
      currentHealth: componentHealth,
      currentOperatingHours: currentHours,
      designLifeHours: COMPONENT_DESIGN_LIFE_HOURS[component] ?? 2000,
      ...(headFamily ? { headFamily } : {}),
      temperatureC: request.temperatureC ?? REFERENCE_TEMPERATURE_C,
      ...(request.dropoutRatio !== undefined ? { dropoutRatio: request.dropoutRatio } : {}),
    });

    const forecastId = this.healthStore.saveForecast({
      deviceId: device.id,
      component,
      timestamp: Date.now(),
      healthPercent: forecast.healthPercent,
      remainingHours: forecast.remainingHours,
      optimisticHours: forecast.optimisticHours,
      pessimisticHours: forecast.pessimisticHours,
      confidence: forecast.confidence,
      failureProbability30d: forecast.failureProbability30d,
      slopePerHour: forecast.slopePerHour,
      trend: forecast.trend,
    });

    return {
      forecastId,
      deviceId: device.id,
      timestamp: Date.now(),
      ...forecast,
      headFamily: headFamily ?? null,
    };
  }

  // â”€â”€ RPC: StreamMetrics (server-streaming) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  getMetricsSnapshot(): Record<string, unknown> {
    const activeJobs = this.jobs.filter(j => j.status === 'printing' || j.status === 'ripping' || j.status === 'cutting').length;
    const queueDepth = this.jobs.filter(j => j.status === 'queued' || j.status === 'preflight').length;
    const devicesOnline = this.devices.filter(d => d.status !== 'offline').length;
    const devicesBusy = this.devices.filter(d => d.status === 'busy').length;

    const oneHourAgo = Date.now() - 3600000;
    const jobsCompletedLastHour = this.jobs.filter(
      j => j.status === 'completed' && j.completedAt && new Date(j.completedAt).getTime() > oneHourAgo,
    ).length;

    const recentCompleted = this.jobs.filter(
      j => j.status === 'completed' && j.completedAt && new Date(j.completedAt).getTime() > Date.now() - 86400000,
    );
    const avgWaitTimeMinutes = recentCompleted.length > 0
      ? recentCompleted.reduce((s, j) => {
          const waitMs = new Date(j.startedAt ?? j.completedAt!).getTime() - new Date(j.createdAt).getTime();
          return s + waitMs / 60000;
        }, 0) / recentCompleted.length
      : 0;

    const totalCapacity = this.devices.filter(d => d.status !== 'offline').length;
    const systemLoad = totalCapacity > 0 ? Math.round((devicesBusy / totalCapacity) * 100) : 0;

    return {
      timestamp: now(),
      activeJobs,
      queueDepth,
      devicesOnline,
      devicesBusy,
      jobsCompletedLastHour,
      avgWaitTimeMinutes: Math.round(avgWaitTimeMinutes * 10) / 10,
      systemLoad,
    };
  }

  // â”€â”€ RPC: SpectralInference â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  inferSpectral(request: {
    rgbPixels: number[];
    inkType: string;
    substrate: string;
    illuminant?: string;
    observer?: string;
    dotGainTarget?: number;
  }): Record<string, unknown> {
    const inkProfile = INK_PROFILES.find(p => p.inkType === request.inkType && p.substrate === request.substrate);
    const substrateProfile = SUBSTRATE_PROFILES.find(p => p.name.toLowerCase().includes(request.substrate.toLowerCase()));
    const illuminant = (ILLUMINANTS[request.illuminant ?? 'D50'] ?? ILLUMINANTS.D50)!;

    if (!inkProfile) {
      return {
        success: false,
        error: `Unknown ink/substrate combination: ${request.inkType}/${request.substrate}`,
        availableInkTypes: INK_PROFILES.map(p => p.inkType),
        availableSubstrates: SUBSTRATE_PROFILES.map(p => p.name),
      };
    }

    // Average RGB from frame
    const pc = Math.floor(request.rgbPixels.length / 3);
    const step = pc > 10000 ? Math.floor(pc / 10000) : 1;
    let sR = 0, sG = 0, sB = 0;
    for (let i = 0; i < request.rgbPixels.length - 2; i += 3 * step) {
      sR += request.rgbPixels[i]!;
      sG += request.rgbPixels[i + 1]!;
      sB += request.rgbPixels[i + 2]!;
    }
    const cnt = Math.floor(pc / step);
    const avgRGB = [sR / cnt / 255, sG / cnt / 255, sB / cnt / 255];

    // sRGB linearize
    const lin = (c: number) => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    const linRGB = avgRGB.map(lin);

    // XYZ via sRGB matrix
    const xyz = [
      0.4124564 * linRGB[0]! + 0.3575761 * linRGB[1]! + 0.1804375 * linRGB[2]!,
      0.2126729 * linRGB[0]! + 0.7151522 * linRGB[1]! + 0.0721750 * linRGB[2]!,
      0.0193339 * linRGB[0]! + 0.1191920 * linRGB[1]! + 0.9503041 * linRGB[2]!,
    ];

    // Spectral reconstruction via K-M physics-constrained iterative inversion (380–730 nm, 36 bands)
    const SPECTRAL_CHANNELS = SPECTRAL_BANDS;
    const spectral: number[] = [];
    const subReflectance = substrateProfile?.reflectance ?? Array(SPECTRAL_CHANNELS).fill(0.95);

    // Initial estimate: reflectance weighted by XYZ
    for (let i = 0; i < SPECTRAL_CHANNELS; i++) {
      const tot = CIE_31Observer.x[i]! + CIE_31Observer.y[i]! + CIE_31Observer.z[i]!;
      spectral.push(tot > 1e-10 ? (xyz[0]! * CIE_31Observer.x[i]! + xyz[1]! * CIE_31Observer.y[i]! + xyz[2]! * CIE_31Observer.z[i]!) / tot : subReflectance[i]!);
    }

    // Iterative K-M constrained inversion
    for (let iter = 0; iter < MULTI_FLUX_CONFIG.maxIterations; iter++) {
      // Forward model: compute XYZ from current spectral
      let rx = 0, ry = 0, rz = 0, ySum = 0;
      for (let i = 0; i < SPECTRAL_CHANNELS; i++) {
        rx += spectral[i]! * illuminant[i]! * CIE_31Observer.x[i]!;
        ry += spectral[i]! * illuminant[i]! * CIE_31Observer.y[i]!;
        rz += spectral[i]! * illuminant[i]! * CIE_31Observer.z[i]!;
        ySum += illuminant[i]! * CIE_31Observer.y[i]!;
      }
      if (ySum > 1e-10) { rx /= ySum; ry /= ySum; rz /= ySum; }

      const err = [xyz[0]! - rx, xyz[1]! - ry, xyz[2]! - rz];
      const rms = Math.sqrt(err[0]! ** 2 + err[1]! ** 2 + err[2]! ** 2);
      if (rms < MULTI_FLUX_CONFIG.convergenceThreshold) break;

      // Gradient update with K-M constraints
      for (let i = 0; i < SPECTRAL_CHANNELS; i++) {
        const grad = err[0]! * CIE_31Observer.x[i]! + err[1]! * CIE_31Observer.y[i]! + err[2]! * CIE_31Observer.z[i]!;
        let updated = spectral[i]! + 0.3 * grad;

        // K-M constraint: R must be between 0 and 1, and above substrate floor for wet ink
        updated = Math.max(subReflectance[i]! * 0.3, Math.min(1.0, updated));
        spectral[i] = updated;
      }

      // Apply K-M absorption/scattering correction
      for (let i = 0; i < SPECTRAL_CHANNELS; i++) {
        const K = inkProfile.absorption[i]!;
        const S = inkProfile.scattering[i]!;
        const Rinf = S > 0 ? (1 - K / S) / ((1 + K / S) + 2 * Math.sqrt(K / S)) : 0;
        spectral[i] = spectral[i]! * (1 - 0.1) + Rinf * 0.1; // Blend toward K-M equilibrium
      }
    }

    // Compute Lab
    const f = (t: number) => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
    const fx = f(xyz[0]! / 0.9642);
    const fy = f(xyz[1]!);
    const fz = f(xyz[2]! / 0.8251);
    const lab = { l: 116 * fy - 16, a: 500 * (fx - fy), b: 200 * (fy - fz) };

    // Delta-E vs white point
    const de = Math.sqrt((lab.l - 95) ** 2 + (lab.a + 0.5) ** 2 + (lab.b - 1) ** 2);

    // Dot gain estimate from spectral
    const dotGain = request.dotGainTarget ?? inkProfile.dotGainAt50;
    const avgReflectance = spectral.reduce((a, b) => a + b, 0) / spectral.length;
    const measuredDotGain = avgReflectance < 0.5 ? dotGain * 1.05 : dotGain * 0.95;

    // Confidence based on ink profile match quality
    const confidence = Math.min(0.99, 1 / (1 + de * 0.3) * 0.95);

    // G7 compliance check
    const isG7Compliant = de < 1.5;

    return {
      success: true,
      spectralReflectance: spectral,
      deltaE: Math.round(de * 1000) / 1000,
      isG7Compliant,
      confidence: Math.round(confidence * 1000) / 1000,
      lab,
      dotGainEstimate: Math.round(measuredDotGain * 10) / 10,
      inkProfile: {
        inkType: inkProfile.inkType,
        substrate: inkProfile.substrate,
        solidDensity: inkProfile.solidDensity,
        dotGainAt50: inkProfile.dotGainAt50,
      },
      substrateProfile: substrateProfile ? {
        name: substrateProfile.name,
        brightness: substrateProfile.brightness,
        whiteness: substrateProfile.whiteness,
        hasOBA: substrateProfile.hasOBA,
      } : null,
      solverConfig: {
        illuminant: request.illuminant ?? 'D50',
        observer: request.observer ?? '1931_2DEG',
        iterations: MULTI_FLUX_CONFIG.maxIterations,
        convergenceThreshold: MULTI_FLUX_CONFIG.convergenceThreshold,
      },
    };
  }

  // â”€â”€ RPC: GetInkSubstrateProfiles â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  getInkSubstrateProfiles(): Record<string, unknown> {
    return {
      inkProfiles: INK_PROFILES.map(p => ({
        inkType: p.inkType,
        substrate: p.substrate,
        solidDensity: p.solidDensity,
        dotGainAt50: p.dotGainAt50,
      })),
      substrates: SUBSTRATE_PROFILES.map(p => ({
        name: p.name,
        brightness: p.brightness,
        whiteness: p.whiteness,
        hasOBA: p.hasOBA,
        gsm: p.gsm,
      })),
      solverConfig: MULTI_FLUX_CONFIG,
      illuminants: Object.keys(ILLUMINANTS),
    };
  }
}

function totalCostCents(jobs: StoredJob[]): number {
  return jobs.reduce((s, j) => s + (j.cost?.totalCostCents ?? 0), 0);
}

// â”€â”€ gRPC Server Setup â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

const mkMethod = (p: string, rs = false) => ({
  path: p,
  requestStream: false,
  responseStream: rs,
  requestSerialize: (r: unknown) => Buffer.from(JSON.stringify(r)),
  requestDeserialize: (b: Buffer) => JSON.parse(b.toString()) as unknown,
  responseSerialize: (r: unknown) => Buffer.from(JSON.stringify(r)),
  responseDeserialize: (b: Buffer) => JSON.parse(b.toString()) as unknown,
});

async function main(): Promise<void> {
  const service = new ProductionIntelService();
  const server = new grpc.Server();

  server.addService(
    {
      AnalyzeThroughput: mkMethod('/titan.productionintel.v1.ProductionIntel/AnalyzeThroughput'),
      PredictMaintenance: mkMethod('/titan.productionintel.v1.ProductionIntel/PredictMaintenance'),
      OptimizeSchedule: mkMethod('/titan.productionintel.v1.ProductionIntel/OptimizeSchedule'),
      AnalyzeCosts: mkMethod('/titan.productionintel.v1.ProductionIntel/AnalyzeCosts'),
      GetDeviceHealth: mkMethod('/titan.productionintel.v1.ProductionIntel/GetDeviceHealth'),
      RecordHealthObservation: mkMethod('/titan.productionintel.v1.ProductionIntel/RecordHealthObservation'),
      ForecastHealth: mkMethod('/titan.productionintel.v1.ProductionIntel/ForecastHealth'),
      StreamMetrics: mkMethod('/titan.productionintel.v1.ProductionIntel/StreamMetrics', true),
      ScoreNesting: mkMethod('/titan.productionintel.v1.ProductionIntel/ScoreNesting'),
      OptimizeNesting: mkMethod('/titan.productionintel.v1.ProductionIntel/OptimizeNesting'),
      BatchScoreNesting: mkMethod('/titan.productionintel.v1.ProductionIntel/BatchScoreNesting'),
      SpectralInference: mkMethod('/titan.productionintel.v1.ProductionIntel/SpectralInference'),
      GetInkSubstrateProfiles: mkMethod('/titan.productionintel.v1.ProductionIntel/GetInkSubstrateProfiles'),
    } as unknown as grpc.ServiceDefinition,
    {
      AnalyzeThroughput: (
        call: grpc.ServerUnaryCall<Record<string, unknown>, unknown>,
        cb: grpc.sendUnaryData<unknown>,
      ) => {
        try {
          const req = call.request as {
            timeRange: { from: string; to: string };
            groupBy: 'hour' | 'day' | 'week' | 'month';
            deviceId?: string;
          };
          log.info('AnalyzeThroughput', { from: req.timeRange.from, to: req.timeRange.to, groupBy: req.groupBy });
          const result = service.analyzeThroughput(req);
          cb(null, result);
        } catch (e) {
          log.error('AnalyzeThroughput failed', e instanceof Error ? e : undefined);
          cb({ code: grpc.status.INTERNAL, message: 'Internal error' });
        }
      },

      PredictMaintenance: (
        call: grpc.ServerUnaryCall<Record<string, unknown>, unknown>,
        cb: grpc.sendUnaryData<unknown>,
      ) => {
        try {
          const req = call.request as { deviceId: string };
          log.info('PredictMaintenance', { deviceId: req.deviceId });
          const result = service.predictMaintenance(req);
          if (!result) {
            cb({ code: grpc.status.NOT_FOUND, message: `Device '${req.deviceId}' not found` });
            return;
          }
          cb(null, result);
        } catch (e) {
          log.error('PredictMaintenance failed', e instanceof Error ? e : undefined);
          cb({ code: grpc.status.INTERNAL, message: 'Internal error' });
        }
      },

      OptimizeSchedule: (
        call: grpc.ServerUnaryCall<Record<string, unknown>, unknown>,
        cb: grpc.sendUnaryData<unknown>,
      ) => {
        try {
          const req = call.request as {
            pendingJobs: Array<{
              jobId: string;
              type: string;
              priority: string;
              estimatedDurationMinutes: number;
              deviceId?: string;
              deadline?: string;
              materialType?: string;
            }>;
          };
          log.info('OptimizeSchedule', { jobCount: req.pendingJobs.length });
          const result = service.optimizeSchedule(req);
          cb(null, result);
        } catch (e) {
          log.error('OptimizeSchedule failed', e instanceof Error ? e : undefined);
          cb({ code: grpc.status.INTERNAL, message: 'Internal error' });
        }
      },

      AnalyzeCosts: (
        call: grpc.ServerUnaryCall<Record<string, unknown>, unknown>,
        cb: grpc.sendUnaryData<unknown>,
      ) => {
        try {
          const req = call.request as {
            timeRange: { from: string; to: string };
            breakdown: 'material' | 'ink' | 'labor' | 'device';
          };
          log.info('AnalyzeCosts', { from: req.timeRange.from, to: req.timeRange.to, breakdown: req.breakdown });
          const result = service.analyzeCosts(req);
          cb(null, result);
        } catch (e) {
          log.error('AnalyzeCosts failed', e instanceof Error ? e : undefined);
          cb({ code: grpc.status.INTERNAL, message: 'Internal error' });
        }
      },

      GetDeviceHealth: (
        call: grpc.ServerUnaryCall<Record<string, unknown>, unknown>,
        cb: grpc.sendUnaryData<unknown>,
      ) => {
        try {
          const req = call.request as { deviceId?: string };
          log.info('GetDeviceHealth', { deviceId: req.deviceId ?? 'all' });
          const result = service.getDeviceHealth(req);
          cb(null, result);
        } catch (e) {
          log.error('GetDeviceHealth failed', e instanceof Error ? e : undefined);
          cb({ code: grpc.status.INTERNAL, message: 'Internal error' });
        }
      },

      RecordHealthObservation: (
        call: grpc.ServerUnaryCall<Record<string, unknown>, unknown>,
        cb: grpc.sendUnaryData<unknown>,
      ) => {
        try {
          const req = call.request as {
            deviceId: string;
            health: number;
            trend?: 'improving' | 'stable' | 'degrading';
            jobCount?: number;
            operatingHours?: number;
          };
          log.info('RecordHealthObservation', { deviceId: req.deviceId, health: req.health });
          const result = service.recordHealthObservation(req);
          if (!result.ok) {
            cb({ code: grpc.status.NOT_FOUND, message: String(result.error) });
            return;
          }
          cb(null, result);
        } catch (e) {
          log.error('RecordHealthObservation failed', e instanceof Error ? e : undefined);
          cb({ code: grpc.status.INTERNAL, message: 'Internal error' });
        }
      },

      ForecastHealth: (
        call: grpc.ServerUnaryCall<Record<string, unknown>, unknown>,
        cb: grpc.sendUnaryData<unknown>,
      ) => {
        try {
          const req = call.request as {
            deviceId: string;
            component?: string;
            headFamily?: string;
            temperatureC?: number;
            dropoutRatio?: number;
          };
          log.info('ForecastHealth', { deviceId: req.deviceId, component: req.component ?? 'Print Head' });
          const result = service.forecastHealth(req);
          if (!result) {
            cb({ code: grpc.status.NOT_FOUND, message: `Device '${req.deviceId}' not found` });
            return;
          }
          cb(null, result);
        } catch (e) {
          log.error('ForecastHealth failed', e instanceof Error ? e : undefined);
          cb({ code: grpc.status.INTERNAL, message: 'Internal error' });
        }
      },

      StreamMetrics: (call: grpc.ServerWritableStream<Record<string, unknown>, unknown>) => {
        log.info('StreamMetrics connected');
        const sendMetrics = () => {
          try {
            const snapshot = service.getMetricsSnapshot();
            call.write(snapshot);
          } catch {
            // Stream errors are non-fatal
          }
        };

        sendMetrics();
        const timer = setInterval(sendMetrics, 2000);

        call.on('cancelled', () => {
          clearInterval(timer);
          log.info('StreamMetrics client disconnected');
        });
        call.on('close', () => {
          clearInterval(timer);
          log.info('StreamMetrics stream closed');
        });
        call.on('error', () => {
          clearInterval(timer);
        });
      },

      ScoreNesting: (
        call: grpc.ServerUnaryCall<Record<string, unknown>, unknown>,
        cb: grpc.sendUnaryData<unknown>,
      ) => {
        try {
          const req = call.request as { job: NestingJob };
          log.info('ScoreNesting', { jobId: req.job.jobId, parts: req.job.parts.length });
          const result = scoreNestingEfficiency(req.job);
          cb(null, result);
        } catch (e) {
          log.error('ScoreNesting failed', e instanceof Error ? e : undefined);
          cb({ code: grpc.status.INTERNAL, message: 'Internal error' });
        }
      },

      OptimizeNesting: (
        call: grpc.ServerUnaryCall<Record<string, unknown>, unknown>,
        cb: grpc.sendUnaryData<unknown>,
      ) => {
        try {
          const req = call.request as { job: NestingJob; iterations?: number };
          log.info('OptimizeNesting', { jobId: req.job.jobId, iterations: req.iterations ?? 5 });
          const result = optimizeNesting(req.job, req.iterations ?? 5);
          cb(null, result);
        } catch (e) {
          log.error('OptimizeNesting failed', e instanceof Error ? e : undefined);
          cb({ code: grpc.status.INTERNAL, message: 'Internal error' });
        }
      },

      BatchScoreNesting: (
        call: grpc.ServerUnaryCall<Record<string, unknown>, unknown>,
        cb: grpc.sendUnaryData<unknown>,
      ) => {
        try {
          const req = call.request as { jobs: NestingJob[] };
          log.info('BatchScoreNesting', { jobCount: req.jobs.length });
          const result = scoreBatchNesting(req.jobs);
          cb(null, result);
        } catch (e) {
          log.error('BatchScoreNesting failed', e instanceof Error ? e : undefined);
          cb({ code: grpc.status.INTERNAL, message: 'Internal error' });
        }
      },

      SpectralInference: (
        call: grpc.ServerUnaryCall<Record<string, unknown>, unknown>,
        cb: grpc.sendUnaryData<unknown>,
      ) => {
        try {
          const req = call.request as {
            rgbPixels: number[];
            inkType: string;
            substrate: string;
            illuminant?: string;
            observer?: string;
            dotGainTarget?: number;
          };
          log.info('SpectralInference', { inkType: req.inkType, substrate: req.substrate, pixelCount: req.rgbPixels.length });
          const result = service.inferSpectral(req);
          cb(null, result);
        } catch (e) {
          log.error('SpectralInference failed', e instanceof Error ? e : undefined);
          cb({ code: grpc.status.INTERNAL, message: 'Internal error' });
        }
      },

      GetInkSubstrateProfiles: (
        _call: grpc.ServerUnaryCall<Record<string, unknown>, unknown>,
        cb: grpc.sendUnaryData<unknown>,
      ) => {
        try {
          log.info('GetInkSubstrateProfiles');
          const result = service.getInkSubstrateProfiles();
          cb(null, result);
        } catch (e) {
          log.error('GetInkSubstrateProfiles failed', e instanceof Error ? e : undefined);
          cb({ code: grpc.status.INTERNAL, message: 'Internal error' });
        }
      },
    },
  );

  await new Promise<void>((resolve, reject) => {
    server.bindAsync(
      `0.0.0.0:${PORT}`,
      grpc.ServerCredentials.createInsecure(),
      (err: Error | null) => {
        if (err) {
          reject(err);
          return;
        }
        log.info('ProductionIntel gRPC listening', { port: PORT });
        resolve();
      },
    );
  });

  const healthPort = getHealthCheckPort(PORT);
  const healthServer = http.createServer((_req, res) => {
    if (_req.method === 'GET' && _req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', service: 'production-intel', timestamp: new Date().toISOString() }));
    } else {
      res.writeHead(404);
      res.end();
    }
  });
  healthServer.listen(healthPort, '0.0.0.0', () => {
    log.info('Health check endpoint listening', { port: healthPort });
  });

  const shutdown = async (): Promise<void> => {
    log.info('ProductionIntel shutting down');
    await new Promise<void>(r => server.tryShutdown(() => r()));
    process.exit(0);
  };

  process.on('uncaughtException', (err) => {
    console.error('[FATAL] Uncaught exception in production-intel:', err);
    process.exit(1);
  });
  process.on('unhandledRejection', (reason) => {
    console.error('[FATAL] Unhandled rejection in production-intel:', reason);
    process.exit(1);
  });

  process.on('SIGTERM', () => void shutdown());
  process.on('SIGINT', () => void shutdown());

  log.info('ProductionIntel ready', {
    devices: service['devices'].length,
    historicalJobs: service['jobs'].length,
  });
}

main().catch((e: unknown) => {
  log.error('ProductionIntel fatal', e instanceof Error ? e : new Error(String(e)));
  process.exit(1);
});

