import * as fs from 'fs/promises';
import { createLogger, generateId, now } from '@titan/common';

const log = createLogger('appearance-authority');

const ICC_HEADER_SIZE = 128;

const VALID_COLOR_SPACES = ['RGB ', 'CMYK', 'GRAY', 'Lab ', 'XYZ ', 'LUV ', 'Yxy ', 'HSV ', 'HLS ', 'CMY '];
const VALID_RENDERING_INTENTS = ['perceptual', 'relative-colorimetric', 'saturation', 'absolute-colorimetric'];
const DEVICE_COLOR_SPACE_SUPPORT: Record<string, string[]> = {
  printer: ['RGB ', 'CMYK', 'Lab ', 'XYZ '],
  cutter: ['RGB '],
  'print-and-cut': ['RGB ', 'CMYK', 'Lab ', 'XYZ '],
  spectrophotometer: ['Lab ', 'XYZ '],
};

export interface ICCProfileValidation {
  validationId: string;
  filePath: string;
  valid: boolean;
  profileName: string;
  colorSpace: string;
  profileConnectionSpace: string;
  renderingIntent: string;
  profileType: string;
  profileVersion: string;
  createdDate: string;
  colorSpaceChannels: number;
  warnings: string[];
  errors: string[];
}

export interface ColorSettingsValidation {
  validationId: string;
  targetDevice: string;
  colorSpace: string;
  renderingIntent: string;
  blackPointCompensation: boolean;
  iccProfilePath?: string;
  profileValidation?: ICCProfileValidation;
  valid: boolean;
  warnings: string[];
}

export interface DeviceAppearanceProfile {
  profileId: string;
  deviceId: string;
  vendor: string;
  model: string;
  inkConfiguration: string[];
  mediaTypes: string[];
  iccProfiles: Array<{ name: string; path: string; colorSpace: string }>;
  maxResolution: { width: number; height: number };
  supportedColorSpaces: string[];
  createdAt: string;
}

function fourcc(data: Buffer, offset: number): string {
  return data.toString('ascii', offset, offset + 4);
}

function colorSpaceToChannels(cs: string): number {
  switch (cs) {
    case 'RGB ': return 3;
    case 'CMYK': return 4;
    case 'GRAY': return 1;
    case 'Lab ': return 3;
    case 'XYZ ': return 3;
    case 'LUV ': return 3;
    case 'Yxy ': return 3;
    case 'HSV ': return 3;
    case 'HLS ': return 3;
    case 'CMY ': return 3;
    default: return 3;
  }
}

function renderingIntentToString(raw: number): string {
  switch (raw & 0x3) {
    case 0: return 'perceptual';
    case 1: return 'relative-colorimetric';
    case 2: return 'saturation';
    case 3: return 'absolute-colorimetric';
    default: return 'perceptual';
  }
}

function profileTypeFromClass(profileClass: string): string {
  switch (profileClass) {
    case 'link': return 'devicelink';
    case 'abst': return 'abstract';
    case 'mntr':
    case 'scnr':
    case 'ptnr':
      return 'icc';
    default: return 'icc';
  }
}

export class AppearanceAuthority {
  private readonly deviceProfiles = new Map<string, DeviceAppearanceProfile>();

  async validateICCProfile(filePath: string): Promise<ICCProfileValidation> {
    const validationId = generateId();
    const warnings: string[] = [];
    const errors: string[] = [];

    log.info('Starting ICC profile validation', { validationId, filePath });

    let data: Buffer;
    try {
      data = await fs.readFile(filePath);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      log.error('Failed to read ICC profile file', new Error(msg), { filePath });
      return {
        validationId,
        filePath,
        valid: false,
        profileName: '',
        colorSpace: '',
        profileConnectionSpace: '',
        renderingIntent: '',
        profileType: '',
        profileVersion: '',
        createdDate: '',
        colorSpaceChannels: 0,
        warnings: [],
        errors: [`File read error: ${msg}`],
      };
    }

    if (data.length < ICC_HEADER_SIZE) {
      errors.push('ICC data too short (<128 bytes)');
      return this.buildInvalidResult(validationId, filePath, warnings, errors);
    }

    const magic = data.toString('ascii', 36, 40);
    if (magic !== 'acsp') {
      errors.push('Invalid ICC magic bytes (expected "acsp")');
      return this.buildInvalidResult(validationId, filePath, warnings, errors);
    }

    const declaredSize = data.readUInt32BE(0);
    if (declaredSize !== data.length) {
      errors.push(`ICC header size ${declaredSize} does not match data length ${data.length}`);
      return this.buildInvalidResult(validationId, filePath, warnings, errors);
    }

    const versionRaw = data.readUInt32BE(8);
    const major = versionRaw >> 24;
    if (major !== 2 && major !== 4) {
      errors.push(`Unsupported ICC version: ${versionRaw >>> 0}`);
      return this.buildInvalidResult(validationId, filePath, warnings, errors);
    }

    const profileVersion = `${major}.${(versionRaw >> 16) & 0xff}.${(versionRaw >> 8) & 0xff}`;
    const profileClass = fourcc(data, 12);
    const colorSpace = fourcc(data, 16);
    const pcs = fourcc(data, 20);
    const renderingIntentRaw = data.readUInt32BE(64);
    const renderingIntent = renderingIntentToString(renderingIntentRaw);
    const profileType = profileTypeFromClass(profileClass);
    const creator = fourcc(data, 44);
    const colorSpaceChannels = colorSpaceToChannels(colorSpace);

    if (!VALID_COLOR_SPACES.includes(colorSpace)) {
      warnings.push(`Unusual color space signature: "${colorSpace.trim()}"`);
    }

    const profileDate = `${data.readUInt16BE(24)}-${String(data.readUInt16BE(26)).padStart(2, '0')}-${String(data.readUInt16BE(28)).padStart(2, '0')}T${String(data.readUInt16BE(30)).padStart(2, '0')}:${String(data.readUInt16BE(32)).padStart(2, '0')}:${String(data.readUInt16BE(34)).padStart(2, '0')}Z`;

    const valid = errors.length === 0;

    log.info('ICC profile validation complete', {
      validationId,
      colorSpace: colorSpace.trim(),
      pcs: pcs.trim(),
      profileType,
      profileVersion,
      valid,
      warnings: warnings.length,
      errors: errors.length,
    });

    return {
      validationId,
      filePath,
      valid,
      profileName: creator.trim(),
      colorSpace,
      profileConnectionSpace: pcs,
      renderingIntent,
      profileType,
      profileVersion,
      createdDate: profileDate,
      colorSpaceChannels,
      warnings,
      errors,
    };
  }

  async validateColorSettings(settings: {
    targetDevice: string;
    colorSpace: string;
    renderingIntent: string;
    blackPointCompensation: boolean;
    iccProfilePath?: string;
  }): Promise<ColorSettingsValidation> {
    const validationId = generateId();
    const warnings: string[] = [];

    log.info('Starting color settings validation', {
      validationId,
      targetDevice: settings.targetDevice,
      colorSpace: settings.colorSpace,
    });

    if (!VALID_RENDERING_INTENTS.includes(settings.renderingIntent)) {
      warnings.push(`Invalid rendering intent: "${settings.renderingIntent}"`);
    }

    const supportedSpaces = DEVICE_COLOR_SPACE_SUPPORT[settings.targetDevice];
    if (supportedSpaces && !supportedSpaces.includes(settings.colorSpace)) {
      warnings.push(
        `Color space "${settings.colorSpace.trim()}" may not be supported by device "${settings.targetDevice}"`,
      );
    }

    let profileValidation: ICCProfileValidation | undefined;
    if (settings.iccProfilePath) {
      profileValidation = await this.validateICCProfile(settings.iccProfilePath);

      if (!profileValidation.valid) {
        warnings.push('Referenced ICC profile failed validation');
      }

      if (profileValidation.colorSpace !== settings.colorSpace) {
        warnings.push(
          `ICC profile color space "${profileValidation.colorSpace.trim()}" does not match settings color space "${settings.colorSpace.trim()}"`,
        );
      }
    }

    const valid = warnings.length === 0;

    log.info('Color settings validation complete', {
      validationId,
      valid,
      warnings: warnings.length,
    });

    return {
      validationId,
      targetDevice: settings.targetDevice,
      colorSpace: settings.colorSpace,
      renderingIntent: settings.renderingIntent,
      blackPointCompensation: settings.blackPointCompensation,
      iccProfilePath: settings.iccProfilePath,
      profileValidation,
      valid,
      warnings,
    };
  }

  createDeviceAppearanceProfile(
    profile: Omit<DeviceAppearanceProfile, 'profileId' | 'createdAt'>,
  ): DeviceAppearanceProfile {
    const profileId = generateId();
    const createdAt = now();

    log.info('Creating device appearance profile', {
      profileId,
      deviceId: profile.deviceId,
      vendor: profile.vendor,
      model: profile.model,
    });

    const fullProfile: DeviceAppearanceProfile = {
      ...profile,
      profileId,
      createdAt,
    };

    this.deviceProfiles.set(profile.deviceId, fullProfile);

    return fullProfile;
  }

  getProfileForDevice(deviceId: string): DeviceAppearanceProfile | undefined {
    return this.deviceProfiles.get(deviceId);
  }

  async compareProfiles(
    profile1Path: string,
    profile2Path: string,
  ): Promise<{
    valid: boolean;
    compatibilityScore: number;
    profile1: ICCProfileValidation;
    profile2: ICCProfileValidation;
    details: string[];
  }> {
    const details: string[] = [];

    log.info('Comparing ICC profiles', { profile1Path, profile2Path });

    const [profile1, profile2] = await Promise.all([
      this.validateICCProfile(profile1Path),
      this.validateICCProfile(profile2Path),
    ]);

    if (!profile1.valid) {
      return { valid: false, compatibilityScore: 0, profile1, profile2, details: ['Profile 1 is invalid'] };
    }
    if (!profile2.valid) {
      return { valid: false, compatibilityScore: 0, profile1, profile2, details: ['Profile 2 is invalid'] };
    }

    let score = 0;

    if (profile1.colorSpace === profile2.colorSpace) {
      score += 40;
      details.push('Color spaces match');
    } else {
      details.push(`Color spaces differ: "${profile1.colorSpace.trim()}" vs "${profile2.colorSpace.trim()}"`);
    }

    if (profile1.profileConnectionSpace === profile2.profileConnectionSpace) {
      score += 30;
      details.push('Profile connection spaces match');
    } else {
      details.push(
        `PCS differ: "${profile1.profileConnectionSpace.trim()}" vs "${profile2.profileConnectionSpace.trim()}"`,
      );
    }

    if (profile1.profileType === profile2.profileType) {
      score += 15;
      details.push('Profile types match');
    } else {
      details.push(`Profile types differ: "${profile1.profileType}" vs "${profile2.profileType}"`);
    }

    if (profile1.profileVersion === profile2.profileVersion) {
      score += 10;
      details.push('Profile versions match');
    } else {
      details.push(`Profile versions differ: ${profile1.profileVersion} vs ${profile2.profileVersion}`);
    }

    if (profile1.renderingIntent === profile2.renderingIntent) {
      score += 5;
      details.push('Rendering intents match');
    } else {
      details.push(`Rendering intents differ: ${profile1.renderingIntent} vs ${profile2.renderingIntent}`);
    }

    const valid = score >= 70;

    log.info('Profile comparison complete', {
      score,
      valid,
      details: details.length,
    });

    return {
      valid,
      compatibilityScore: score,
      profile1,
      profile2,
      details,
    };
  }

  private buildInvalidResult(
    validationId: string,
    filePath: string,
    warnings: string[],
    errors: string[],
  ): ICCProfileValidation {
    return {
      validationId,
      filePath,
      valid: false,
      profileName: '',
      colorSpace: '',
      profileConnectionSpace: '',
      renderingIntent: '',
      profileType: '',
      profileVersion: '',
      createdDate: '',
      colorSpaceChannels: 0,
      warnings,
      errors,
    };
  }
}

export default AppearanceAuthority;
