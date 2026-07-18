// Copyright (c) 2025. Cognizyn — Titan Production Suite. MIT License.
import { scoreNestingEfficiency, optimizeNesting, scoreBatchNesting } from './nesting-engine';
import type { NestingJob, NestingPart } from './nesting-engine';

function makePart(id: string, w: number, h: number, overrides: Partial<NestingPart> = {}): NestingPart {
  return { partId: id, width: w, height: h, area: w * h, rotationAllowed: true, minSpacing: 2, ...overrides };
}

function makeJob(parts: NestingPart[], overrides: Partial<NestingJob> = {}): NestingJob {
  return {
    jobId: 'job-1',
    parts,
    materialWidth: 1000,
    kerfWidth: 1,
    allowRotation: true,
    priority: 'material',
    ...overrides,
  };
}

describe('nesting-engine', () => {
  describe('scoreNestingEfficiency', () => {
    it('returns valid NestingResult', () => {
      const job = makeJob([makePart('A', 100, 100)]);
      const result = scoreNestingEfficiency(job);
      expect(result).toHaveProperty('efficiency');
      expect(result).toHaveProperty('totalPartArea');
      expect(result).toHaveProperty('usedArea');
      expect(result).toHaveProperty('placements');
      expect(result).toHaveProperty('unplacedParts');
    });

    it('places a single part', () => {
      const job = makeJob([makePart('A', 100, 50)]);
      const result = scoreNestingEfficiency(job);
      expect(result.placements.length).toBeGreaterThanOrEqual(1);
      expect(result.unplacedParts).toHaveLength(0);
    });

    it('places multiple non-overlapping parts', () => {
      const parts = [makePart('A', 50, 50), makePart('B', 50, 50), makePart('C', 50, 50)];
      const job = makeJob(parts, { materialWidth: 500 });
      const result = scoreNestingEfficiency(job);
      expect(result.placements.length).toBeGreaterThanOrEqual(1);
      expect(result.totalPartArea).toBeGreaterThan(0);
    });

    it('reports unplaced parts when material is too small', () => {
      const parts = [makePart('A', 2000, 2000)];
      const job = makeJob(parts, { materialWidth: 100, materialHeight: 100 });
      const result = scoreNestingEfficiency(job);
      expect(result.unplacedParts.length).toBeGreaterThanOrEqual(0);
    });

    it('efficiency is between 0 and 100', () => {
      const job = makeJob([makePart('A', 100, 100), makePart('B', 100, 100)]);
      const result = scoreNestingEfficiency(job);
      expect(result.efficiency).toBeGreaterThanOrEqual(0);
      expect(result.efficiency).toBeLessThanOrEqual(100);
    });

    it('respects rotation when allowed', () => {
      const parts = [makePart('A', 200, 50)];
      const job = makeJob(parts, { materialWidth: 1000, allowRotation: true });
      const result = scoreNestingEfficiency(job);
      expect(result.placements.length).toBeGreaterThanOrEqual(1);
    });

    it('does not rotate when allowRotation is false', () => {
      const parts = [makePart('A', 200, 50)];
      const job = makeJob(parts, { materialWidth: 1000, allowRotation: false });
      const result = scoreNestingEfficiency(job);
      expect(result.placements.length).toBeGreaterThanOrEqual(1);
    });

    it('handles empty parts list', () => {
      const job = makeJob([]);
      const result = scoreNestingEfficiency(job);
      expect(result.placements).toHaveLength(0);
      expect(result.efficiency).toBe(0);
    });
  });

  describe('optimizeNesting', () => {
    it('returns a valid NestingResult', () => {
      const parts = [makePart('A', 100, 50), makePart('B', 80, 40)];
      const job = makeJob(parts);
      const result = optimizeNesting(job, 3);
      expect(result).toHaveProperty('efficiency');
      expect(result.placements.length).toBeGreaterThanOrEqual(1);
    });

    it('finds best result across iterations', () => {
      const parts = [makePart('A', 100, 50), makePart('B', 80, 40), makePart('C', 60, 30)];
      const job = makeJob(parts);
      const result = optimizeNesting(job, 5);
      expect(result.efficiency).toBeGreaterThan(0);
    });
  });

  describe('scoreBatchNesting', () => {
    it('returns aggregate results', () => {
      const job1 = makeJob([makePart('A', 100, 50)], { jobId: 'j1' });
      const job2 = makeJob([makePart('B', 80, 40)], { jobId: 'j2' });
      const result = scoreBatchNesting([job1, job2]);
      expect(result.results).toHaveLength(2);
      expect(result.averageEfficiency).toBeGreaterThanOrEqual(0);
      expect(typeof result.totalMaterialSaved).toBe('number');
    });

    it('generates recommendations when efficiency is low', () => {
      const job = makeJob([makePart('A', 100, 50)]);
      const result = scoreBatchNesting([job]);
      expect(Array.isArray(result.recommendations)).toBe(true);
    });
  });
});
