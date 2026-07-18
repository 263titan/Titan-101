// Copyright (c) 2025. Cognizyn — Titan Production Suite. MIT License.
import { FontActivator } from './font-activator';

describe('FontActivator', () => {
  let activator: FontActivator;

  beforeEach(() => {
    activator = new FontActivator();
  });

  describe('activate', () => {
    it('returns an ActivationRecord', async () => {
      const record = await activator.activate('/fake/font.ttf');
      expect(record).toHaveProperty('activationId');
      expect(record).toHaveProperty('fontPath');
      expect(record).toHaveProperty('activatedAt');
      expect(record.fontPath).toBe('/fake/font.ttf');
    });

    it('generates unique activation IDs', async () => {
      const r1 = await activator.activate('/font1.ttf');
      const r2 = await activator.activate('/font2.ttf');
      expect(r1.activationId).not.toBe(r2.activationId);
    });
  });

  describe('deactivate', () => {
    it('returns true for valid activation', async () => {
      const record = await activator.activate('/font.ttf');
      const result = await activator.deactivate(record.activationId);
      expect(result).toBe(true);
    });

    it('returns false for non-existent activation', async () => {
      const result = await activator.deactivate('nonexistent-id');
      expect(result).toBe(false);
    });

    it('removes the activation from list', async () => {
      const record = await activator.activate('/font.ttf');
      await activator.deactivate(record.activationId);
      expect(activator.listActive()).toHaveLength(0);
    });
  });

  describe('isActive', () => {
    it('returns true for activated font', async () => {
      await activator.activate('/my-font.ttf');
      expect(activator.isActive('/my-font.ttf')).toBe(true);
    });

    it('returns false for non-activated font', () => {
      expect(activator.isActive('/not-activated.ttf')).toBe(false);
    });

    it('returns false after deactivation', async () => {
      const record = await activator.activate('/font.ttf');
      await activator.deactivate(record.activationId);
      expect(activator.isActive('/font.ttf')).toBe(false);
    });
  });

  describe('listActive', () => {
    it('returns empty list initially', () => {
      expect(activator.listActive()).toHaveLength(0);
    });

    it('lists all active activations', async () => {
      await activator.activate('/a.ttf');
      await activator.activate('/b.ttf');
      expect(activator.listActive()).toHaveLength(2);
    });
  });

  describe('getActivationDir', () => {
    it('returns a non-empty string path', () => {
      const dir = activator.getActivationDir();
      expect(typeof dir).toBe('string');
      expect(dir.length).toBeGreaterThan(0);
    });
  });
});
