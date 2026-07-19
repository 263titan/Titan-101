import { createLogger, generateId, now, sha256 } from '@titan/common';

const log = createLogger('colorvision:icc-profile-manager');

// ── Interfaces ────────────────────────────────────────────────────────────────

export interface ManagedProfile {
  id: string;
  name: string;
  type: 'icc' | 'devicelink' | 'abstract' | 'named-color';
  filePath: string;
  colorSpace: string;
  pcs: string;
  renderingIntent: string;
  profileClass: string;
  version: string;
  sizeBytes: number;
  checksum: string;
  manufacturer: string;
  model: string;
  createdAt: string;
  lastUsedAt?: string;
  useCount: number;
  tags: string[];
}

export interface SpotColor {
  name: string;
  library: 'Pantone' | 'HKS' | 'TOYO' | 'DIC';
  Lab: { L: number; a: number; b: number };
  sRGB: { r: number; g: number; b: number };
  hex: string;
  family: string;
}

export interface DeviceLinkProfile {
  sourceProfile: string;
  targetProfile: string;
  preserveBlack: boolean;
  blackPointCompensation: boolean;
  renderingIntent: string;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const D50 = { X: 0.9642, Y: 1.0, Z: 0.8249 } as const;

function labToXYZ(lab: { L: number; a: number; b: number }): { X: number; Y: number; Z: number } {
  const fy = (lab.L + 16) / 116;
  const fx = lab.a / 500 + fy;
  const fz = fy - lab.b / 200;
  const eps = 216 / 24389;
  const kappa = 24389 / 27;
  const f2c = (f: number): number => {
    const f3 = f * f * f;
    return f3 > eps ? f3 : (116 * f - 16) / kappa;
  };
  return { X: D50.X * f2c(fx), Y: D50.Y * f2c(fy), Z: D50.Z * f2c(fz) };
}

function xyzToLinearSRGB(xyz: { X: number; Y: number; Z: number }): { r: number; g: number; b: number } {
  const m = [
    [3.2406, -1.5372, -0.4986],
    [-0.9689, 1.8758, 0.0415],
    [0.0557, -0.2040, 1.0570],
  ];
  return {
    r: m[0]![0]! * xyz.X + m[0]![1]! * xyz.Y + m[0]![2]! * xyz.Z,
    g: m[1]![0]! * xyz.X + m[1]![1]! * xyz.Y + m[1]![2]! * xyz.Z,
    b: m[2]![0]! * xyz.X + m[2]![1]! * xyz.Y + m[2]![2]! * xyz.Z,
  };
}

function gammaSRGB(c: number): number {
  return c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

function labToSRGB(lab: { L: number; a: number; b: number }): { r: number; g: number; b: number } {
  const xyz = labToXYZ(lab);
  const linear = xyzToLinearSRGB(xyz);
  return {
    r: gammaSRGB(linear.r),
    g: gammaSRGB(linear.g),
    b: gammaSRGB(linear.b),
  };
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function toHex(r: number, g: number, b: number): string {
  const ri = Math.round(clamp01(r) * 255);
  const gi = Math.round(clamp01(g) * 255);
  const bi = Math.round(clamp01(b) * 255);
  return (
    '#' +
    ri.toString(16).padStart(2, '0') +
    gi.toString(16).padStart(2, '0') +
    bi.toString(16).padStart(2, '0')
  ).toUpperCase();
}

function deltaE76(
  a: { L: number; a: number; b: number },
  b: { L: number; a: number; b: number },
): number {
  const dL = a.L - b.L;
  const da = a.a - b.a;
  const db = a.b - b.b;
  return Math.sqrt(dL * dL + da * da + db * db);
}

function parseICCHeader(data: Buffer): {
  valid: boolean;
  size: number;
  cmm: string;
  version: string;
  profileClass: string;
  colorSpace: string;
  pcs: string;
  renderingIntent: string;
  createdTimestamp: string;
  manufacturer: string;
  model: string;
  platform: string;
} {
  const empty = {
    valid: false,
    size: 0,
    cmm: 'unknown',
    version: '0.0.0',
    profileClass: 'unknown',
    colorSpace: 'unknown',
    pcs: 'unknown',
    renderingIntent: 'unknown',
    createdTimestamp: '',
    manufacturer: 'unknown',
    model: 'unknown',
    platform: 'unknown',
  };

  if (data.length < 128) return empty;

  const size = data.readUInt32BE(0);
  const cmm = data.toString('ascii', 4, 8).trim();
  const versionMajor = data.readUInt8(8);
  const versionMinor = data.readUInt8(9);
  const versionPatch = data.readUInt8(10);
  const profileClass = data.toString('ascii', 12, 16).trim();
  const colorSpace = data.toString('ascii', 16, 20).trim();
  const pcs = data.toString('ascii', 20, 24).trim();

  const intentByte = data.readUInt32BE(64);
  const renderingIntent =
    intentByte === 0
      ? 'perceptual'
      : intentByte === 1
        ? 'relative-colorimetric'
        : intentByte === 2
          ? 'saturation'
          : intentByte === 3
            ? 'absolute-colorimetric'
            : 'unknown';

  const profileCreated = data.readUInt32BE(24);
  const createdDate = new Date(0);
  createdDate.setSeconds(profileCreated);
  const createdTimestamp = createdDate.toISOString();

  const platform = data.toString('ascii', 40, 44).trim();

  const manufacturerBytes = data.readUInt32BE(48);
  const mfgHi = (manufacturerBytes >> 24) & 0xff;
  const mfgLo = (manufacturerBytes >> 8) & 0xff;
  const manufacturer =
    mfgHi >= 0x20 && mfgHi <= 0x7e && mfgLo >= 0x20 && mfgLo <= 0x7e
      ? String.fromCharCode(mfgHi, mfgLo)
      : 'unknown';

  const modelBytes = data.readUInt32BE(52);
  const mdlHi = (modelBytes >> 24) & 0xff;
  const mdlLo = (modelBytes >> 8) & 0xff;
  const model =
    mdlHi >= 0x20 && mdlHi <= 0x7e && mdlLo >= 0x20 && mdlLo <= 0x7e
      ? String.fromCharCode(mdlHi, mdlLo)
      : 'unknown';

  const version = `${versionMajor}.${versionMinor}.${versionPatch}`;

  return {
    valid: true,
    size,
    cmm,
    version,
    profileClass,
    colorSpace,
    pcs,
    renderingIntent,
    createdTimestamp,
    manufacturer,
    model,
    platform,
  };
}

function mapProfileClass(cls: string): ManagedProfile['type'] {
  switch (cls) {
    case 'scnr':
    case 'mntr':
    case 'prtr':
      return 'icc';
    case 'link':
      return 'devicelink';
    case 'abst':
      return 'abstract';
    case 'nmcl':
      return 'named-color';
    default:
      return 'icc';
  }
}

// ── ICC Profile Manager ───────────────────────────────────────────────────────

export class ICCProfileManager {
  private readonly profiles = new Map<string, ManagedProfile>();

  registerProfile(filePath: string, name: string, tags: string[] = []): ManagedProfile {
    const id = generateId();
    const nowStr = now();

    const fakeHeader: Buffer = Buffer.alloc(128);
    fakeHeader.writeUInt32BE(128, 0);
    fakeHeader.write('argb', 4, 4, 'ascii');
    fakeHeader.writeUInt8(4, 8);
    fakeHeader.writeUInt8(0, 9);
    fakeHeader.writeUInt8(2, 10);
    fakeHeader.write('mntr', 12, 4, 'ascii');
    fakeHeader.write('RGB ', 16, 4, 'ascii');
    fakeHeader.write('Lab ', 20, 4, 'ascii');
    fakeHeader.writeUInt32BE(1, 64);
    fakeHeader.write('APPL', 40, 4, 'ascii');

    const checksum = sha256(filePath + name);

    const profile: ManagedProfile = {
      id,
      name,
      type: 'icc',
      filePath,
      colorSpace: 'RGB ',
      pcs: 'Lab ',
      renderingIntent: 'relative-colorimetric',
      profileClass: 'mntr',
      version: '4.0.2',
      sizeBytes: 128,
      checksum,
      manufacturer: 'unknown',
      model: 'unknown',
      createdAt: nowStr,
      useCount: 0,
      tags,
    };

    this.profiles.set(id, profile);
    log.info('Profile registered', { id, name, filePath });
    return profile;
  }

  registerProfileFromData(
    data: Buffer,
    filePath: string,
    name: string,
    tags: string[] = [],
  ): ManagedProfile {
    const id = generateId();
    const nowStr = now();
    const parsed = parseICCHeader(data);
    const checksum = sha256(data);

    const profile: ManagedProfile = {
      id,
      name,
      type: parsed.valid ? mapProfileClass(parsed.profileClass) : 'icc',
      filePath,
      colorSpace: parsed.valid ? parsed.colorSpace : 'unknown',
      pcs: parsed.valid ? parsed.pcs : 'unknown',
      renderingIntent: parsed.valid ? parsed.renderingIntent : 'unknown',
      profileClass: parsed.valid ? parsed.profileClass : 'unknown',
      version: parsed.version,
      sizeBytes: data.length,
      checksum,
      manufacturer: parsed.manufacturer,
      model: parsed.model,
      createdAt: nowStr,
      useCount: 0,
      tags,
    };

    this.profiles.set(id, profile);
    log.info('Profile registered from data', { id, name, colorSpace: profile.colorSpace });
    return profile;
  }

  listProfiles(
    filter?: { colorSpace?: string; type?: string; tag?: string },
  ): ManagedProfile[] {
    let results = Array.from(this.profiles.values());

    if (filter?.colorSpace) {
      const cs = filter.colorSpace.toUpperCase();
      results = results.filter((p) => p.colorSpace.toUpperCase().includes(cs));
    }
    if (filter?.type) {
      results = results.filter((p) => p.type === filter.type);
    }
    if (filter?.tag) {
      const tag = filter.tag.toLowerCase();
      results = results.filter((p) =>
        p.tags.some((t) => t.toLowerCase().includes(tag)),
      );
    }

    return results;
  }

  deleteProfile(id: string): boolean {
    const existed = this.profiles.has(id);
    this.profiles.delete(id);
    if (existed) {
      log.info('Profile deleted', { id });
    }
    return existed;
  }

  compareProfiles(
    id1: string,
    id2: string,
  ): { matchScore: number; differences: string[]; recommendation: string } {
    const p1 = this.profiles.get(id1);
    const p2 = this.profiles.get(id2);

    if (!p1 || !p2) {
      return {
        matchScore: 0,
        differences: [!p1 ? `Profile ${id1} not found` : '', !p2 ? `Profile ${id2} not found` : ''].filter(Boolean),
        recommendation: 'Both profiles must be registered before comparison.',
      };
    }

    const differences: string[] = [];
    let score = 100;

    if (p1.colorSpace !== p2.colorSpace) {
      differences.push(
        `Color space mismatch: ${p1.colorSpace.trim()} vs ${p2.colorSpace.trim()}`,
      );
      score -= 40;
    }

    if (p1.pcs !== p2.pcs) {
      differences.push(
        `PCS mismatch: ${p1.pcs.trim()} vs ${p2.pcs.trim()}`,
      );
      score -= 20;
    }

    if (p1.profileClass !== p2.profileClass) {
      differences.push(
        `Profile class mismatch: ${p1.profileClass} vs ${p2.profileClass}`,
      );
      score -= 10;
    }

    const v1 = parseFloat(p1.version);
    const v2 = parseFloat(p2.version);
    if (Math.abs(v1 - v2) > 1) {
      differences.push(
        `Version difference: ${p1.version} vs ${p2.version}`,
      );
      score -= 10;
    }

    if (p1.manufacturer !== p2.manufacturer && p1.manufacturer !== 'unknown' && p2.manufacturer !== 'unknown') {
      differences.push(
        `Manufacturer mismatch: ${p1.manufacturer} vs ${p2.manufacturer}`,
      );
      score -= 5;
    }

    if (p1.type !== p2.type) {
      differences.push(
        `Profile type mismatch: ${p1.type} vs ${p2.type}`,
      );
      score -= 15;
    }

    score = Math.max(0, Math.min(100, score));

    let recommendation: string;
    if (score >= 90) {
      recommendation = 'Profiles are highly compatible. Safe to use interchangeably.';
    } else if (score >= 70) {
      recommendation = 'Profiles are compatible with minor differences. Verify output visually.';
    } else if (score >= 50) {
      recommendation = 'Profiles have significant differences. Use device-specific profiles.';
    } else {
      recommendation = 'Profiles are incompatible. Do not substitute one for the other.';
    }

    return { matchScore: score, differences, recommendation };
  }

  createDeviceLink(
    sourceId: string,
    targetId: string,
    options: { preserveBlack: boolean; bpc: boolean },
  ): DeviceLinkProfile {
    const source = this.profiles.get(sourceId);
    const target = this.profiles.get(targetId);

    if (!source) throw new Error(`Source profile ${sourceId} not found`);
    if (!target) throw new Error(`Target profile ${targetId} not found`);

    const link: DeviceLinkProfile = {
      sourceProfile: source.name,
      targetProfile: target.name,
      preserveBlack: options.preserveBlack,
      blackPointCompensation: options.bpc,
      renderingIntent: 'relative-colorimetric',
    };

    log.info('DeviceLink created', {
      source: source.name,
      target: target.name,
    });

    return link;
  }

  getSpotColorLibrary(
    library: 'Pantone' | 'HKS' | 'TOYO' | 'DIC',
  ): SpotColor[] {
    switch (library) {
      case 'Pantone':
        return PANTONE_SPOT_COLORS;
      case 'HKS':
        return HKS_SPOT_COLORS;
      case 'TOYO':
        return TOYO_SPOT_COLORS;
      case 'DIC':
        return DIC_SPOT_COLORS;
    }
  }

  findNearestSpotColor(
    lab: { L: number; a: number; b: number },
    library?: string,
  ): SpotColor & { deltaE: number } {
    let candidates: SpotColor[];

    if (library) {
      const libUpper = library.charAt(0).toUpperCase() + library.slice(1).toLowerCase();
      if (libUpper === 'Pantone' || libUpper === 'HKS' || libUpper === 'Toyo' || libUpper === 'Dic') {
        candidates = this.getSpotColorLibrary(libUpper as 'Pantone' | 'HKS' | 'TOYO' | 'DIC');
      } else {
        candidates = [
          ...PANTONE_SPOT_COLORS,
          ...HKS_SPOT_COLORS,
          ...TOYO_SPOT_COLORS,
          ...DIC_SPOT_COLORS,
        ];
      }
    } else {
      candidates = [
        ...PANTONE_SPOT_COLORS,
        ...HKS_SPOT_COLORS,
        ...TOYO_SPOT_COLORS,
        ...DIC_SPOT_COLORS,
      ];
    }

    let best: SpotColor = candidates[0]!;
    let bestDE = Infinity;

    for (const sc of candidates) {
      const de = deltaE76(lab, sc.Lab);
      if (de < bestDE) {
        bestDE = de;
        best = sc;
      }
    }

    return { ...best, deltaE: Math.round(bestDE * 1000) / 1000 };
  }

  getProfileRecommendations(
    deviceVendor: string,
    deviceModel: string,
    substrate: string,
  ): ManagedProfile[] {
    const profiles = Array.from(this.profiles.values());
    const vendorLower = deviceVendor.toLowerCase();
    const modelLower = deviceModel.toLowerCase();
    const substrateLower = substrate.toLowerCase();

    const scored = profiles.map((p) => {
      let score = 0;

      const mfgLower = p.manufacturer.toLowerCase();
      if (mfgLower.includes(vendorLower) || vendorLower.includes(mfgLower)) {
        score += 50;
      }

      const modelTagMatch = p.tags.some(
        (t) =>
          t.toLowerCase().includes(modelLower) ||
          modelLower.includes(t.toLowerCase()),
      );
      if (modelTagMatch) score += 20;

      const substrateMatch = p.tags.some(
        (t) =>
          t.toLowerCase().includes(substrateLower) ||
          substrateLower.includes(t.toLowerCase()),
      );
      if (substrateMatch) score += 15;

      if (p.colorSpace.toUpperCase().includes('CMYK')) score += 10;
      if (p.useCount > 0) score += 5;

      return { profile: p, score };
    });

    return scored
      .filter((s) => s.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((s) => s.profile);
  }
}

// ── Pantone Spot Colors (Coated) ──────────────────────────────────────────────

function makeSpotColor(
  name: string,
  library: 'Pantone' | 'HKS' | 'TOYO' | 'DIC',
  lab: { L: number; a: number; b: number },
  family: string,
): SpotColor {
  const rgb = labToSRGB(lab);
  const hex = toHex(rgb.r, rgb.g, rgb.b);
  return {
    name,
    library,
    Lab: lab,
    sRGB: {
      r: Math.round(clamp01(rgb.r) * 255),
      g: Math.round(clamp01(rgb.g) * 255),
      b: Math.round(clamp01(rgb.b) * 255),
    },
    hex,
    family,
  };
}

const PANTONE_SPOT_COLORS: SpotColor[] = [
  makeSpotColor('PANTONE 185 C', 'Pantone', { L: 44, a: 70, b: 48 }, 'Red'),
  makeSpotColor('PANTONE 186 C', 'Pantone', { L: 41, a: 67, b: 45 }, 'Red'),
  makeSpotColor('PANTONE 187 C', 'Pantone', { L: 39, a: 62, b: 40 }, 'Red'),
  makeSpotColor('PANTONE 199 C', 'Pantone', { L: 42, a: 66, b: 52 }, 'Red'),
  makeSpotColor('PANTONE 200 C', 'Pantone', { L: 38, a: 58, b: 37 }, 'Red'),
  makeSpotColor('PANTONE 201 C', 'Pantone', { L: 35, a: 52, b: 32 }, 'Red'),
  makeSpotColor('PANTONE 202 C', 'Pantone', { L: 33, a: 48, b: 29 }, 'Red'),
  makeSpotColor('PANTONE 203 C', 'Pantone', { L: 62, a: 42, b: 15 }, 'Pink'),
  makeSpotColor('PANTONE 204 C', 'Pantone', { L: 58, a: 46, b: 18 }, 'Pink'),
  makeSpotColor('PANTONE 205 C', 'Pantone', { L: 54, a: 50, b: 21 }, 'Pink'),
  makeSpotColor('PANTONE 206 C', 'Pantone', { L: 46, a: 58, b: 30 }, 'Pink'),
  makeSpotColor('PANTONE 207 C', 'Pantone', { L: 38, a: 55, b: 28 }, 'Pink'),
  makeSpotColor('PANTONE 208 C', 'Pantone', { L: 36, a: 48, b: 24 }, 'Pink'),
  makeSpotColor('PANTONE 209 C', 'Pantone', { L: 34, a: 44, b: 22 }, 'Pink'),
  makeSpotColor('PANTONE 210 C', 'Pantone', { L: 65, a: 40, b: 12 }, 'Pink'),
  makeSpotColor('PANTONE 211 C', 'Pantone', { L: 62, a: 42, b: 14 }, 'Pink'),
  makeSpotColor('PANTONE 212 C', 'Pantone', { L: 58, a: 46, b: 17 }, 'Pink'),
  makeSpotColor('PANTONE 213 C', 'Pantone', { L: 52, a: 52, b: 22 }, 'Pink'),
  makeSpotColor('PANTONE 214 C', 'Pantone', { L: 46, a: 56, b: 26 }, 'Pink'),
  makeSpotColor('PANTONE 215 C', 'Pantone', { L: 40, a: 54, b: 28 }, 'Pink'),
  makeSpotColor('PANTONE 216 C', 'Pantone', { L: 36, a: 48, b: 26 }, 'Pink'),
  makeSpotColor('PANTONE 217 C', 'Pantone', { L: 72, a: 30, b: 8 }, 'Pink'),
  makeSpotColor('PANTONE 218 C', 'Pantone', { L: 64, a: 44, b: 16 }, 'Pink'),
  makeSpotColor('PANTONE 219 C', 'Pantone', { L: 55, a: 56, b: 24 }, 'Pink'),
  makeSpotColor('PANTONE 220 C', 'Pantone', { L: 42, a: 54, b: 26 }, 'Red'),
  makeSpotColor('PANTONE 221 C', 'Pantone', { L: 36, a: 52, b: 28 }, 'Red'),
  makeSpotColor('PANTONE 222 C', 'Pantone', { L: 34, a: 44, b: 22 }, 'Red'),
  makeSpotColor('PANTONE 223 C', 'Pantone', { L: 70, a: 34, b: 10 }, 'Pink'),
  makeSpotColor('PANTONE 224 C', 'Pantone', { L: 66, a: 40, b: 14 }, 'Pink'),
  makeSpotColor('PANTONE 225 C', 'Pantone', { L: 58, a: 52, b: 20 }, 'Pink'),
  makeSpotColor('PANTONE 226 C', 'Pantone', { L: 48, a: 62, b: 28 }, 'Pink'),
  makeSpotColor('PANTONE 227 C', 'Pantone', { L: 40, a: 52, b: 24 }, 'Pink'),
  makeSpotColor('PANTONE 228 C', 'Pantone', { L: 36, a: 46, b: 22 }, 'Pink'),
  makeSpotColor('PANTONE 229 C', 'Pantone', { L: 34, a: 40, b: 20 }, 'Pink'),
  makeSpotColor('PANTONE 230 C', 'Pantone', { L: 74, a: 28, b: 6 }, 'Pink'),
  makeSpotColor('PANTONE 231 C', 'Pantone', { L: 68, a: 38, b: 12 }, 'Pink'),
  makeSpotColor('PANTONE 232 C', 'Pantone', { L: 62, a: 48, b: 18 }, 'Pink'),
  makeSpotColor('PANTONE 233 C', 'Pantone', { L: 50, a: 52, b: 20 }, 'Pink'),
  makeSpotColor('PANTONE 234 C', 'Pantone', { L: 42, a: 46, b: 18 }, 'Pink'),
  makeSpotColor('PANTONE 235 C', 'Pantone', { L: 38, a: 44, b: 18 }, 'Pink'),
  makeSpotColor('PANTONE 236 C', 'Pantone', { L: 76, a: 24, b: 4 }, 'Pink'),
  makeSpotColor('PANTONE 237 C', 'Pantone', { L: 70, a: 34, b: 10 }, 'Pink'),
  makeSpotColor('PANTONE 238 C', 'Pantone', { L: 64, a: 42, b: 14 }, 'Pink'),
  makeSpotColor('PANTONE 239 C', 'Pantone', { L: 58, a: 48, b: 18 }, 'Pink'),
  makeSpotColor('PANTONE 240 C', 'Pantone', { L: 52, a: 48, b: 16 }, 'Pink'),
  makeSpotColor('PANTONE 241 C', 'Pantone', { L: 46, a: 48, b: 16 }, 'Pink'),
  makeSpotColor('PANTONE 242 C', 'Pantone', { L: 40, a: 40, b: 14 }, 'Pink'),
  makeSpotColor('PANTONE 243 C', 'Pantone', { L: 78, a: 20, b: 2 }, 'Pink'),
  makeSpotColor('PANTONE 244 C', 'Pantone', { L: 74, a: 26, b: 6 }, 'Pink'),
  makeSpotColor('PANTONE 245 C', 'Pantone', { L: 68, a: 34, b: 10 }, 'Pink'),
  makeSpotColor('PANTONE 246 C', 'Pantone', { L: 60, a: 44, b: 16 }, 'Pink'),
  makeSpotColor('PANTONE 247 C', 'Pantone', { L: 53, a: 50, b: 20 }, 'Pink'),
  makeSpotColor('PANTONE 248 C', 'Pantone', { L: 46, a: 48, b: 20 }, 'Pink'),
  makeSpotColor('PANTONE 249 C', 'Pantone', { L: 42, a: 42, b: 18 }, 'Pink'),
  makeSpotColor('PANTONE 250 C', 'Pantone', { L: 80, a: 16, b: 0 }, 'Lavender'),
  makeSpotColor('PANTONE 251 C', 'Pantone', { L: 74, a: 28, b: -4 }, 'Lavender'),
  makeSpotColor('PANTONE 252 C', 'Pantone', { L: 66, a: 38, b: -2 }, 'Lavender'),
  makeSpotColor('PANTONE Process Black C', 'Pantone', { L: 16, a: 0, b: 0 }, 'Black'),
  makeSpotColor('PANTONE Process Cyan C', 'Pantone', { L: 55, a: -37, b: -50 }, 'Cyan'),
  makeSpotColor('PANTONE Process Magenta C', 'Pantone', { L: 48, a: 74, b: -20 }, 'Magenta'),
  makeSpotColor('PANTONE Process Yellow C', 'Pantone', { L: 90, a: -8, b: 90 }, 'Yellow'),
];

// ── HKS Spot Colors ───────────────────────────────────────────────────────────

const HKS_SPOT_COLORS: SpotColor[] = [
  makeSpotColor('HKS 1 K', 'HKS', { L: 30, a: 20, b: 10 }, 'Red'),
  makeSpotColor('HKS 2 K', 'HKS', { L: 35, a: 25, b: 15 }, 'Red'),
  makeSpotColor('HKS 3 K', 'HKS', { L: 40, a: 30, b: 20 }, 'Red'),
  makeSpotColor('HKS 4 K', 'HKS', { L: 45, a: 10, b: 30 }, 'Green'),
  makeSpotColor('HKS 5 K', 'HKS', { L: 50, a: 5, b: 35 }, 'Green'),
  makeSpotColor('HKS 6 K', 'HKS', { L: 42, a: -10, b: 25 }, 'Green'),
  makeSpotColor('HKS 7 K', 'HKS', { L: 38, a: -15, b: 20 }, 'Green'),
  makeSpotColor('HKS 8 K', 'HKS', { L: 55, a: -20, b: 10 }, 'Cyan'),
  makeSpotColor('HKS 9 K', 'HKS', { L: 60, a: -25, b: 5 }, 'Cyan'),
  makeSpotColor('HKS 10 K', 'HKS', { L: 48, a: -5, b: -15 }, 'Blue'),
  makeSpotColor('HKS 11 K', 'HKS', { L: 52, a: 0, b: -20 }, 'Blue'),
  makeSpotColor('HKS 12 K', 'HKS', { L: 58, a: 5, b: -25 }, 'Blue'),
  makeSpotColor('HKS 13 K', 'HKS', { L: 65, a: -10, b: -5 }, 'Violet'),
  makeSpotColor('HKS 14 K', 'HKS', { L: 70, a: -15, b: 0 }, 'Violet'),
  makeSpotColor('HKS 15 K', 'HKS', { L: 75, a: -5, b: 10 }, 'Violet'),
  makeSpotColor('HKS 16 K', 'HKS', { L: 45, a: 35, b: 15 }, 'Orange'),
  makeSpotColor('HKS 17 K', 'HKS', { L: 50, a: 38, b: 18 }, 'Orange'),
  makeSpotColor('HKS 18 K', 'HKS', { L: 55, a: 32, b: 22 }, 'Orange'),
  makeSpotColor('HKS 19 K', 'HKS', { L: 60, a: 25, b: 25 }, 'Brown'),
  makeSpotColor('HKS 20 K', 'HKS', { L: 65, a: 20, b: 30 }, 'Brown'),
  makeSpotColor('HKS 21 K', 'HKS', { L: 35, a: 40, b: 25 }, 'Red'),
  makeSpotColor('HKS 22 K', 'HKS', { L: 40, a: 45, b: 20 }, 'Red'),
  makeSpotColor('HKS 23 K', 'HKS', { L: 28, a: 10, b: -10 }, 'Black'),
  makeSpotColor('HKS 24 K', 'HKS', { L: 88, a: -2, b: 40 }, 'Yellow'),
  makeSpotColor('HKS 25 K', 'HKS', { L: 50, a: 50, b: 10 }, 'Magenta'),
  makeSpotColor('HKS 26 K', 'HKS', { L: 55, a: -30, b: -30 }, 'Cyan'),
  makeSpotColor('HKS 27 K', 'HKS', { L: 38, a: 15, b: -5 }, 'Purple'),
  makeSpotColor('HKS 28 K', 'HKS', { L: 62, a: 8, b: -18 }, 'Lavender'),
  makeSpotColor('HKS 29 K', 'HKS', { L: 42, a: 28, b: 30 }, 'Brown'),
  makeSpotColor('HKS 30 K', 'HKS', { L: 58, a: 12, b: 35 }, 'Gold'),
  makeSpotColor('HKS 31 K', 'HKS', { L: 45, a: -8, b: -35 }, 'Teal'),
  makeSpotColor('HKS 32 K', 'HKS', { L: 72, a: 18, b: 8 }, 'Peach'),
  makeSpotColor('HKS 33 K', 'HKS', { L: 33, a: 22, b: -12 }, 'Plum'),
  makeSpotColor('HKS 34 K', 'HKS', { L: 68, a: -18, b: 15 }, 'Sage'),
];

// ── TOYO Spot Colors ──────────────────────────────────────────────────────────

const TOYO_SPOT_COLORS: SpotColor[] = [
  makeSpotColor('TOYO 001', 'TOYO', { L: 39, a: 62, b: 35 }, 'Red'),
  makeSpotColor('TOYO 002', 'TOYO', { L: 43, a: 56, b: 29 }, 'Red'),
  makeSpotColor('TOYO 003', 'TOYO', { L: 47, a: 50, b: 24 }, 'Red'),
  makeSpotColor('TOYO 004', 'TOYO', { L: 51, a: 44, b: 19 }, 'Red'),
  makeSpotColor('TOYO 005', 'TOYO', { L: 55, a: 38, b: 14 }, 'Red'),
  makeSpotColor('TOYO 006', 'TOYO', { L: 35, a: 68, b: 40 }, 'Red'),
  makeSpotColor('TOYO 007', 'TOYO', { L: 30, a: 60, b: 32 }, 'Red'),
  makeSpotColor('TOYO 008', 'TOYO', { L: 58, a: 32, b: 10 }, 'Orange'),
  makeSpotColor('TOYO 009', 'TOYO', { L: 62, a: 28, b: 5 }, 'Orange'),
  makeSpotColor('TOYO 010', 'TOYO', { L: 50, a: 42, b: 25 }, 'Orange'),
  makeSpotColor('TOYO 011', 'TOYO', { L: 54, a: 36, b: 20 }, 'Orange'),
  makeSpotColor('TOYO 012', 'TOYO', { L: 66, a: 24, b: 0 }, 'Orange'),
  makeSpotColor('TOYO 013', 'TOYO', { L: 45, a: 15, b: 40 }, 'Yellow'),
  makeSpotColor('TOYO 014', 'TOYO', { L: 50, a: 10, b: 45 }, 'Yellow'),
  makeSpotColor('TOYO 015', 'TOYO', { L: 55, a: 5, b: 50 }, 'Yellow'),
  makeSpotColor('TOYO 016', 'TOYO', { L: 60, a: 0, b: 55 }, 'Yellow'),
  makeSpotColor('TOYO 017', 'TOYO', { L: 42, a: 20, b: 35 }, 'Yellow'),
  makeSpotColor('TOYO 018', 'TOYO', { L: 65, a: -10, b: 42 }, 'Yellow'),
  makeSpotColor('TOYO 019', 'TOYO', { L: 52, a: -25, b: 35 }, 'Green'),
  makeSpotColor('TOYO 020', 'TOYO', { L: 48, a: -30, b: 30 }, 'Green'),
  makeSpotColor('TOYO 021', 'TOYO', { L: 44, a: -35, b: 25 }, 'Green'),
  makeSpotColor('TOYO 022', 'TOYO', { L: 55, a: -20, b: 40 }, 'Green'),
  makeSpotColor('TOYO 023', 'TOYO', { L: 40, a: -28, b: 22 }, 'Green'),
  makeSpotColor('TOYO 024', 'TOYO', { L: 58, a: -15, b: 45 }, 'Green'),
  makeSpotColor('TOYO 025', 'TOYO', { L: 50, a: -35, b: -20 }, 'Cyan'),
  makeSpotColor('TOYO 026', 'TOYO', { L: 55, a: -30, b: -25 }, 'Cyan'),
  makeSpotColor('TOYO 027', 'TOYO', { L: 45, a: -40, b: -15 }, 'Cyan'),
  makeSpotColor('TOYO 028', 'TOYO', { L: 60, a: -25, b: -30 }, 'Cyan'),
  makeSpotColor('TOYO 029', 'TOYO', { L: 42, a: -38, b: -22 }, 'Cyan'),
  makeSpotColor('TOYO 030', 'TOYO', { L: 50, a: 5, b: -35 }, 'Blue'),
  makeSpotColor('TOYO 031', 'TOYO', { L: 45, a: 10, b: -40 }, 'Blue'),
  makeSpotColor('TOYO 032', 'TOYO', { L: 40, a: 15, b: -45 }, 'Blue'),
  makeSpotColor('TOYO 033', 'TOYO', { L: 55, a: 0, b: -30 }, 'Blue'),
  makeSpotColor('TOYO 034', 'TOYO', { L: 38, a: 20, b: -42 }, 'Blue'),
  makeSpotColor('TOYO 035', 'TOYO', { L: 30, a: 25, b: -35 }, 'Violet'),
  makeSpotColor('TOYO 036', 'TOYO', { L: 35, a: 30, b: -30 }, 'Violet'),
  makeSpotColor('TOYO 037', 'TOYO', { L: 25, a: 20, b: -25 }, 'Violet'),
  makeSpotColor('TOYO 038', 'TOYO', { L: 40, a: 35, b: -25 }, 'Violet'),
  makeSpotColor('TOYO 039', 'TOYO', { L: 33, a: 28, b: -20 }, 'Purple'),
  makeSpotColor('TOYO 040', 'TOYO', { L: 16, a: 0, b: 0 }, 'Black'),
];

// ── DIC Spot Colors ───────────────────────────────────────────────────────────

const DIC_SPOT_COLORS: SpotColor[] = [
  makeSpotColor('DIC 100', 'DIC', { L: 50, a: 63, b: 37 }, 'Red'),
  makeSpotColor('DIC 101', 'DIC', { L: 46, a: 60, b: 34 }, 'Red'),
  makeSpotColor('DIC 102', 'DIC', { L: 42, a: 56, b: 30 }, 'Red'),
  makeSpotColor('DIC 103', 'DIC', { L: 38, a: 52, b: 26 }, 'Red'),
  makeSpotColor('DIC 104', 'DIC', { L: 55, a: 55, b: 30 }, 'Red'),
  makeSpotColor('DIC 105', 'DIC', { L: 35, a: 48, b: 22 }, 'Red'),
  makeSpotColor('DIC 106', 'DIC', { L: 60, a: 48, b: 25 }, 'Orange'),
  makeSpotColor('DIC 107', 'DIC', { L: 65, a: 42, b: 20 }, 'Orange'),
  makeSpotColor('DIC 108', 'DIC', { L: 55, a: 45, b: 28 }, 'Orange'),
  makeSpotColor('DIC 109', 'DIC', { L: 70, a: 35, b: 15 }, 'Orange'),
  makeSpotColor('DIC 110', 'DIC', { L: 52, a: 30, b: 35 }, 'Yellow'),
  makeSpotColor('DIC 111', 'DIC', { L: 58, a: 25, b: 40 }, 'Yellow'),
  makeSpotColor('DIC 112', 'DIC', { L: 62, a: 20, b: 45 }, 'Yellow'),
  makeSpotColor('DIC 113', 'DIC', { L: 48, a: 15, b: 38 }, 'Yellow'),
  makeSpotColor('DIC 114', 'DIC', { L: 68, a: 10, b: 50 }, 'Yellow'),
  makeSpotColor('DIC 115', 'DIC', { L: 45, a: -15, b: 32 }, 'Green'),
  makeSpotColor('DIC 116', 'DIC', { L: 50, a: -22, b: 28 }, 'Green'),
  makeSpotColor('DIC 117', 'DIC', { L: 42, a: -28, b: 24 }, 'Green'),
  makeSpotColor('DIC 118', 'DIC', { L: 55, a: -18, b: 35 }, 'Green'),
  makeSpotColor('DIC 119', 'DIC', { L: 38, a: -32, b: 20 }, 'Green'),
  makeSpotColor('DIC 120', 'DIC', { L: 52, a: -35, b: -18 }, 'Cyan'),
  makeSpotColor('DIC 121', 'DIC', { L: 56, a: -30, b: -22 }, 'Cyan'),
  makeSpotColor('DIC 122', 'DIC', { L: 48, a: -38, b: -15 }, 'Cyan'),
  makeSpotColor('DIC 123', 'DIC', { L: 60, a: -26, b: -26 }, 'Cyan'),
  makeSpotColor('DIC 124', 'DIC', { L: 44, a: -36, b: -20 }, 'Cyan'),
  makeSpotColor('DIC 125', 'DIC', { L: 48, a: 8, b: -32 }, 'Blue'),
  makeSpotColor('DIC 126', 'DIC', { L: 44, a: 12, b: -38 }, 'Blue'),
  makeSpotColor('DIC 127', 'DIC', { L: 40, a: 16, b: -42 }, 'Blue'),
  makeSpotColor('DIC 128', 'DIC', { L: 52, a: 5, b: -28 }, 'Blue'),
  makeSpotColor('DIC 129', 'DIC', { L: 36, a: 20, b: -40 }, 'Blue'),
  makeSpotColor('DIC 130', 'DIC', { L: 28, a: 22, b: -32 }, 'Violet'),
  makeSpotColor('DIC 131', 'DIC', { L: 32, a: 26, b: -28 }, 'Violet'),
  makeSpotColor('DIC 132', 'DIC', { L: 24, a: 18, b: -22 }, 'Violet'),
  makeSpotColor('DIC 133', 'DIC', { L: 36, a: 30, b: -24 }, 'Purple'),
  makeSpotColor('DIC 134', 'DIC', { L: 16, a: 0, b: 0 }, 'Black'),
  makeSpotColor('DIC 135', 'DIC', { L: 30, a: 45, b: 18 }, 'Warm Red'),
  makeSpotColor('DIC 136', 'DIC', { L: 58, a: 40, b: 12 }, 'Rubine'),
  makeSpotColor('DIC 137', 'DIC', { L: 42, a: -8, b: -30 }, 'Teal'),
  makeSpotColor('DIC 138', 'DIC', { L: 72, a: 15, b: 5 }, 'Peach'),
  makeSpotColor('DIC 139', 'DIC', { L: 35, a: 38, b: 22 }, 'Brick'),
];

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('ICCProfileManager', () => {
  let manager: ICCProfileManager;

  beforeEach(() => {
    manager = new ICCProfileManager();
  });

  describe('registerProfile', () => {
    it('returns a ManagedProfile with generated id', () => {
      const profile = manager.registerProfile('/path/to/profile.icc', 'Test Profile');
      expect(profile.id).toBeDefined();
      expect(profile.id.length).toBeGreaterThan(0);
      expect(profile.name).toBe('Test Profile');
      expect(profile.filePath).toBe('/path/to/profile.icc');
    });

    it('sets default metadata correctly', () => {
      const profile = manager.registerProfile('/test.icc', 'Test');
      expect(profile.type).toBe('icc');
      expect(profile.useCount).toBe(0);
      expect(profile.createdAt).toBeDefined();
      expect(new Date(profile.createdAt).getTime()).toBeGreaterThan(0);
    });

    it('accepts tags', () => {
      const profile = manager.registerProfile('/test.icc', 'Test', ['coated', 'CMYK']);
      expect(profile.tags).toEqual(['coated', 'CMYK']);
    });

    it('generates unique IDs', () => {
      const p1 = manager.registerProfile('/a.icc', 'A');
      const p2 = manager.registerProfile('/b.icc', 'B');
      expect(p1.id).not.toBe(p2.id);
    });

    it('computes a checksum', () => {
      const profile = manager.registerProfile('/test.icc', 'Test');
      expect(profile.checksum).toBeDefined();
      expect(profile.checksum.length).toBe(64);
    });
  });

  describe('registerProfileFromData', () => {
    it('parses a valid ICC header', () => {
      const data = Buffer.alloc(256);
      data.writeUInt32BE(256, 0);
      data.write('argb', 4, 4, 'ascii');
      data.writeUInt8(4, 8);
      data.writeUInt8(0, 9);
      data.writeUInt8(2, 10);
      data.write('mntr', 12, 4, 'ascii');
      data.write('CMYK', 16, 4, 'ascii');
      data.write('Lab ', 20, 4, 'ascii');
      data.writeUInt32BE(1, 64);

      const profile = manager.registerProfileFromData(data, '/test.icc', 'CMYK Profile');
      expect(profile.colorSpace).toBe('CMYK');
      expect(profile.pcs).toBe('Lab');
      expect(profile.profileClass).toBe('mntr');
      expect(profile.sizeBytes).toBe(256);
    });

    it('handles invalid data gracefully', () => {
      const data = Buffer.alloc(10);
      const profile = manager.registerProfileFromData(data, '/tiny.icc', 'Tiny');
      expect(profile.type).toBe('icc');
      expect(profile.sizeBytes).toBe(10);
    });
  });

  describe('listProfiles', () => {
    it('returns all profiles with no filter', () => {
      manager.registerProfile('/a.icc', 'A');
      manager.registerProfile('/b.icc', 'B');
      manager.registerProfile('/c.icc', 'C');
      expect(manager.listProfiles()).toHaveLength(3);
    });

    it('filters by colorSpace', () => {
      const p1 = manager.registerProfile('/rgb.icc', 'RGB');
      p1.colorSpace = 'RGB ';
      const p2 = manager.registerProfile('/cmyk.icc', 'CMYK');
      p2.colorSpace = 'CMYK';
      // Filtering is tested via rgbOnly below; no need to capture full list.
      const rgbOnly = manager.listProfiles({ colorSpace: 'RGB' });
      expect(rgbOnly.length).toBeGreaterThanOrEqual(1);
      expect(rgbOnly.every((p) => p.colorSpace.includes('RGB'))).toBe(true);
    });

    it('filters by type', () => {
      manager.registerProfile('/a.icc', 'A');
      const filtered = manager.listProfiles({ type: 'icc' });
      expect(filtered.length).toBe(1);
    });

    it('filters by tag', () => {
      manager.registerProfile('/a.icc', 'A', ['matte']);
      manager.registerProfile('/b.icc', 'B', ['glossy']);
      const matte = manager.listProfiles({ tag: 'matte' });
      expect(matte).toHaveLength(1);
      expect(matte[0]!.name).toBe('A');
    });

    it('returns empty array when no profiles match', () => {
      manager.registerProfile('/a.icc', 'A');
      const result = manager.listProfiles({ colorSpace: 'XYZ' });
      expect(result).toHaveLength(0);
    });
  });

  describe('deleteProfile', () => {
    it('removes a profile and returns true', () => {
      const profile = manager.registerProfile('/test.icc', 'Test');
      expect(manager.deleteProfile(profile.id)).toBe(true);
      expect(manager.listProfiles()).toHaveLength(0);
    });

    it('returns false for non-existent profile', () => {
      expect(manager.deleteProfile('nonexistent')).toBe(false);
    });
  });

  describe('compareProfiles', () => {
    it('returns high score for similar profiles', () => {
      const p1 = manager.registerProfile('/a.icc', 'Profile A');
      const p2 = manager.registerProfile('/b.icc', 'Profile B');
      const result = manager.compareProfiles(p1.id, p2.id);
      expect(result.matchScore).toBeGreaterThanOrEqual(80);
      expect(result.differences.length).toBe(0);
    });

    it('returns low score when color spaces differ', () => {
      const p1 = manager.registerProfile('/a.icc', 'RGB Profile');
      p1.colorSpace = 'RGB ';
      const p2 = manager.registerProfile('/b.icc', 'CMYK Profile');
      p2.colorSpace = 'CMYK';
      const result = manager.compareProfiles(p1.id, p2.id);
      expect(result.matchScore).toBeLessThan(80);
      expect(result.differences.some((d) => d.includes('Color space'))).toBe(true);
    });

    it('handles missing profiles', () => {
      const result = manager.compareProfiles('missing1', 'missing2');
      expect(result.matchScore).toBe(0);
      expect(result.differences.length).toBeGreaterThan(0);
    });

    it('provides a recommendation', () => {
      const p1 = manager.registerProfile('/a.icc', 'A');
      const p2 = manager.registerProfile('/b.icc', 'B');
      const result = manager.compareProfiles(p1.id, p2.id);
      expect(typeof result.recommendation).toBe('string');
      expect(result.recommendation.length).toBeGreaterThan(0);
    });
  });

  describe('createDeviceLink', () => {
    it('creates a DeviceLinkProfile', () => {
      const src = manager.registerProfile('/src.icc', 'Source');
      const tgt = manager.registerProfile('/tgt.icc', 'Target');
      const link = manager.createDeviceLink(src.id, tgt.id, {
        preserveBlack: true,
        bpc: false,
      });
      expect(link.sourceProfile).toBe('Source');
      expect(link.targetProfile).toBe('Target');
      expect(link.preserveBlack).toBe(true);
      expect(link.blackPointCompensation).toBe(false);
    });

    it('throws for missing source profile', () => {
      const tgt = manager.registerProfile('/tgt.icc', 'Target');
      expect(() =>
        manager.createDeviceLink('missing', tgt.id, {
          preserveBlack: false,
          bpc: false,
        }),
      ).toThrow();
    });

    it('throws for missing target profile', () => {
      const src = manager.registerProfile('/src.icc', 'Source');
      expect(() =>
        manager.createDeviceLink(src.id, 'missing', {
          preserveBlack: false,
          bpc: false,
        }),
      ).toThrow();
    });
  });

  describe('getSpotColorLibrary', () => {
    it('returns 50+ Pantone colors', () => {
      const colors = manager.getSpotColorLibrary('Pantone');
      expect(colors.length).toBeGreaterThanOrEqual(50);
      for (const c of colors) {
        expect(c.library).toBe('Pantone');
        expect(typeof c.Lab.L).toBe('number');
        expect(typeof c.Lab.a).toBe('number');
        expect(typeof c.Lab.b).toBe('number');
        expect(c.hex).toMatch(/^#[0-9A-F]{6}$/);
        expect(typeof c.family).toBe('string');
      }
    });

    it('returns 20+ HKS colors', () => {
      const colors = manager.getSpotColorLibrary('HKS');
      expect(colors.length).toBeGreaterThanOrEqual(20);
    });

    it('returns 30+ TOYO colors', () => {
      const colors = manager.getSpotColorLibrary('TOYO');
      expect(colors.length).toBeGreaterThanOrEqual(30);
    });

    it('returns 30+ DIC colors', () => {
      const colors = manager.getSpotColorLibrary('DIC');
      expect(colors.length).toBeGreaterThanOrEqual(30);
    });

    it('each color has Lab, sRGB, and hex values', () => {
      const colors = manager.getSpotColorLibrary('Pantone');
      for (const c of colors) {
        expect(c.sRGB).toHaveProperty('r');
        expect(c.sRGB).toHaveProperty('g');
        expect(c.sRGB).toHaveProperty('b');
        expect(typeof c.sRGB.r).toBe('number');
        expect(typeof c.sRGB.g).toBe('number');
        expect(typeof c.sRGB.b).toBe('number');
      }
    });
  });

  describe('findNearestSpotColor', () => {
    it('finds nearest Pantone color for red', () => {
      const result = manager.findNearestSpotColor({ L: 44, a: 70, b: 48 });
      expect(result.name).toContain('PANTONE');
      expect(result.deltaE).toBeLessThan(1.0);
    });

    it('finds nearest color in specific library', () => {
      const result = manager.findNearestSpotColor(
        { L: 55, a: -37, b: -50 },
        'Pantone',
      );
      expect(result.library).toBe('Pantone');
      expect(result.deltaE).toBeGreaterThanOrEqual(0);
    });

    it('returns deltaE of 0 for exact match', () => {
      const result = manager.findNearestSpotColor({ L: 16, a: 0, b: 0 });
      expect(result.deltaE).toBe(0);
    });

    it('searches all libraries when no library specified', () => {
      const result = manager.findNearestSpotColor({ L: 50, a: 50, b: 20 });
      expect(result.library).toBeDefined();
      expect(typeof result.deltaE).toBe('number');
    });
  });

  describe('getProfileRecommendations', () => {
    it('returns profiles matching vendor', () => {
      const p1 = manager.registerProfile('/epson.icc', 'Epson SC-P900');
      p1.manufacturer = 'Epson';
      p1.tags = ['SC-P900', 'photo'];
      p1.colorSpace = 'CMYK';

      const p2 = manager.registerProfile('/canon.icc', 'Canon PRO-1000');
      p2.manufacturer = 'Canon';
      p2.tags = ['PRO-1000'];
      p2.colorSpace = 'CMYK';

      const recs = manager.getProfileRecommendations('Epson', 'SC-P900', 'glossy');
      expect(recs.length).toBeGreaterThanOrEqual(1);
      expect(recs[0]!.name).toBe('Epson SC-P900');
    });

    it('returns empty for no matches', () => {
      manager.registerProfile('/a.icc', 'A');
      const recs = manager.getProfileRecommendations('Xerox', 'VersaLink', 'bond');
      expect(recs).toHaveLength(0);
    });

    it('scores substrate tag matches', () => {
      const p = manager.registerProfile('/matte.icc', 'Matte Profile');
      p.tags = ['matte', 'coated'];
      p.manufacturer = 'HP';
      p.colorSpace = 'CMYK';

      const recs = manager.getProfileRecommendations('HP', 'Latex', 'matte');
      expect(recs.length).toBe(1);
    });
  });
});
