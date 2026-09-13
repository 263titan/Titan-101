import {
  registerProfile,
  seedProfiles,
  clearProfiles,
  getProfile,
  isSupported,
  listModels,
  getCapabilities,
  getConsumableLimits,
  type ExtendedProfile,
} from './index.js';

function makeProfile(model: string): ExtendedProfile {
  return {
    profileId: `test-${model.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    brand: 'TestBrand',
    models: [model],
    protocol: 'HPGL',
    defaultBaudRate: 38400,
    maxBedWidthMm: 640,
    maxBedLengthMm: 5000,
    capabilities: {
      protocols: ['HPGL'],
      supportsArms: true,
      supportsCut: true,
      supportsPrint: false,
      cutModes: ['standard'],
      maxSpeedMms: 500,
      maxPressureGrams: 450,
      maxToolPositions: 2,
    },
  };
}

beforeEach(() => {
  clearProfiles();
});

describe('device profile registry', () => {
  it('registers and retrieves a profile by model', () => {
    registerProfile(makeProfile('GS-24'));
    expect(getProfile('GS-24')?.brand).toBe('TestBrand');
  });

  it('reports unknown models as unsupported', () => {
    expect(getProfile('NOPE-1')).toBeUndefined();
    expect(isSupported('NOPE-1')).toBe(false);
  });

  it('lists registered models', () => {
    registerProfile(makeProfile('GS-24'));
    registerProfile(makeProfile('CE7000'));
    expect(listModels().sort()).toEqual(['CE7000', 'GS-24']);
  });

  it('summarizes capabilities for a known model', () => {
    registerProfile(makeProfile('GS-24'));
    const caps = getCapabilities('GS-24');
    expect(caps).toMatchObject({ maxBedWidthMm: 640, defaultBaudRate: 38400, supportsArms: true });
  });

  it('returns undefined capabilities for unknown models', () => {
    expect(getCapabilities('NOPE-1')).toBeUndefined();
  });

  it('seeds multiple profiles and counts them', () => {
    expect(seedProfiles([makeProfile('A'), makeProfile('B')])).toBe(2);
    expect(isSupported('A')).toBe(true);
    expect(isSupported('B')).toBe(true);
  });

  it('returns consumable limits when the profile declares them', () => {
    const profile = makeProfile('GS-24');
    profile.consumables = { inkReservoirMl: 220, bladeMaxMeters: 5000 };
    registerProfile(profile);
    expect(getConsumableLimits('GS-24')).toEqual({ inkReservoirMl: 220, bladeMaxMeters: 5000 });
  });

  it('returns undefined limits for unknown models or profiles without limits', () => {
    registerProfile(makeProfile('GS-24'));
    expect(getConsumableLimits('GS-24')).toBeUndefined();
    expect(getConsumableLimits('NOPE-1')).toBeUndefined();
  });
});
