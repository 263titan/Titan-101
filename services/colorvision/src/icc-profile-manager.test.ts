// Copyright (c) 2025. Cognizyn — Titan Production Suite. MIT License.
import { ICCProfileManager } from './icc-profile-manager';

describe('ICCProfileManager', () => {
  let manager: ICCProfileManager;

  beforeEach(() => {
    manager = new ICCProfileManager();
  });

  describe('registerProfile', () => {
    it('returns a ManagedProfile with generated id', () => {
      const profile = manager.registerProfile('/path/to/profile.icc', 'Test Profile');
      expect(profile.id).toBeDefined();
      expect(profile.id.length).toBeGreaterThan(0);
      expect(profile.name).toBe('Test Profile');
      expect(profile.filePath).toBe('/path/to/profile.icc');
    });

    it('sets default metadata correctly', () => {
      const profile = manager.registerProfile('/test.icc', 'Test');
      expect(profile.type).toBe('icc');
      expect(profile.useCount).toBe(0);
      expect(profile.createdAt).toBeDefined();
      expect(new Date(profile.createdAt).getTime()).toBeGreaterThan(0);
    });

    it('accepts tags', () => {
      const profile = manager.registerProfile('/test.icc', 'Test', ['coated', 'CMYK']);
      expect(profile.tags).toEqual(['coated', 'CMYK']);
    });

    it('generates unique IDs', () => {
      const p1 = manager.registerProfile('/a.icc', 'A');
      const p2 = manager.registerProfile('/b.icc', 'B');
      expect(p1.id).not.toBe(p2.id);
    });

    it('computes a checksum', () => {
      const profile = manager.registerProfile('/test.icc', 'Test');
      expect(profile.checksum).toBeDefined();
      expect(profile.checksum.length).toBe(64);
    });
  });

  describe('registerProfileFromData', () => {
    it('parses a valid ICC header', () => {
      const data = Buffer.alloc(256);
      data.writeUInt32BE(256, 0);
      data.write('argb', 4, 4, 'ascii');
      data.writeUInt8(4, 8);
      data.writeUInt8(0, 9);
      data.writeUInt8(2, 10);
      data.write('mntr', 12, 4, 'ascii');
      data.write('CMYK', 16, 4, 'ascii');
      data.write('Lab ', 20, 4, 'ascii');
      data.writeUInt32BE(1, 64);
      const profile = manager.registerProfileFromData(data, '/test.icc', 'CMYK Profile');
      expect(profile.colorSpace).toBe('CMYK');
      expect(profile.pcs).toBe('Lab');
      expect(profile.profileClass).toBe('mntr');
      expect(profile.sizeBytes).toBe(256);
    });

    it('handles invalid data gracefully', () => {
      const data = Buffer.alloc(10);
      const profile = manager.registerProfileFromData(data, '/tiny.icc', 'Tiny');
      expect(profile.type).toBe('icc');
      expect(profile.sizeBytes).toBe(10);
    });

    it('parses version correctly from header bytes', () => {
      const data = Buffer.alloc(256);
      data.writeUInt32BE(256, 0);
      data.write('argb', 4, 4, 'ascii');
      data.writeUInt8(4, 8);
      data.writeUInt8(2, 9);
      data.writeUInt8(1, 10);
      data.write('mntr', 12, 4, 'ascii');
      data.write('RGB ', 16, 4, 'ascii');
      data.write('Lab ', 20, 4, 'ascii');
      data.writeUInt32BE(0, 64);
      const profile = manager.registerProfileFromData(data, '/rgb.icc', 'RGB Profile');
      expect(profile.version).toBe('4.2.1');
    });
  });

  describe('listProfiles', () => {
    it('returns all profiles with no filter', () => {
      manager.registerProfile('/a.icc', 'A');
      manager.registerProfile('/b.icc', 'B');
      manager.registerProfile('/c.icc', 'C');
      expect(manager.listProfiles()).toHaveLength(3);
    });

    it('filters by colorSpace', () => {
      const p1 = manager.registerProfile('/rgb.icc', 'RGB');
      p1.colorSpace = 'RGB ';
      const p2 = manager.registerProfile('/cmyk.icc', 'CMYK');
      p2.colorSpace = 'CMYK';
      const rgbOnly = manager.listProfiles({ colorSpace: 'RGB' });
      expect(rgbOnly.length).toBeGreaterThanOrEqual(1);
      expect(rgbOnly.every((p) => p.colorSpace.includes('RGB'))).toBe(true);
    });

    it('filters by type', () => {
      manager.registerProfile('/a.icc', 'A');
      expect(manager.listProfiles({ type: 'icc' })).toHaveLength(1);
    });

    it('filters by tag', () => {
      manager.registerProfile('/a.icc', 'A', ['matte']);
      manager.registerProfile('/b.icc', 'B', ['glossy']);
      const matte = manager.listProfiles({ tag: 'matte' });
      expect(matte).toHaveLength(1);
      expect(matte[0]!.name).toBe('A');
    });

    it('returns empty array when no profiles match', () => {
      manager.registerProfile('/a.icc', 'A');
      expect(manager.listProfiles({ colorSpace: 'XYZ' })).toHaveLength(0);
    });
  });

  describe('deleteProfile', () => {
    it('removes a profile and returns true', () => {
      const profile = manager.registerProfile('/test.icc', 'Test');
      expect(manager.deleteProfile(profile.id)).toBe(true);
      expect(manager.listProfiles()).toHaveLength(0);
    });

    it('returns false for non-existent profile', () => {
      expect(manager.deleteProfile('nonexistent')).toBe(false);
    });
  });

  describe('compareProfiles', () => {
    it('returns high score for similar profiles', () => {
      const p1 = manager.registerProfile('/a.icc', 'Profile A');
      const p2 = manager.registerProfile('/b.icc', 'Profile B');
      const result = manager.compareProfiles(p1.id, p2.id);
      expect(result.matchScore).toBeGreaterThanOrEqual(80);
      expect(result.differences.length).toBe(0);
    });

    it('returns low score when color spaces differ', () => {
      const p1 = manager.registerProfile('/a.icc', 'RGB Profile');
      p1.colorSpace = 'RGB ';
      const p2 = manager.registerProfile('/b.icc', 'CMYK Profile');
      p2.colorSpace = 'CMYK';
      const result = manager.compareProfiles(p1.id, p2.id);
      expect(result.matchScore).toBeLessThan(80);
      expect(result.differences.some((d) => d.includes('Color space'))).toBe(true);
    });

    it('handles missing profiles', () => {
      const result = manager.compareProfiles('missing1', 'missing2');
      expect(result.matchScore).toBe(0);
      expect(result.differences.length).toBeGreaterThan(0);
    });

    it('provides a recommendation string', () => {
      const p1 = manager.registerProfile('/a.icc', 'A');
      const p2 = manager.registerProfile('/b.icc', 'B');
      const result = manager.compareProfiles(p1.id, p2.id);
      expect(typeof result.recommendation).toBe('string');
      expect(result.recommendation.length).toBeGreaterThan(0);
    });
  });

  describe('createDeviceLink', () => {
    it('creates a DeviceLinkProfile', () => {
      const src = manager.registerProfile('/src.icc', 'Source');
      const tgt = manager.registerProfile('/tgt.icc', 'Target');
      const link = manager.createDeviceLink(src.id, tgt.id, { preserveBlack: true, bpc: false });
      expect(link.sourceProfile).toBe('Source');
      expect(link.targetProfile).toBe('Target');
      expect(link.preserveBlack).toBe(true);
      expect(link.blackPointCompensation).toBe(false);
    });

    it('throws for missing source profile', () => {
      const tgt = manager.registerProfile('/tgt.icc', 'Target');
      expect(() => manager.createDeviceLink('missing', tgt.id, { preserveBlack: false, bpc: false })).toThrow();
    });

    it('throws for missing target profile', () => {
      const src = manager.registerProfile('/src.icc', 'Source');
      expect(() => manager.createDeviceLink(src.id, 'missing', { preserveBlack: false, bpc: false })).toThrow();
    });
  });

  describe('getSpotColorLibrary', () => {
    it('returns 50+ Pantone colors', () => {
      const colors = manager.getSpotColorLibrary('Pantone');
      expect(colors.length).toBeGreaterThanOrEqual(50);
      for (const c of colors) {
        expect(c.library).toBe('Pantone');
        expect(c.hex).toMatch(/^#[0-9A-F]{6}$/);
      }
    });

    it('returns HKS colors', () => {
      expect(manager.getSpotColorLibrary('HKS').length).toBeGreaterThanOrEqual(20);
    });

    it('returns TOYO colors', () => {
      expect(manager.getSpotColorLibrary('TOYO').length).toBeGreaterThanOrEqual(30);
    });

    it('returns DIC colors', () => {
      expect(manager.getSpotColorLibrary('DIC').length).toBeGreaterThanOrEqual(30);
    });
  });

  describe('findNearestSpotColor', () => {
    it('finds nearest Pantone color for red', () => {
      const result = manager.findNearestSpotColor({ L: 44, a: 70, b: 48 });
      expect(result.name).toContain('PANTONE');
      expect(result.deltaE).toBeLessThan(1.0);
    });

    it('finds nearest color in specific library', () => {
      const result = manager.findNearestSpotColor({ L: 55, a: -37, b: -50 }, 'Pantone');
      expect(result.library).toBe('Pantone');
      expect(result.deltaE).toBeGreaterThanOrEqual(0);
    });

    it('returns deltaE of 0 for exact match', () => {
      const result = manager.findNearestSpotColor({ L: 16, a: 0, b: 0 });
      expect(result.deltaE).toBe(0);
    });

    it('searches all libraries when no library specified', () => {
      const result = manager.findNearestSpotColor({ L: 50, a: 50, b: 20 });
      expect(result.library).toBeDefined();
      expect(typeof result.deltaE).toBe('number');
    });
  });

  describe('getProfileRecommendations', () => {
    it('returns profiles matching vendor', () => {
      const p1 = manager.registerProfile('/epson.icc', 'Epson SC-P900');
      p1.manufacturer = 'Epson';
      p1.tags = ['SC-P900', 'photo'];
      p1.colorSpace = 'CMYK';
      const p2 = manager.registerProfile('/canon.icc', 'Canon PRO-1000');
      p2.manufacturer = 'Canon';
      p2.tags = ['PRO-1000'];
      const recs = manager.getProfileRecommendations('Epson', 'SC-P900', 'glossy');
      expect(recs.length).toBeGreaterThanOrEqual(1);
      expect(recs[0]!.name).toBe('Epson SC-P900');
    });

    it('returns empty for no matches', () => {
      manager.registerProfile('/a.icc', 'A');
      expect(manager.getProfileRecommendations('Xerox', 'VersaLink', 'bond')).toHaveLength(0);
    });

    it('scores substrate tag matches', () => {
      const p = manager.registerProfile('/matte.icc', 'Matte Profile');
      p.tags = ['matte', 'coated'];
      p.manufacturer = 'HP';
      p.colorSpace = 'CMYK';
      expect(manager.getProfileRecommendations('HP', 'Latex', 'matte')).toHaveLength(1);
    });
  });
});
