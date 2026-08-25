// ─────────────────────────────────────────────────────────────────────────────
// Titan Cert Authority — Tamper-Evident Audit Ledger
//
// A SHA-256 hash-chained append-only log of all security-relevant events in
// the cert-authority. Each entry's hash is computed over its own payload plus
// the previous entry's hash (blockchain-style chaining). Any post-hoc
// modification of a historical entry invalidates all subsequent hashes,
// making tampering immediately detectable.
//
// Backed by the existing SQLite database for durability.
// ─────────────────────────────────────────────────────────────────────────────
import crypto from 'crypto';
import Database from 'better-sqlite3';
import { generateId, now } from '@titan/common';

export type AuditEventType =
  | 'license_issued'
  | 'license_validated'
  | 'license_revoked'
  | 'license_expired'
  | 'seat_acquired'
  | 'seat_released'
  | 'fingerprint_mismatch'
  | 'signature_invalid'
  | 'key_generated'
  | 'key_loaded';

export interface AuditEntry {
  id: string;
  eventType: AuditEventType;
  licenseId?: string;
  machineId?: string;
  actorIp?: string;
  detail?: string;
  timestamp: string;
  prevHash: string;
  entryHash: string;
}

const GENESIS_HASH = '0'.repeat(64); // Sentinel for the first entry

export class AuditLedger {
  private readonly db: Database.Database;
  private lastHash: string = GENESIS_HASH;

  constructor(db: Database.Database) {
    this.db = db;
    this._applySchema();
    this._loadLastHash();
  }

  private _applySchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS audit_ledger (
        id          TEXT PRIMARY KEY,
        event_type  TEXT NOT NULL,
        license_id  TEXT,
        machine_id  TEXT,
        actor_ip    TEXT,
        detail      TEXT,
        timestamp   TEXT NOT NULL,
        prev_hash   TEXT NOT NULL,
        entry_hash  TEXT NOT NULL UNIQUE
      );
      CREATE INDEX IF NOT EXISTS idx_ledger_license ON audit_ledger(license_id, timestamp);
      CREATE INDEX IF NOT EXISTS idx_ledger_event   ON audit_ledger(event_type, timestamp);
    `);
  }

  private _loadLastHash(): void {
    const row = this.db
      .prepare<[], { entry_hash: string }>(
        `SELECT entry_hash FROM audit_ledger ORDER BY rowid DESC LIMIT 1`,
      )
      .get();
    this.lastHash = row?.entry_hash ?? GENESIS_HASH;
  }

  private _computeHash(payload: Omit<AuditEntry, 'entryHash'>): string {
    const canonical = JSON.stringify({
      id:        payload.id,
      eventType: payload.eventType,
      licenseId: payload.licenseId ?? null,
      machineId: payload.machineId ?? null,
      actorIp:   payload.actorIp   ?? null,
      detail:    payload.detail    ?? null,
      timestamp: payload.timestamp,
      prevHash:  payload.prevHash,
    });
    return crypto.createHash('sha256').update(canonical).digest('hex');
  }

  /**
   * Append a new tamper-evident entry to the ledger.
   */
  append(
    eventType: AuditEventType,
    opts: {
      licenseId?: string;
      machineId?: string;
      actorIp?: string;
      detail?: string;
    } = {},
  ): AuditEntry {
    const id        = generateId();
    const timestamp = now();
    const prevHash  = this.lastHash;

    const partial: Omit<AuditEntry, 'entryHash'> = {
      id, eventType, timestamp, prevHash,
      licenseId: opts.licenseId,
      machineId: opts.machineId,
      actorIp:   opts.actorIp,
      detail:    opts.detail,
    };

    const entryHash = this._computeHash(partial);
    const entry: AuditEntry = { ...partial, entryHash };

    this.db.prepare(`
      INSERT INTO audit_ledger
        (id, event_type, license_id, machine_id, actor_ip, detail, timestamp, prev_hash, entry_hash)
      VALUES
        (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      entry.id,
      entry.eventType,
      entry.licenseId ?? null,
      entry.machineId ?? null,
      entry.actorIp   ?? null,
      entry.detail    ?? null,
      entry.timestamp,
      entry.prevHash,
      entry.entryHash,
    );

    this.lastHash = entryHash;
    return entry;
  }

  /**
   * Verifies the integrity of the entire ledger chain.
   * Returns { valid: true } if no tampering is detected, or { valid: false, brokenAt: id }.
   */
  verify(): { valid: boolean; brokenAt?: string; checkedCount: number } {
    const rows = this.db
      .prepare<[], {
        id: string; event_type: string; license_id: string | null;
        machine_id: string | null; actor_ip: string | null; detail: string | null;
        timestamp: string; prev_hash: string; entry_hash: string;
      }>(`SELECT * FROM audit_ledger ORDER BY rowid ASC`)
      .all();

    let prevHash = GENESIS_HASH;
    for (const row of rows) {
      const partial: Omit<AuditEntry, 'entryHash'> = {
        id:        row.id,
        eventType: row.event_type as AuditEventType,
        licenseId: row.license_id ?? undefined,
        machineId: row.machine_id ?? undefined,
        actorIp:   row.actor_ip   ?? undefined,
        detail:    row.detail     ?? undefined,
        timestamp: row.timestamp,
        prevHash:  row.prev_hash,
      };

      // Verify chain linkage
      if (row.prev_hash !== prevHash) {
        return { valid: false, brokenAt: row.id, checkedCount: rows.indexOf(row) };
      }

      // Verify entry hash
      const expected = this._computeHash(partial);
      if (expected !== row.entry_hash) {
        return { valid: false, brokenAt: row.id, checkedCount: rows.indexOf(row) };
      }

      prevHash = row.entry_hash;
    }

    return { valid: true, checkedCount: rows.length };
  }

  /**
   * Query ledger entries for a specific license.
   */
  queryByLicense(licenseId: string): AuditEntry[] {
    return this.db
      .prepare<[string], {
        id: string; event_type: string; license_id: string | null;
        machine_id: string | null; actor_ip: string | null; detail: string | null;
        timestamp: string; prev_hash: string; entry_hash: string;
      }>(`SELECT * FROM audit_ledger WHERE license_id = ? ORDER BY rowid ASC`)
      .all(licenseId)
      .map(row => ({
        id:        row.id,
        eventType: row.event_type as AuditEventType,
        licenseId: row.license_id ?? undefined,
        machineId: row.machine_id ?? undefined,
        actorIp:   row.actor_ip   ?? undefined,
        detail:    row.detail     ?? undefined,
        timestamp: row.timestamp,
        prevHash:  row.prev_hash,
        entryHash: row.entry_hash,
      }));
  }
}
