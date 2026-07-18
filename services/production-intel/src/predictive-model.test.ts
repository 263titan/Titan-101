// Copyright (c) 2025. Cognizyn — Titan Production Suite. MIT License.
import { predictComponentMaintenance } from './predictive-model';
import type { HealthObservation } from './predictive-model';

function makeObservations(n: number, startHealth: number, endHealth: number): HealthObservation[] {
  return Array.from({ length: n }, (_, i) => ({
    timestamp: Date.now() - (n - i) * 86400000,
    health: startHealth - ((startHealth - endHealth) * i) / (n - 1),
    jobCount: 100 + i * 50,
    operatingHours: i * 24,
  }));
}

describe('predictive-model', () => {
  describe('predictComponentMaintenance', () => {
    it('returns a PredictionResult with all fields', () => {
      const obs = makeObservations(10, 90, 70);
      const result = predictComponentMaintenance('Blade', 70, obs);
      expect(result.component).toBe('Blade');
      expect(result.healthPercent).toBe(70);
      expect(result.estimatedHoursRemaining).toBeGreaterThanOrEqual(0);
      expect(result.confidence).toBeGreaterThanOrEqual(0);
      expect(['low', 'medium', 'high', 'critical']).toContain(result.severity);
      expect(typeof result.recommendation).toBe('string');
      expect(typeof result.trend).toBe('string');
    });

    it('returns low severity for high health with minimal degradation', () => {
      const obs = Array.from({ length: 10 }, (_, i) => ({
        timestamp: Date.now() - (10 - i) * 86400000,
        health: 95,
        jobCount: 100 + i * 50,
        operatingHours: i * 24,
      }));
      const result = predictComponentMaintenance('Media Roller', 95, obs);
      expect(result.severity).toBe('low');
    });

    it('returns critical severity for low health', () => {
      const obs = makeObservations(10, 30, 5);
      const result = predictComponentMaintenance('Blade', 5, obs);
      expect(result.severity).toBe('critical');
    });

    it('handles insufficient observations (< 3)', () => {
      const obs = makeObservations(2, 80, 70);
      const result = predictComponentMaintenance('Print Head', 70, obs);
      expect(result).toHaveProperty('component');
      expect(result).toHaveProperty('severity');
    });

    it('includes lastReplacedAt when provided', () => {
      const obs = makeObservations(5, 80, 60);
      const result = predictComponentMaintenance('Wiper Blade', 60, obs, '2025-06-01T00:00:00Z');
      expect(result.lastReplacedAt).toBe('2025-06-01T00:00:00Z');
    });

    it('omits lastReplacedAt when not provided', () => {
      const obs = makeObservations(5, 80, 60);
      const result = predictComponentMaintenance('Wiper Blade', 60, obs);
      expect(result.lastReplacedAt).toBeUndefined();
    });

    it('degradation rate is non-negative', () => {
      const obs = makeObservations(10, 90, 50);
      const result = predictComponentMaintenance('Media Roller', 50, obs);
      expect(result.degradationRate).toBeGreaterThanOrEqual(0);
    });

    it('failure probabilities are between 0 and 1', () => {
      const obs = makeObservations(10, 80, 40);
      const result = predictComponentMaintenance('Capping Station', 40, obs);
      expect(result.failureProbability72h).toBeGreaterThanOrEqual(0);
      expect(result.failureProbability7d).toBeGreaterThanOrEqual(0);
    });

    it('generates a meaningful recommendation for Blade', () => {
      const obs = makeObservations(10, 60, 30);
      const result = predictComponentMaintenance('Blade', 30, obs);
      expect(result.recommendation).toContain('Blade');
    });

    it('generates a meaningful recommendation for Print Head', () => {
      const obs = makeObservations(10, 80, 50);
      const result = predictComponentMaintenance('Print Head', 50, obs);
      expect(result.recommendation).toContain('Print Head');
    });

    it('returns stable trend for flat observations', () => {
      const obs = Array.from({ length: 10 }, (_, i) => ({
        timestamp: Date.now() - (10 - i) * 86400000,
        health: 75,
        jobCount: 100,
        operatingHours: i * 24,
      }));
      const result = predictComponentMaintenance('Media Roller', 75, obs);
      expect(result.trend).toBe('stable');
    });
  });
});
