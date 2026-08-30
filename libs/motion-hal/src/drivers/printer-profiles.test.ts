import {
  getExtendedPrinterProfileByModel,
  getExtendedPrinterProfileById,
  findExtendedPrinterProfileByUsbId,
  getAllExtendedPrinterProfiles,
} from './printer-profiles.js';

describe('Printer Profile Engine', () => {
  test('registers the Hoson XP600 profile', () => {
    const profile = getExtendedPrinterProfileByModel('hoson-xp600')!;
    expect(profile).toBeDefined();
    expect(profile.category).toBe('printer');
    expect(profile.protocol).toBe('hoson-tcp');
    expect(profile.defaultPort).toBe(9100);
    expect(profile.maxPrintWidthMm).toBe(1600);
  });

  test('resolves hoson-xp600 profile by model string', () => {
    const profile = getExtendedPrinterProfileByModel('hoson-xp600');
    expect(profile).toBeDefined();
    expect(profile?.printhead.totalNozzles).toBe(1080);
    expect(profile?.printhead.channelCount).toBe(6);
    expect(profile?.printhead.nozzlesPerChannel).toBe(180);
    expect(profile?.printhead.dropVolumesPl.small).toBe(4.5);
    expect(profile?.printhead.dropVolumesPl.medium).toBe(9.0);
    expect(profile?.printhead.dropVolumesPl.large).toBe(20.0);
  });

  test('resolves profile by friendly model name with whitespace', () => {
    const profile = getExtendedPrinterProfileByModel('Hoson XP600 V3');
    expect(profile?.id).toBe('hoson-xp600');
  });

  test('resolves profile by USB VID/PID pinning (hex string)', () => {
    const profile = findExtendedPrinterProfileByUsbId('0x04b4', '0x5448');
    expect(profile?.id).toBe('hoson-xp600');
  });

  test('resolves profile by USB VID/PID pinning (numeric)', () => {
    const profile = findExtendedPrinterProfileByUsbId(0x04b4, 0x5448);
    expect(profile?.id).toBe('hoson-xp600');
  });

  test('returns undefined for unknown USB pinning', () => {
    const profile = findExtendedPrinterProfileByUsbId('1234', 'abcd');
    expect(profile).toBeUndefined();
  });

  test('resolves profile by id', () => {
    expect(getExtendedPrinterProfileById('hoson-xp600')?.model).toBe('XP600-V3');
    expect(getExtendedPrinterProfileById('nope')).toBeUndefined();
  });

  test('lists all printer profiles', () => {
    const profiles = getAllExtendedPrinterProfiles();
    expect(profiles.length).toBeGreaterThanOrEqual(1);
    expect(profiles.some((p) => p.id === 'hoson-xp600')).toBe(true);
  });
});
