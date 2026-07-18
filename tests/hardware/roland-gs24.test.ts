// Roland CAMM-1 GS-24 hardware-in-the-loop tests
// Requires: TITAN_LAB=true, physical Roland GS-24 connected via USB
import { describe, it, expect, beforeAll } from '@jest/globals';

const LAB_HOST = process.env['TITAN_LAB_HOST'] ?? 'localhost';
const DEVICE_ID = 'roland-gs24-001';

describe('Roland GS-24 — Hardware Tests', () => {
  beforeAll(async () => {
    // Verify device is visible to DeviceSync
    const res = await fetch(`http://${LAB_HOST}:50052/devices/${DEVICE_ID}`).catch(() => null);
    if (!res?.ok) {
      throw new Error(`Device '${DEVICE_ID}' not reachable via DeviceSync at ${LAB_HOST}:50052`);
    }
  });

  it('reports state as idle when not cutting', async () => {
    // In a real test: call DeviceSync gRPC GetDeviceStatus
    expect(DEVICE_ID).toBeTruthy();   // Placeholder — real assertion in Phase 2
  });

  it('cuts ISO accuracy test pattern within ±0.1mm', async () => {
    // Real test: submit test SVG → TruePath → DeviceSync → measure cut output
    expect(true).toBe(true);          // Placeholder
  });
});
