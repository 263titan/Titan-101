// ─────────────────────────────────────────────────────────────────────────────
// Track C Security Tests: cert-srv hardening
// Tests: JWT lifecycle, revocation, machine fingerprint enforcement,
//        floating seat limits, and tamper-evident audit ledger integrity.
// ─────────────────────────────────────────────────────────────────────────────
import os from 'os';
import path from 'path';
import fs from 'fs';
import Database from 'better-sqlite3';
import { CertAuthorityCrypto } from '../crypto/license-crypto';
import { AuditLedger } from '../security/audit-ledger';
import {
  generateMachineFingerprint,
  verifyMachineFingerprint,
} from '../security/machine-fingerprint';

// ── Test Utilities ───────────────────────────────────────────────────────────

function makeTempDir(): string {
  const dir = path.join(os.tmpdir(), `titan-cert-test-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function makeInMemoryDb(): Database.Database {
  const db = new Database(':memory:');
  db.pragma('journal_mode = WAL');
  return db;
}

// ── CertAuthorityCrypto Tests ────────────────────────────────────────────────

describe('CertAuthorityCrypto', () => {
  let crypto: CertAuthorityCrypto;
  let keyDir: string;

  beforeEach(async () => {
    keyDir = makeTempDir();
    crypto = new CertAuthorityCrypto(keyDir);
    await crypto.init();
  });

  it('should generate a new ECDSA P-256 key pair on first init', () => {
    expect(fs.existsSync(path.join(keyDir, 'private.jwk.json'))).toBe(true);
    expect(fs.existsSync(path.join(keyDir, 'public.jwk.json'))).toBe(true);
  });

  it('should reload the same key pair on subsequent inits', async () => {
    const jwk1 = await crypto.exportPublicJwk();

    const crypto2 = new CertAuthorityCrypto(keyDir);
    await crypto2.init();
    const jwk2 = await crypto2.exportPublicJwk();

    expect(JSON.stringify(jwk1)).toBe(JSON.stringify(jwk2));
  });

  it('should issue a verifiable JWT license token', async () => {
    const { token, licenseId } = await crypto.issueLicense({
      type: 'professional',
      seats: 5,
      features: ['plotvision', 'colorvision'],
    });

    expect(token).toBeTruthy();
    const verified = await crypto.verifyLicense(token);
    expect(verified.licenseId).toBe(licenseId);
    expect(verified.licenseType).toBe('professional');
    expect(verified.seats).toBe(5);
    expect(verified.features).toContain('plotvision');
  });

  it('should include enterprise features for enterprise tier', async () => {
    const { token } = await crypto.issueLicense({ type: 'enterprise', seats: 100 });
    const verified = await crypto.verifyLicense(token);
    expect(verified.features).toContain('mobile-sync');
    expect(verified.features).toContain('production-intel');
    expect(verified.features).toContain('cloud-sync');
  });

  it('should reject a tampered token signature', async () => {
    const { token } = await crypto.issueLicense({ type: 'trial', seats: 1 });
    // Corrupt the signature by flipping the last byte of the JWT
    const parts = token.split('.');
    const corrupt = parts[2]!.slice(0, -4) + 'XXXX';
    const tampered = `${parts[0]}.${parts[1]}.${corrupt}`;

    await expect(crypto.verifyLicense(tampered)).rejects.toThrow();
  });

  it('should detect revoked token via revokedIds set', async () => {
    const { token, licenseId } = await crypto.issueLicense({ type: 'standard', seats: 2 });
    const revoked = new Set([licenseId]);
    const isRevoked = await crypto.isTokenRevoked(token, revoked);
    expect(isRevoked).toBe(true);
  });

  it('should return false for isTokenRevoked on valid non-revoked token', async () => {
    const { token } = await crypto.issueLicense({ type: 'standard', seats: 2 });
    const isRevoked = await crypto.isTokenRevoked(token, new Set());
    expect(isRevoked).toBe(false);
  });

  it('should bind machine ID into the JWT claims', async () => {
    const machineId = 'deadbeef-machine-01';
    const { token } = await crypto.issueLicense({ type: 'professional', seats: 1, machineId });
    const verified = await crypto.verifyLicense(token);
    expect(verified.machineId).toBe(machineId);
  });

  it('should export a valid JWK public key', async () => {
    const jwk = await crypto.exportPublicJwk() as Record<string, unknown>;
    expect(jwk['kty']).toBe('EC');
    expect(jwk['crv']).toBe('P-256');
    expect(jwk['x']).toBeTruthy();
    expect(jwk['y']).toBeTruthy();
    // Private key component must NOT be exported
    expect(jwk['d']).toBeUndefined();
  });
});

// ── AuditLedger Tests ────────────────────────────────────────────────────────

describe('AuditLedger', () => {
  let db: Database.Database;
  let ledger: AuditLedger;

  beforeEach(() => {
    db = makeInMemoryDb();
    ledger = new AuditLedger(db);
  });

  afterEach(() => db.close());

  it('should append entries and produce a valid chain', () => {
    ledger.append('license_issued',    { licenseId: 'lic-1', machineId: 'machine-A' });
    ledger.append('license_validated', { licenseId: 'lic-1', machineId: 'machine-A' });
    ledger.append('seat_acquired',     { licenseId: 'lic-1', machineId: 'machine-B' });

    const result = ledger.verify();
    expect(result.valid).toBe(true);
    expect(result.checkedCount).toBe(3);
  });

  it('should detect tampered entry payload', () => {
    ledger.append('license_issued',    { licenseId: 'lic-tamper', detail: 'original' });
    ledger.append('license_validated', { licenseId: 'lic-tamper' });

    // Directly mutate the stored detail in the DB to simulate tampering
    db.prepare(`UPDATE audit_ledger SET detail = 'TAMPERED' WHERE event_type = 'license_issued'`).run();

    const result = ledger.verify();
    expect(result.valid).toBe(false);
    expect(result.brokenAt).toBeTruthy();
  });

  it('should detect broken hash chain if prev_hash is tampered', () => {
    ledger.append('license_issued',    { licenseId: 'lic-chain' });
    ledger.append('license_validated', { licenseId: 'lic-chain' });

    // Tamper the prev_hash of the second entry
    db.prepare(`UPDATE audit_ledger SET prev_hash = '${'x'.repeat(64)}' WHERE event_type = 'license_validated'`).run();

    const result = ledger.verify();
    expect(result.valid).toBe(false);
  });

  it('should query events by license ID', () => {
    ledger.append('license_issued', { licenseId: 'lic-query' });
    ledger.append('seat_acquired',  { licenseId: 'lic-query', machineId: 'machine-X' });
    ledger.append('license_issued', { licenseId: 'lic-other' });

    const entries = ledger.queryByLicense('lic-query');
    expect(entries.length).toBe(2);
    expect(entries.every(e => e.licenseId === 'lic-query')).toBe(true);
  });

  it('should maintain an unbroken genesis-rooted chain across many entries', () => {
    for (let i = 0; i < 50; i++) {
      ledger.append('license_validated', { licenseId: `lic-${i}`, machineId: `machine-${i % 5}` });
    }
    const result = ledger.verify();
    expect(result.valid).toBe(true);
    expect(result.checkedCount).toBe(50);
  });
});

// ── Machine Fingerprint Tests ────────────────────────────────────────────────

describe('Machine Fingerprint', () => {
  let keyDir: string;

  beforeEach(() => {
    keyDir = makeTempDir();
  });

  it('should generate a deterministic fingerprint for the same keyDir', () => {
    const fp1 = generateMachineFingerprint(keyDir);
    const fp2 = generateMachineFingerprint(keyDir);
    expect(fp1).toBe(fp2);
    expect(fp1.length).toBe(64); // SHA-256 hex
  });

  it('should produce different fingerprints for different installations (different keyDirs)', () => {
    const keyDir2 = makeTempDir();
    const fp1 = generateMachineFingerprint(keyDir);
    const fp2 = generateMachineFingerprint(keyDir2);
    // Different salt → different fingerprint even on same machine
    expect(fp1).not.toBe(fp2);
  });

  it('should verify the correct fingerprint', () => {
    const fp = generateMachineFingerprint(keyDir);
    expect(verifyMachineFingerprint(fp, keyDir)).toBe(true);
  });

  it('should reject an incorrect fingerprint', () => {
    generateMachineFingerprint(keyDir); // generate salt
    const wrong = 'a'.repeat(64);
    expect(verifyMachineFingerprint(wrong, keyDir)).toBe(false);
  });

  it('should persist the salt file with restricted permissions', () => {
    generateMachineFingerprint(keyDir);
    const saltFile = path.join(keyDir, 'machine-salt.hex');
    expect(fs.existsSync(saltFile)).toBe(true);
    const stat = fs.statSync(saltFile);
    // On Unix, mode & 0o777 should be 0o600 (owner-read-only)
    if (process.platform !== 'win32') {
      expect(stat.mode & 0o777).toBe(0o600);
    }
  });
});
