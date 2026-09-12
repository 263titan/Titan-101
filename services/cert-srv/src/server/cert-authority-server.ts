// ─────────────────────────────────────────────────────────────────────────────
// Cert Authority — gRPC Server
// Handles license issuance, validation, floating seat management, and revocation.
// ─────────────────────────────────────────────────────────────────────────────
import * as grpc from '@grpc/grpc-js';
import http from 'http';
import Database from 'better-sqlite3';
import path from 'path';
import os from 'os';
import fs from 'fs';
import { createLogger, generateId, now, SERVICE_PORTS, getHealthCheckPort } from '@titan/common';
import { certSrv } from '@titan/networking';
import { CertAuthorityCrypto } from '../crypto/license-crypto.js';
import type { IssueLicenseParams, VerifiedLicense } from '../crypto/license-crypto.js';
import type { LicenseType } from '@titan/common';
import { AuditLedger } from '../security/audit-ledger.js';


const log  = createLogger('cert-authority:server');
const PORT = SERVICE_PORTS.CERT_SRV;

interface ActiveSession { machineId: string; activatedAt: string; licenseId: string; }

function protoLicenseTypeToCommon(type: certSrv.LicenseType): LicenseType {
  switch (type) {
    case certSrv.LicenseType.LICENSE_TYPE_TRIAL: return 'trial';
    case certSrv.LicenseType.LICENSE_TYPE_STANDARD: return 'standard';
    case certSrv.LicenseType.LICENSE_TYPE_PROFESSIONAL: return 'professional';
    case certSrv.LicenseType.LICENSE_TYPE_ENTERPRISE: return 'enterprise';
    default: return 'trial';
  }
}

function commonLicenseTypeToProto(type: LicenseType): certSrv.LicenseType {
  switch (type) {
    case 'trial': return certSrv.LicenseType.LICENSE_TYPE_TRIAL;
    case 'standard': return certSrv.LicenseType.LICENSE_TYPE_STANDARD;
    case 'professional': return certSrv.LicenseType.LICENSE_TYPE_PROFESSIONAL;
    case 'enterprise': return certSrv.LicenseType.LICENSE_TYPE_ENTERPRISE;
    default: return certSrv.LicenseType.LICENSE_TYPE_STANDARD;
  }
}

export class CertAuthorityServer {
  private readonly crypto:      CertAuthorityCrypto;
  private readonly db:          Database.Database;
  private readonly revokedIds:  Set<string> = new Set();
  private grpcServer: grpc.Server | null = null;
  readonly ledger:    AuditLedger;
  private readonly keyDir:      string;

  // In-memory floating seat tracker: licenseId → active sessions
  private readonly floatingSeats = new Map<string, ActiveSession[]>();

  constructor(dataDir?: string) {
    const dir = dataDir ?? path.join(os.homedir(), '.titan', 'cert-authority');
    fs.mkdirSync(dir, { recursive: true });
    this.keyDir = path.join(dir, 'keys');
    this.crypto = new CertAuthorityCrypto(this.keyDir);
    this.db = new Database(path.join(dir, 'licenses.db'));
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
    this._applySchema();
    this._loadRevocationList();
    this.ledger = new AuditLedger(this.db);
  }

  private _applySchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS licenses (
        id          TEXT PRIMARY KEY,
        type        TEXT NOT NULL,
        seats       INTEGER NOT NULL DEFAULT 1,
        features    TEXT NOT NULL DEFAULT '[]',
        token       TEXT NOT NULL UNIQUE,
        issued_at   TEXT NOT NULL,
        expires_at  TEXT NOT NULL,
        revoked_at  TEXT
      );
      CREATE TABLE IF NOT EXISTS license_events (
        id         TEXT PRIMARY KEY,
        license_id TEXT NOT NULL,
        event      TEXT NOT NULL,
        machine_id TEXT,
        timestamp  TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_events_license ON license_events(license_id, timestamp);
    `);
  }

  private _loadRevocationList(): void {
    const revoked = this.db.prepare(`SELECT id FROM licenses WHERE revoked_at IS NOT NULL`).all() as { id: string }[];
    for (const r of revoked) this.revokedIds.add(r.id);
    log.info('Revocation list loaded', { count: this.revokedIds.size });
  }

  async init(): Promise<void> {
    await this.crypto.init();
  }

  async start(): Promise<void> {
    await this.init();

    this.grpcServer = new grpc.Server();
    this.grpcServer.addService(certSrv.CertAuthorityService, this._serviceImpl() as unknown as grpc.UntypedServiceImplementation);

    await new Promise<void>((resolve, reject) => {
      this.grpcServer!.bindAsync(
        `0.0.0.0:${PORT}`,
        grpc.ServerCredentials.createInsecure(),
        (err, port) => {
          if (err) { reject(err); return; }
          log.info('CertAuthority gRPC listening', { port });
          resolve();
        },
      );
    });

    const healthPort = getHealthCheckPort(PORT);
    const healthServer = http.createServer((_req, res) => {
      if (_req.method === 'GET' && _req.url === '/health') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'ok', service: 'cert-authority', timestamp: new Date().toISOString() }));
      } else {
        res.writeHead(404);
        res.end();
      }
    });
    healthServer.listen(healthPort, '0.0.0.0', () => {
      log.info('Health check endpoint listening', { port: healthPort });
    });
  }

  private _serviceImpl(): certSrv.CertAuthorityServer {
    return {
      issueLicense: async (
        call: grpc.ServerUnaryCall<certSrv.IssueLicenseRequest, certSrv.IssueLicenseResponse>,
        cb: grpc.sendUnaryData<certSrv.IssueLicenseResponse>,
      ) => {
        try {
          const params: IssueLicenseParams = {
            type:      call.request.type === certSrv.LicenseType.LICENSE_TYPE_UNSPECIFIED
              ? 'trial'
              : protoLicenseTypeToCommon(call.request.type),
            seats:     call.request.seats || 1,
            features:  call.request.features.length > 0 ? call.request.features : undefined,
            ttlDays:   call.request.ttlDays,
            machineId: call.request.machineId,
          };
          const { token, licenseId, expiresAt } = await this.crypto.issueLicense(params);

          // Persist to DB
          this.db.prepare(`
            INSERT INTO licenses (id, type, seats, features, token, issued_at, expires_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
          `).run(
            licenseId, params.type, params.seats,
            JSON.stringify(params.features ?? []),
            token, now(), expiresAt,
          );

          this._recordEvent(licenseId, 'issued', params.machineId);
          this.ledger.append('license_issued', { licenseId, machineId: params.machineId });
          cb(null, { token, licenseId, expiresAt });
        } catch (e) {
          log.error('IssueLicense failed', e instanceof Error ? e : new Error(String(e)));
          cb({ code: grpc.status.INTERNAL, message: String(e) });
        }
      },

      validateLicense: async (
        call: grpc.ServerUnaryCall<certSrv.ValidateLicenseRequest, certSrv.ValidateLicenseResponse>,
        cb: grpc.sendUnaryData<certSrv.ValidateLicenseResponse>,
      ) => {
        try {
          const { token, machineId } = call.request;

          // Check signature + expiry
          let verified: VerifiedLicense;
          try {
            verified = await this.crypto.verifyLicense(token);
          } catch (e) {
            cb(null, { valid: false, reason: `Invalid signature: ${String(e)}`, license: undefined });
            return;
          }

          // Check revocation
          if (this.revokedIds.has(verified.licenseId)) {
            this.ledger.append('license_revoked', { licenseId: verified.licenseId, machineId, detail: 'blocked: revoked token presented' });
            cb(null, { valid: false, reason: 'License has been revoked', license: undefined });
            return;
          }

          // Machine fingerprint enforcement (if license is machine-locked)
          if (verified.machineId && machineId) {
            if (verified.machineId !== machineId) {
              this.ledger.append('fingerprint_mismatch', {
                licenseId: verified.licenseId,
                machineId,
                detail: `expected=${verified.machineId}, got=${machineId}`,
              });
              cb(null, { valid: false, reason: 'Machine fingerprint mismatch — license is locked to a different machine', license: undefined });
              return;
            }
          }

          // Floating seat check
          if (machineId) {
            const seatOk = this._checkFloatingSeat(verified.licenseId, verified.seats, machineId);
            if (!seatOk) {
              this.ledger.append('seat_acquired', { licenseId: verified.licenseId, machineId, detail: 'blocked: all seats in use' });
              cb(null, { valid: false, reason: `All ${verified.seats} seat(s) are in use`, license: undefined });
              return;
            }
            this.ledger.append('seat_acquired', { licenseId: verified.licenseId, machineId });
          }

          this._recordEvent(verified.licenseId, 'validated', machineId);
          this.ledger.append('license_validated', { licenseId: verified.licenseId, machineId });
          cb(null, {
            valid: true,
            reason: '',
            license: {
              licenseId: verified.licenseId,
              licenseType: commonLicenseTypeToProto(verified.licenseType),
              seats: verified.seats,
              features: verified.features,
              expiresAt: verified.expiresAt,
              issuedAt: verified.issuedAt,
              machineId: verified.machineId,
            },
          });
        } catch (e) {
          log.error('ValidateLicense failed', e instanceof Error ? e : new Error(String(e)));
          cb({ code: grpc.status.INTERNAL, message: String(e) });
        }
      },

      revokeLicense: (
        call: grpc.ServerUnaryCall<certSrv.RevokeLicenseRequest, certSrv.RevokeLicenseResponse>,
        cb: grpc.sendUnaryData<certSrv.RevokeLicenseResponse>,
      ) => {
        const { licenseId } = call.request;
        this.db.prepare(`UPDATE licenses SET revoked_at = ? WHERE id = ?`).run(now(), licenseId);
        this.revokedIds.add(licenseId);
        this.floatingSeats.delete(licenseId);
        this._recordEvent(licenseId, 'revoked');
        this.ledger.append('license_revoked', { licenseId, detail: call.request.reason ?? 'administrative revocation' });
        log.info('License revoked', { licenseId });
        cb(null, { success: true });
      },

      releaseSeat: (
        call: grpc.ServerUnaryCall<certSrv.ReleaseSeatRequest, certSrv.ReleaseSeatResponse>,
        cb: grpc.sendUnaryData<certSrv.ReleaseSeatResponse>,
      ) => {
        const { licenseId, machineId } = call.request;
        const sessions = this.floatingSeats.get(licenseId) ?? [];
        const updated  = sessions.filter(s => s.machineId !== machineId);
        this.floatingSeats.set(licenseId, updated);
        this._recordEvent(licenseId, 'seat-released', machineId);
        this.ledger.append('seat_released', { licenseId, machineId });
        cb(null, { success: true });
      },

      getPublicKey: async (
        _call: grpc.ServerUnaryCall<certSrv.GetPublicKeyRequest, certSrv.GetPublicKeyResponse>,
        cb: grpc.sendUnaryData<certSrv.GetPublicKeyResponse>,
      ) => {
        const jwk = await this.crypto.exportPublicJwk();
        cb(null, { publicKey: JSON.stringify(jwk) });
      },
    };
  }

  private _checkFloatingSeat(licenseId: string, maxSeats: number, machineId: string): boolean {
    const sessions = this.floatingSeats.get(licenseId) ?? [];
    // Machine already has a seat
    if (sessions.some(s => s.machineId === machineId)) return true;
    // Seat available
    if (sessions.length < maxSeats) {
      sessions.push({ machineId, activatedAt: now(), licenseId });
      this.floatingSeats.set(licenseId, sessions);
      return true;
    }
    return false;
  }

  private _recordEvent(licenseId: string, event: string, machineId?: string): void {
    this.db.prepare(`
      INSERT INTO license_events (id, license_id, event, machine_id, timestamp)
      VALUES (?, ?, ?, ?, ?)
    `).run(generateId(), licenseId, event, machineId ?? null, now());
  }

  async stop(): Promise<void> {
    await new Promise<void>((resolve) => this.grpcServer?.tryShutdown(() => resolve()));
    this.db.close();
    log.info('CertAuthority stopped');
  }
}
