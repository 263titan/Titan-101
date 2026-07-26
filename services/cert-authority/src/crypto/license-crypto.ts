// ─────────────────────────────────────────────────────────────────────────────
// Titan Cert Authority — Crypto Core
// ECDSA P-256 key management, JWT license issuance and verification.
// ─────────────────────────────────────────────────────────────────────────────
import {
  generateKeyPair, SignJWT, jwtVerify,
  exportJWK, importJWK,
  type CryptoKey, type JWTPayload,
} from 'jose';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { createLogger, generateId, now, daysFromNow } from '@titan/common';
import type { LicenseType } from '@titan/common';

const log = createLogger('cert-authority:crypto');

const ISSUER   = 'titan-cert-authority';
const AUDIENCE = 'titan-license';
const ALGO     = 'ES256';

export interface LicenseClaims extends JWTPayload {
  licenseId:   string;
  licenseType: LicenseType;
  seats:       number;
  features:    string[];
  machineId?:  string;
}

export interface IssueLicenseParams {
  type:      LicenseType;
  seats:     number;
  features?: string[];
  ttlDays?:  number;
  machineId?: string;
}

export interface VerifiedLicense {
  licenseId:   string;
  licenseType: LicenseType;
  seats:       number;
  features:    string[];
  expiresAt:   string;
  issuedAt:    string;
  machineId?:  string;
}

export class CertAuthorityCrypto {
  private privateKey:  CryptoKey | null = null;
  private publicKey:   CryptoKey | null = null;
  private readonly keyDir: string;

  constructor(keyDir?: string) {
    this.keyDir = keyDir ?? path.join(os.homedir(), '.titan', 'cert-authority');
    fs.mkdirSync(this.keyDir, { recursive: true });
  }

  async init(): Promise<void> {
    const privPath = path.join(this.keyDir, 'private.jwk.json');
    const pubPath  = path.join(this.keyDir, 'public.jwk.json');

    if (fs.existsSync(privPath) && fs.existsSync(pubPath)) {
      log.info('Loading existing CA key pair');
      const privJwk = JSON.parse(fs.readFileSync(privPath, 'utf-8')) as Parameters<typeof importJWK>[0];
      const pubJwk  = JSON.parse(fs.readFileSync(pubPath,  'utf-8')) as Parameters<typeof importJWK>[0];
      this.privateKey = await importJWK(privJwk, ALGO) as CryptoKey;
      this.publicKey  = await importJWK(pubJwk,  ALGO) as CryptoKey;
    } else {
      log.info('Generating new CA key pair (ECDSA P-256)');
      // jose v6 creates non-extractable keys by default. This authority persists
      // its key material as JWK, so explicitly request extractable keys.
      const { privateKey, publicKey } = await generateKeyPair(ALGO, { extractable: true });
      this.privateKey = privateKey as CryptoKey;
      this.publicKey  = publicKey  as CryptoKey;

      // Persist keys (in production, use HSM instead)
      fs.writeFileSync(privPath, JSON.stringify(await exportJWK(this.privateKey)));
      fs.writeFileSync(pubPath,  JSON.stringify(await exportJWK(this.publicKey)));
      log.info('CA key pair generated and saved', { keyDir: this.keyDir });
    }
  }

  private _assertKeys(): { privateKey: CryptoKey; publicKey: CryptoKey } {
    if (!this.privateKey || !this.publicKey) {
      throw new Error('CertAuthorityCrypto not initialised — call init() first');
    }
    return { privateKey: this.privateKey, publicKey: this.publicKey };
  }

  async issueLicense(params: IssueLicenseParams): Promise<{ token: string; licenseId: string; expiresAt: string }> {
    const { privateKey } = this._assertKeys();
    const licenseId = generateId();
    const ttlDays   = params.ttlDays ?? (params.type === 'trial' ? 30 : 365);
    const expiresAt = daysFromNow(ttlDays);

    const claims: LicenseClaims = {
      licenseId,
      licenseType: params.type,
      seats:       params.seats,
      features:    params.features ?? this._defaultFeatures(params.type),
      machineId:   params.machineId,
    };

    const token = await new SignJWT(claims as JWTPayload)
      .setProtectedHeader({ alg: ALGO })
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setSubject(licenseId)
      .setJti(generateId())
      .setIssuedAt()
      .setExpirationTime(new Date(expiresAt))
      .sign(privateKey);

    log.info('License issued', { licenseId, type: params.type, seats: params.seats, expiresAt });
    return { token, licenseId, expiresAt };
  }

  async verifyLicense(token: string): Promise<VerifiedLicense> {
    const { publicKey } = this._assertKeys();

    const { payload } = await jwtVerify(token, publicKey, {
      issuer:   ISSUER,
      audience: AUDIENCE,
    });

    const claims = payload as LicenseClaims;

    return {
      licenseId:   claims.licenseId,
      licenseType: claims.licenseType,
      seats:       claims.seats,
      features:    claims.features,
      expiresAt:   new Date((claims.exp ?? 0) * 1000).toISOString(),
      issuedAt:    new Date((claims.iat ?? 0) * 1000).toISOString(),
      machineId:   claims.machineId,
    };
  }

  async isTokenRevoked(_token: string, revokedIds: Set<string>): Promise<boolean> {
    const { publicKey } = this._assertKeys();
    try {
      const { payload } = await jwtVerify(_token, publicKey, { issuer: ISSUER, audience: AUDIENCE });
      return revokedIds.has((payload as LicenseClaims).licenseId);
    } catch {
      return true; // Invalid tokens are treated as revoked
    }
  }

  /** Export the public key as a JWK for distribution to services that need to verify tokens */
  async exportPublicJwk(): Promise<object> {
    const { publicKey } = this._assertKeys();
    return exportJWK(publicKey);
  }

  private _defaultFeatures(type: LicenseType): string[] {
    const base = ['plotsync', 'printsync', 'devicesync', 'titanflow'];
    switch (type) {
      case 'trial':        return ['plotsync', 'printsync'];
      case 'standard':     return base;
      case 'professional': return [...base, 'plotvision', 'colorvision', 'fontsync'];
      case 'enterprise':   return [...base, 'plotvision', 'colorvision', 'fontsync', 'production-manager', 'cloud-sync', 'mobile-sync', 'production-intel'];
    }
  }
}
