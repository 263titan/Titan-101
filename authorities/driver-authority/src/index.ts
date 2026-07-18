import crypto from 'crypto';
import * as fs from 'fs/promises';
import * as path from 'path';
import { createLogger, generateId, now, sha256 } from '@titan/common';

const log = createLogger('driver-authority');

const TRUSTED_VENDORS = new Set([
  'Roland',
  'Mimaki',
  'HP',
  'Epson',
  'Canon',
  'Brother',
  'OKI',
  'Mutoh',
  'Durst',
  'swissQprint',
]);

const SEMVER_REGEX = /^\d+\.\d+\.\d+(-[a-zA-Z0-9.]+)?$/;

export interface DriverManifest {
  driverId: string;
  vendor: string;
  model: string;
  version: string;
  minTitanVersion: string;
  supportedPlatforms: string[];
  files: Array<{ path: string; sha256: string; size: number }>;
  entryPoint: string;
  dependencies: string[];
  capabilities: string[];
}

export interface DriverSignature {
  signatureId: string;
  driverId: string;
  signedAt: string;
  signedBy: string;
  algorithm: string;
  publicKeyFingerprint: string;
  manifestHash: string;
  signature: string;
}

export interface DriverValidationResult {
  validationId: string;
  driverId: string;
  valid: boolean;
  manifestValid: boolean;
  signatureValid: boolean;
  fileIntegrityValid: boolean;
  trustedVendor: boolean;
  warnings: string[];
  errors: string[];
}

export class DriverAuthority {
  async signDriver(
    manifest: DriverManifest,
    privateKeyPem: string,
  ): Promise<DriverSignature> {
    const signatureId = generateId();
    const signedAt = now();

    log.info('Signing driver manifest', {
      signatureId,
      driverId: manifest.driverId,
      vendor: manifest.vendor,
    });

    const manifestHash = this.computeManifestHash(manifest);

    const sign = crypto.createSign('RSA-SHA256');
    sign.update(manifestHash);
    sign.end();
    const signature = sign.sign(privateKeyPem, 'hex');

    const publicKey = crypto.createPublicKey(privateKeyPem);
    const publicKeyDer = publicKey.export({ type: 'spki', format: 'der' });
    const publicKeyFingerprint = sha256(publicKeyDer);

    log.info('Driver signed successfully', {
      signatureId,
      driverId: manifest.driverId,
      publicKeyFingerprint,
    });

    return {
      signatureId,
      driverId: manifest.driverId,
      signedAt,
      signedBy: publicKeyFingerprint,
      algorithm: 'RSA-SHA256',
      publicKeyFingerprint,
      manifestHash,
      signature,
    };
  }

  async validateDriver(
    driverDir: string,
    expectedSignature?: DriverSignature,
  ): Promise<DriverValidationResult> {
    const validationId = generateId();
    const warnings: string[] = [];
    const errors: string[] = [];
    let manifestValid = false;
    let signatureValid = false;
    let fileIntegrityValid = false;
    let trustedVendor = false;
    let driverId = '';

    log.info('Starting driver validation', { validationId, driverDir });

    let manifest: DriverManifest;
    try {
      const manifestPath = path.join(driverDir, 'manifest.json');
      const manifestRaw = await fs.readFile(manifestPath, 'utf-8');
      manifest = JSON.parse(manifestRaw) as DriverManifest;
      driverId = manifest.driverId;
      manifestValid = true;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      log.error('Failed to read or parse manifest.json', new Error(msg), { driverDir });
      errors.push(`Manifest read error: ${msg}`);
      return this.buildResult(validationId, driverId, false, false, false, false, false, warnings, errors);
    }

    if (!manifest.driverId) {
      errors.push('Manifest missing driverId');
      manifestValid = false;
    }
    if (!manifest.vendor) {
      errors.push('Manifest missing vendor');
      manifestValid = false;
    }
    if (!manifest.model) {
      errors.push('Manifest missing model');
      manifestValid = false;
    }
    if (!manifest.version) {
      errors.push('Manifest missing version');
      manifestValid = false;
    }
    if (!manifest.files || !Array.isArray(manifest.files)) {
      errors.push('Manifest missing or invalid files array');
      manifestValid = false;
    }
    if (!manifest.entryPoint) {
      errors.push('Manifest missing entryPoint');
      manifestValid = false;
    }

    if (manifest.version && !SEMVER_REGEX.test(manifest.version)) {
      warnings.push(`Version "${manifest.version}" does not follow semver format`);
    }

    if (manifest.minTitanVersion && !SEMVER_REGEX.test(manifest.minTitanVersion)) {
      warnings.push(`minTitanVersion "${manifest.minTitanVersion}" does not follow semver format`);
    }

    if (manifest.vendor) {
      trustedVendor = TRUSTED_VENDORS.has(manifest.vendor);
      if (!trustedVendor) {
        warnings.push(`Vendor "${manifest.vendor}" is not in the trusted vendor list`);
      }
    }

    if (manifest.files) {
      fileIntegrityValid = true;
      for (const file of manifest.files) {
        try {
          const filePath = path.join(driverDir, file.path);
          const fileData = await fs.readFile(filePath);
          const actualHash = sha256(fileData);

          if (actualHash !== file.sha256) {
            fileIntegrityValid = false;
            errors.push(
              `File integrity mismatch for "${file.path}": expected ${file.sha256}, got ${actualHash}`,
            );
          }

          if (fileData.length !== file.size) {
            fileIntegrityValid = false;
            errors.push(
              `File size mismatch for "${file.path}": expected ${file.size}, got ${fileData.length}`,
            );
          }
        } catch (error) {
          fileIntegrityValid = false;
          const msg = error instanceof Error ? error.message : String(error);
          errors.push(`Failed to read file "${file.path}": ${msg}`);
        }
      }
    }

    if (expectedSignature) {
      const manifestHash = this.computeManifestHash(manifest);
      if (manifestHash === expectedSignature.manifestHash) {
        signatureValid = true;
      } else {
        errors.push('Driver signature manifest hash does not match computed hash');
      }
    } else {
      warnings.push('No signature provided for verification');
    }

    const valid = manifestValid && fileIntegrityValid && (expectedSignature ? signatureValid : true);

    log.info('Driver validation complete', {
      validationId,
      driverId,
      valid,
      manifestValid,
      signatureValid,
      fileIntegrityValid,
      trustedVendor,
      warnings: warnings.length,
      errors: errors.length,
    });

    return this.buildResult(validationId, driverId, valid, manifestValid, signatureValid, fileIntegrityValid, trustedVendor, warnings, errors);
  }

  verifySignature(
    manifest: DriverManifest,
    signature: DriverSignature,
    publicKeyPem: string,
  ): boolean {
    log.info('Verifying driver signature', {
      driverId: manifest.driverId,
      signatureId: signature.signatureId,
    });

    try {
      const manifestHash = this.computeManifestHash(manifest);

      if (manifestHash !== signature.manifestHash) {
        log.error('Manifest hash mismatch during signature verification', undefined, {
          expected: signature.manifestHash,
          computed: manifestHash,
        });
        return false;
      }

      const verify = crypto.createVerify('RSA-SHA256');
      verify.update(manifestHash);
      verify.end();
      return verify.verify(publicKeyPem, signature.signature, 'hex');
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      log.error('Signature verification error', new Error(msg));
      return false;
    }
  }

  computeManifestHash(manifest: DriverManifest): string {
    const canonical = JSON.stringify(manifest);
    return sha256(canonical);
  }

  listTrustedVendors(): string[] {
    return Array.from(TRUSTED_VENDORS);
  }

  registerTrustedVendor(vendor: string): void {
    log.info('Registering trusted vendor', { vendor });
    TRUSTED_VENDORS.add(vendor);
  }

  private buildResult(
    validationId: string,
    driverId: string,
    valid: boolean,
    manifestValid: boolean,
    signatureValid: boolean,
    fileIntegrityValid: boolean,
    trustedVendor: boolean,
    warnings: string[],
    errors: string[],
  ): DriverValidationResult {
    return {
      validationId,
      driverId,
      valid,
      manifestValid,
      signatureValid,
      fileIntegrityValid,
      trustedVendor,
      warnings,
      errors,
    };
  }
}

export default DriverAuthority;
