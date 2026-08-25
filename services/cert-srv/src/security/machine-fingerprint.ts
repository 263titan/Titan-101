// ─────────────────────────────────────────────────────────────────────────────
// Titan Cert Authority — Machine Fingerprint Engine
//
// Generates a deterministic, tamper-resistant machine ID from stable hardware
// attributes. The fingerprint is embedded into license tokens at issuance time
// and re-verified on every validation call.
//
// Strategy: Composite HMAC-SHA256 over (hostname + network MACs + CPU count)
// salted with a per-installation secret stored in the keyDir.
// ─────────────────────────────────────────────────────────────────────────────
import crypto from 'crypto';
import os from 'os';
import fs from 'fs';
import path from 'path';

const FINGERPRINT_SALT_FILE = 'machine-salt.hex';
const HMAC_ALGO = 'sha256';

export interface FingerprintComponents {
  hostname: string;
  cpuCount: number;
  primaryMac: string;
  allMacs: string[];
}

function collectHardwareComponents(): FingerprintComponents {
  const hostname = os.hostname();
  const cpuCount = os.cpus().length;

  const ifaces = os.networkInterfaces();
  const macs: string[] = [];

  for (const iface of Object.values(ifaces)) {
    if (!iface) continue;
    for (const addr of iface) {
      const mac = addr.mac;
      // Filter loopback and zero macs
      if (mac && mac !== '00:00:00:00:00:00') {
        macs.push(mac.toLowerCase());
      }
    }
  }

  // Sort for determinism across interface enumeration order changes
  macs.sort();

  return {
    hostname,
    cpuCount,
    primaryMac: macs[0] ?? 'unknown',
    allMacs: macs,
  };
}

function getOrCreateSalt(keyDir: string): string {
  const saltPath = path.join(keyDir, FINGERPRINT_SALT_FILE);
  if (fs.existsSync(saltPath)) {
    return fs.readFileSync(saltPath, 'utf-8').trim();
  }
  const salt = crypto.randomBytes(32).toString('hex');
  fs.mkdirSync(keyDir, { recursive: true });
  fs.writeFileSync(saltPath, salt, { mode: 0o600 }); // owner-read-only
  return salt;
}

/**
 * Produces a stable, hardware-bound fingerprint for the current machine.
 * The fingerprint is an HMAC-SHA256 hex string. It is stable across reboots
 * but unique per Titan installation (salt) and machine (hardware attributes).
 */
export function generateMachineFingerprint(keyDir: string): string {
  const salt = getOrCreateSalt(keyDir);
  const components = collectHardwareComponents();

  // Canonical payload: sort-stable, delimiter-separated
  const payload = [
    components.hostname,
    String(components.cpuCount),
    ...components.allMacs,
  ].join('|');

  return crypto
    .createHmac(HMAC_ALGO, salt)
    .update(payload)
    .digest('hex');
}

/**
 * Verifies that the provided machineId matches the fingerprint of the current
 * machine. Returns true if they match, false otherwise.
 */
export function verifyMachineFingerprint(machineId: string, keyDir: string): boolean {
  const expected = generateMachineFingerprint(keyDir);
  // Constant-time comparison to prevent timing attacks
  if (expected.length !== machineId.length) return false;
  return crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(machineId, 'hex'));
}

export { collectHardwareComponents };
