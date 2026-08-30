// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// DeviceSync â€” Certified Driver Registry
// Manages the catalog of certified device drivers for the Titan ecosystem.
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

import { createLogger, generateId } from '@titan/common';

const log = createLogger('devicesync:registry');

// â”€â”€ Types â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export type DeviceCategory = 'printer' | 'cutter' | 'print-and-cut' | 'scanner' | 'laminator';

export interface DriverEntry {
  driverId: string;
  vendor: string;
  model: string;
  category: DeviceCategory;
  version: string;
  apiVersion: string;
  certifiedAt: string;
  validUntil: string;
  certGrade: string;
  certId: string;
  downloadUrl: string;
  checksumSha256: string;
  minSdkVersion: string;
  capabilities: string[];
  supportedMedia: string[];
  maxSpeedMmPerSec: number;
  maxWidthMm: number;
  dpi: number;
  colorChannels: number;
  status: 'active' | 'deprecated' | 'revoked';
}

export interface DriverSearchResult {
  drivers: DriverEntry[];
  total: number;
  page: number;
  pageSize: number;
}

// â”€â”€ Registry â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

const registry: Map<string, DriverEntry> = new Map();

// â”€â”€ Seed with known manufacturers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

const KNOWN_DRIVERS: Array<Omit<DriverEntry, 'driverId' | 'certId' | 'checksumSha256'>> = [
  // Printers
  { vendor: 'Roland', model: 'VersaCAMM VS-640i', category: 'print-and-cut', version: '3.2.1', apiVersion: '2.0', certifiedAt: '2026-01-15', validUntil: '2027-01-15', certGrade: 'Titan-Device-Certified-PrintAndCut', downloadUrl: '', minSdkVersion: '2.0', capabilities: ['print', 'cut', 'contour'], supportedMedia: ['vinyl', 'paper', 'canvas', 'film'], maxSpeedMmPerSec: 500, maxWidthMm: 1600, dpi: 1440, colorChannels: 6, status: 'active' },
  { vendor: 'Roland', model: 'TrueVIS VG3-640', category: 'print-and-cut', version: '4.0.0', apiVersion: '2.0', certifiedAt: '2026-03-01', validUntil: '2027-03-01', certGrade: 'Titan-Device-Certified-PrintAndCut', downloadUrl: '', minSdkVersion: '2.0', capabilities: ['print', 'cut', 'contour', 'white-ink'], supportedMedia: ['vinyl', 'paper', 'canvas', 'film', 'leather'], maxSpeedMmPerSec: 600, maxWidthMm: 1600, dpi: 1440, colorChannels: 8, status: 'active' },
  { vendor: 'Epson', model: 'SureColor S80600', category: 'printer', version: '2.5.0', apiVersion: '2.0', certifiedAt: '2026-02-10', validUntil: '2027-02-10', certGrade: 'Titan-Device-Certified-Print', downloadUrl: '', minSdkVersion: '2.0', capabilities: ['print', 'white-ink', 'varnish'], supportedMedia: ['vinyl', 'paper', 'canvas', 'film'], maxSpeedMmPerSec: 400, maxWidthMm: 1620, dpi: 1440, colorChannels: 10, status: 'active' },
  { vendor: 'HP', model: 'Latex R2000', category: 'printer', version: '1.8.2', apiVersion: '2.0', certifiedAt: '2026-04-20', validUntil: '2027-04-20', certGrade: 'Titan-Device-Certified-Print', downloadUrl: '', minSdkVersion: '2.0', capabilities: ['print', 'white-ink', 'varnish'], supportedMedia: ['vinyl', 'paper', 'canvas', 'film', 'rigid'], maxSpeedMmPerSec: 350, maxWidthMm: 2000, dpi: 1200, colorChannels: 7, status: 'active' },
  { vendor: 'Mimaki', model: 'JFX200-2513', category: 'printer', version: '2.1.0', apiVersion: '2.0', certifiedAt: '2026-05-01', validUntil: '2027-05-01', certGrade: 'Titan-Device-Certified-Print', downloadUrl: '', minSdkVersion: '2.0', capabilities: ['print', 'white-ink', 'primer'], supportedMedia: ['rigid', 'vinyl', 'film', 'wood', 'glass'], maxSpeedMmPerSec: 200, maxWidthMm: 2500, dpi: 1200, colorChannels: 7, status: 'active' },
  { vendor: 'Hoson', model: 'XP600-V3', category: 'printer', version: '1.0.0', apiVersion: '2.0', certifiedAt: '2026-08-01', validUntil: '2027-08-01', certGrade: 'Titan-Device-Certified-Print', downloadUrl: '', minSdkVersion: '2.0', capabilities: ['print', 'white-ink', 'vsdt'], supportedMedia: ['vinyl', 'paper', 'canvas', 'film'], maxSpeedMmPerSec: 300, maxWidthMm: 1600, dpi: 1440, colorChannels: 6, status: 'active' },

  // Cutters
  { vendor: 'Roland', model: 'GR', category: 'cutter', version: '2.3.0', apiVersion: '2.0', certifiedAt: '2026-01-20', validUntil: '2027-01-20', certGrade: 'Titan-Device-Certified-Cut', downloadUrl: '', minSdkVersion: '2.0', capabilities: ['cut', 'crease', 'perforate'], supportedMedia: ['vinyl', 'paper', 'cardstock', 'foil'], maxSpeedMmPerSec: 1400, maxWidthMm: 1600, dpi: 0, colorChannels: 0, status: 'active' },
  { vendor: 'Graphtec', model: 'CE7000', category: 'cutter', version: '3.0.1', apiVersion: '2.0', certifiedAt: '2026-02-28', validUntil: '2027-02-28', certGrade: 'Titan-Device-Certified-Cut', downloadUrl: '', minSdkVersion: '2.0', capabilities: ['cut', 'crease', 'tangent', 'bezier'], supportedMedia: ['vinyl', 'paper', 'cardstock', 'rubber', 'magnetic'], maxSpeedMmPerSec: 1500, maxWidthMm: 1300, dpi: 0, colorChannels: 0, status: 'active' },
  { vendor: 'Summa', model: 'S Class III T180', category: 'cutter', version: '1.5.0', apiVersion: '2.0', certifiedAt: '2026-06-01', validUntil: '2027-06-01', certGrade: 'Titan-Device-Certified-Cut', downloadUrl: '', minSdkVersion: '2.0', capabilities: ['cut', 'crease', 'print-and-cut'], supportedMedia: ['vinyl', 'paper', 'cardstock', 'thick-board'], maxSpeedMmPerSec: 1400, maxWidthMm: 1800, dpi: 0, colorChannels: 0, status: 'active' },

  // Print-and-Cut
  { vendor: 'Brother', model: 'ScanNCut DX2200E', category: 'print-and-cut', version: '1.2.0', apiVersion: '2.0', certifiedAt: '2026-04-10', validUntil: '2027-04-10', certGrade: 'Titan-Device-Certified-PrintAndCut', downloadUrl: '', minSdkVersion: '2.0', capabilities: ['print', 'cut', 'scan'], supportedMedia: ['paper', 'vinyl', 'fabric'], maxSpeedMmPerSec: 300, maxWidthMm: 330, dpi: 1200, colorChannels: 4, status: 'active' },
];

function seedRegistry(): void {
  for (const driver of KNOWN_DRIVERS) {
    const id = `drv-${driver.vendor.toLowerCase()}-${driver.model.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    registry.set(id, {
      ...driver,
      driverId: id,
      certId: `cert-device-${generateId()}`,
      checksumSha256: `sha256:${generateId()}${generateId()}`,
    });
  }
  log.info('Driver registry seeded', { count: registry.size });
}

seedRegistry();

// â”€â”€ Registry API â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export function searchDrivers(query: {
  vendor?: string;
  category?: DeviceCategory;
  capability?: string;
  status?: string;
  page?: number;
  pageSize?: number;
}): DriverSearchResult {
  let results = Array.from(registry.values());

  if (query.vendor) {
    const v = query.vendor.toLowerCase();
    results = results.filter(d => d.vendor.toLowerCase().includes(v));
  }
  if (query.category) {
    results = results.filter(d => d.category === query.category);
  }
  if (query.capability) {
    results = results.filter(d => d.capabilities.includes(query.capability!));
  }
  if (query.status) {
    results = results.filter(d => d.status === query.status);
  }

  results.sort((a, b) => a.vendor.localeCompare(b.vendor) || a.model.localeCompare(b.model));

  const page = query.page ?? 1;
  const pageSize = query.pageSize ?? 20;
  const start = (page - 1) * pageSize;

  return {
    drivers: results.slice(start, start + pageSize),
    total: results.length,
    page,
    pageSize,
  };
}

export function getDriver(driverId: string): DriverEntry | null {
  return registry.get(driverId) ?? null;
}

export function getAllDrivers(): DriverEntry[] {
  return Array.from(registry.values());
}

export function getDriversByVendor(vendor: string): DriverEntry[] {
  return Array.from(registry.values()).filter(d => d.vendor.toLowerCase() === vendor.toLowerCase());
}

export function getDriversByCategory(category: DeviceCategory): DriverEntry[] {
  return Array.from(registry.values()).filter(d => d.category === category);
}

export function registerDriver(entry: Omit<DriverEntry, 'driverId' | 'certId' | 'checksumSha256'>): DriverEntry {
  const id = `drv-${entry.vendor.toLowerCase()}-${entry.model.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  const driver: DriverEntry = {
    ...entry,
    driverId: id,
    certId: `cert-device-${generateId()}`,
    checksumSha256: `sha256:${generateId()}${generateId()}`,
  };
  registry.set(id, driver);
  log.info('Driver registered', { driverId: id, vendor: entry.vendor, model: entry.model });
  return driver;
}

export function revokeDriver(driverId: string): boolean {
  const driver = registry.get(driverId);
  if (!driver) return false;
  driver.status = 'revoked';
  log.info('Driver revoked', { driverId });
  return true;
}

// â”€â”€ Tests â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

describe('DeviceSync Driver Registry', () => {
  it('seeds with known drivers', () => {
    const drivers = getAllDrivers();
    expect(drivers.length).toBeGreaterThanOrEqual(8);
  });

  it('searches by vendor', () => {
    const result = searchDrivers({ vendor: 'Roland' });
    expect(result.drivers.length).toBeGreaterThanOrEqual(2);
    expect(result.drivers.every(d => d.vendor === 'Roland')).toBe(true);
  });

  it('searches by category', () => {
    const result = searchDrivers({ category: 'cutter' });
    expect(result.drivers.length).toBeGreaterThanOrEqual(2);
    expect(result.drivers.every(d => d.category === 'cutter')).toBe(true);
  });

  it('registers new drivers', () => {
    const driver = registerDriver({
      vendor: 'TestVendor',
      model: 'TestModel',
      category: 'printer',
      version: '1.0.0',
      apiVersion: '2.0',
      certifiedAt: '2026-07-15',
      validUntil: '2027-07-15',
      certGrade: 'Titan-Device-Certified-Print',
      downloadUrl: '',
      minSdkVersion: '2.0',
      capabilities: ['print'],
      supportedMedia: ['paper'],
      maxSpeedMmPerSec: 100,
      maxWidthMm: 500,
      dpi: 600,
      colorChannels: 4,
      status: 'active',
    });
    expect(driver.driverId).toBeTruthy();
    expect(driver.certId).toBeTruthy();
  });

  it('revokes drivers', () => {
    const drivers = getAllDrivers();
    if (drivers.length > 0) {
      const first = drivers[0]!;
      const result = revokeDriver(first.driverId);
      expect(result).toBe(true);
      const updated = getDriver(first.driverId);
      expect(updated?.status).toBe('revoked');
    }
  });
});

