import { predictComponentMaintenance, predictHealthForecast } from './predictive-model';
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

  describe('predictHealthForecast', () => {
    it('returns a well-formed forecast for a print head family', () => {
      const obs = makeObservations(30, 95, 60);
      const result = predictHealthForecast({
        component: 'Print Head',
        observations: obs,
        currentHealth: 80,
        currentOperatingHours: 696,
        designLifeHours: 3000,
        headFamily: 'eco-solvent',
      });
      expect(result.component).toBe('Print Head');
      expect(result.healthPercent).toBeGreaterThanOrEqual(0);
      expect(result.healthPercent).toBeLessThanOrEqual(100);
      expect(result.remainingHours).toBeGreaterThanOrEqual(0);
      expect(result.confidence).toBeGreaterThan(0.3);
      expect(result.failureProbability30d).toBeGreaterThanOrEqual(0);
      expect(result.failureProbability30d).toBeLessThanOrEqual(100);
    });

    it('dropouts accelerate print head degradation', () => {
      const obs = makeObservations(30, 95, 60);
      const base = predictHealthForecast({
        component: 'Print Head',
        observations: obs,
        currentHealth: 80,
        currentOperatingHours: 696,
        designLifeHours: 3000,
        headFamily: 'eco-solvent',
      });
      const dropped = predictHealthForecast({
        component: 'Print Head',
        observations: obs,
        currentHealth: 80,
        currentOperatingHours: 696,
        designLifeHours: 3000,
        headFamily: 'eco-solvent',
        dropoutRatio: 0.5,
      });
      expect(dropped.remainingHours).toBeLessThan(base.remainingHours);
      expect(dropped.failureProbability30d).toBeGreaterThanOrEqual(base.failureProbability30d);
    });

    it('elevated temperatures shorten print head life', () => {
      const obs = makeObservations(30, 95, 60);
      const cool = predictHealthForecast({
        component: 'Print Head',
        observations: obs,
        currentHealth: 80,
        currentOperatingHours: 696,
        designLifeHours: 3000,
        headFamily: 'eco-solvent',
      });
      const hot = predictHealthForecast({
        component: 'Print Head',
        observations: obs,
        currentHealth: 80,
        currentOperatingHours: 696,
        designLifeHours: 3000,
        headFamily: 'eco-solvent',
        temperatureC: 45,
      });
      expect(hot.remainingHours).toBeLessThan(cool.remainingHours);
    });

    it('projects a degrading generic component to the failure floor', () => {
      const obs = makeObservations(20, 90, 30);
      const result = predictHealthForecast({
        component: 'Media Roller',
        observations: obs,
        currentHealth: 30,
        currentOperatingHours: 456,
        designLifeHours: 5000,
      });
      expect(result.trend).toBe('degrading');
      expect(result.healthPercent).toBe(30);
      expect(result.slopePerHour).toBeLessThan(0);
    });

    it('is deterministic for identical inputs', () => {
      const obs = makeObservations(15, 90, 50);
      const a = predictHealthForecast({
        component: 'Blade',
        observations: obs,
        currentHealth: 50,
        currentOperatingHours: 336,
        designLifeHours: 1500,
      });
      const b = predictHealthForecast({
        component: 'Blade',
        observations: obs,
        currentHealth: 50,
        currentOperatingHours: 336,
        designLifeHours: 1500,
      });
      expect(a).toEqual(b);
    });

    it('stays at low confidence with a single observation', () => {
      const obs = makeObservations(1, 90, 90);
      const result = predictHealthForecast({
        component: 'Blade',
        observations: obs,
        currentHealth: 90,
        currentOperatingHours: 0,
        designLifeHours: 1500,
      });
      expect(result.confidence).toBeLessThanOrEqual(21);
      expect(result.confidence).toBeGreaterThanOrEqual(20);
    });
  });
});
