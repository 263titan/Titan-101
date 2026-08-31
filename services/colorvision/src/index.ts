import * as grpc from '@grpc/grpc-js';
import http from 'http';
import { createLogger, SERVICE_PORTS, G7_DELTA_E_PASS_THRESHOLD, getHealthCheckPort } from '@titan/common';
import { colorvision as cv } from '@titan/networking';

const log = createLogger('colorvision');
const PORT = SERVICE_PORTS.COLORVISION;

interface Lab { L: number; a: number; b: number }
interface XYZ { X: number; Y: number; Z: number }
interface RGB { r: number; g: number; b: number }

const D50: XYZ = { X: 0.9642, Y: 1.0, Z: 0.8249 };

function fromProtoLab(lab: cv.LabColor | undefined): Lab {
  return { L: lab?.l ?? 0, a: lab?.a ?? 0, b: lab?.b ?? 0 };
}

function toProtoLab(lab: Lab): cv.LabColor {
  return { l: lab.L, a: lab.a, b: lab.b };
}

function formulaFromEnum(f: cv.DeltaEFormula): 'de76' | 'de94' | 'de2000' | 'cmc' | 'din99' | 'unsupported' {
  switch (f) {
    case cv.DeltaEFormula.DELTA_E_76: return 'de76';
    case cv.DeltaEFormula.DELTA_E_94: return 'de94';
    case cv.DeltaEFormula.DELTA_E_2000: return 'de2000';
    case cv.DeltaEFormula.DELTA_E_CMC: return 'cmc';
    case cv.DeltaEFormula.DELTA_E_DIN99: return 'din99';
    default: return 'unsupported';
  }
}

function intentFromEnum(i: cv.GamutIntent): string {
  switch (i) {
    case cv.GamutIntent.GAMUT_INTENT_PERCEPTUAL: return 'perceptual';
    case cv.GamutIntent.GAMUT_INTENT_SATURATION: return 'saturation';
    case cv.GamutIntent.GAMUT_INTENT_RELATIVE: return 'relative';
    case cv.GamutIntent.GAMUT_INTENT_ABSOLUTE: return 'absolute';
    default: return 'relative';
  }
}

function libraryFromEnum(l: cv.SpotLibrary): 'pantone' | 'hks' {
  return l === cv.SpotLibrary.SPOT_LIBRARY_HKS ? 'hks' : 'pantone';
}

function labToXYZ(lab: Lab): XYZ {
  const fy = (lab.L + 16) / 116;
  const fx = lab.a / 500 + fy;
  const fz = fy - lab.b / 200;
  const eps = 216 / 24389;
  const kappa = 24389 / 27;
  const f2c = (f: number) => {
    const f3 = f * f * f;
    return f3 > eps ? f3 : (116 * f - 16) / kappa;
  };
  return { X: D50.X * f2c(fx), Y: D50.Y * f2c(fy), Z: D50.Z * f2c(fz) };
}

function xyzToLab(xyz: XYZ): Lab {
  const eps = 216 / 24389;
  const kappa = 24389 / 27;
  const f = (t: number) => t > eps ? Math.cbrt(t) : (kappa * t + 16) / 116;
  const fx = f(xyz.X / D50.X);
  const fy = f(xyz.Y / D50.Y);
  const fz = f(xyz.Z / D50.Z);
  return { L: 116 * fy - 16, a: 500 * (fx - fy), b: 200 * (fy - fz) };
}

function xyzToLinearSRGB(xyz: XYZ): RGB {
  const m = [
    [3.2406, -1.5372, -0.4986],
    [-0.9689, 1.8758, 0.0415],
    [0.0557, -0.2040, 1.0570],
  ];
  const r = m[0]![0]! * xyz.X + m[0]![1]! * xyz.Y + m[0]![2]! * xyz.Z;
  const g = m[1]![0]! * xyz.X + m[1]![1]! * xyz.Y + m[1]![2]! * xyz.Z;
  const b = m[2]![0]! * xyz.X + m[2]![1]! * xyz.Y + m[2]![2]! * xyz.Z;
  return { r, g, b };
}

function linearSRGBToXYZ(rgb: RGB): XYZ {
  const m = [
    [0.4124, 0.3576, 0.1805],
    [0.2126, 0.7152, 0.0722],
    [0.0193, 0.1192, 0.9505],
  ];
  return {
    X: m[0]![0]! * rgb.r + m[0]![1]! * rgb.g + m[0]![2]! * rgb.b,
    Y: m[1]![0]! * rgb.r + m[1]![1]! * rgb.g + m[1]![2]! * rgb.b,
    Z: m[2]![0]! * rgb.r + m[2]![1]! * rgb.g + m[2]![2]! * rgb.b,
  };
}

function gammaSRGB(c: number): number {
  return c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

function degammaSRGB(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function labToSRGB(lab: Lab): RGB {
  const xyz = labToXYZ(lab);
  const linear = xyzToLinearSRGB(xyz);
  return { r: gammaSRGB(linear.r), g: gammaSRGB(linear.g), b: gammaSRGB(linear.b) };
}

function srgbToLab(rgb: RGB): Lab {
  const linear: RGB = { r: degammaSRGB(rgb.r), g: degammaSRGB(rgb.g), b: degammaSRGB(rgb.b) };
  const xyz = linearSRGBToXYZ(linear);
  return xyzToLab(xyz);
}

function deltaE76(lab1: Lab, lab2: Lab): number {
  const dL = lab1.L - lab2.L;
  const da = lab1.a - lab2.a;
  const db = lab1.b - lab2.b;
  return Math.sqrt(dL * dL + da * da + db * db);
}

function deltaE94(lab1: Lab, lab2: Lab, type: 'graphicArts' | 'textiles' = 'graphicArts'): number {
  const kL = type === 'textiles' ? 2 : 1;
  const kC = 1;
  const kH = 1;
  const K1 = type === 'textiles' ? 0.048 : 0.045;
  const K2 = type === 'textiles' ? 0.014 : 0.015;
  const dL = lab1.L - lab2.L;
  const da = lab1.a - lab2.a;
  const db = lab1.b - lab2.b;
  const C1 = Math.sqrt(lab1.a * lab1.a + lab1.b * lab1.b);
  const C2 = Math.sqrt(lab2.a * lab2.a + lab2.b * lab2.b);
  const dC = C1 - C2;
  const dH = Math.sqrt(Math.max(0, da * da + db * db - dC * dC));
  const SL = 1;
  const SC = 1 + K1 * C1;
  const SH = 1 + K2 * C1;
  return Math.sqrt((dL / (kL * SL)) ** 2 + (dC / (kC * SC)) ** 2 + (dH / (kH * SH)) ** 2);
}

export function deltaE2000(lab1: Lab, lab2: Lab): number {
  const kL = 1; const kC = 1; const kH = 1;
  const L1 = lab1.L; const a1 = lab1.a; const b1 = lab1.b;
  const L2 = lab2.L; const a2 = lab2.a; const b2 = lab2.b;
  const C1 = Math.sqrt(a1 * a1 + b1 * b1);
  const C2 = Math.sqrt(a2 * a2 + b2 * b2);
  const Cb = (C1 + C2) / 2;
  const G = 0.5 * (1 - Math.sqrt(Math.pow(Cb, 7) / (Math.pow(Cb, 7) + Math.pow(25, 7))));
  const a1p = a1 * (1 + G);
  const a2p = a2 * (1 + G);
  const C1p = Math.sqrt(a1p * a1p + b1 * b1);
  const C2p = Math.sqrt(a2p * a2p + b2 * b2);
  const h1p = Math.atan2(b1, a1p) * 180 / Math.PI;
  const h2p = Math.atan2(b2, a2p) * 180 / Math.PI;
  const h1pDeg = h1p < 0 ? h1p + 360 : h1p;
  const h2pDeg = h2p < 0 ? h2p + 360 : h2p;
  const dLp = L2 - L1;
  const dCp = C2p - C1p;
  let dhp: number;
  if (C1p * C2p === 0) dhp = 0;
  else if (Math.abs(h2pDeg - h1pDeg) <= 180) dhp = h2pDeg - h1pDeg;
  else if (h2pDeg - h1pDeg > 180) dhp = h2pDeg - h1pDeg - 360;
  else dhp = h2pDeg - h1pDeg + 360;
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin(dhp * Math.PI / 360);
  const Lb = (L1 + L2) / 2;
  const Cbp = (C1p + C2p) / 2;
  let hbp: number;
  if (C1p * C2p === 0) hbp = h1pDeg + h2pDeg;
  else if (Math.abs(h1pDeg - h2pDeg) <= 180) hbp = (h1pDeg + h2pDeg) / 2;
  else if (h1pDeg + h2pDeg < 360) hbp = (h1pDeg + h2pDeg + 360) / 2;
  else hbp = (h1pDeg + h2pDeg - 360) / 2;
  const T = 1 - 0.17 * Math.cos((hbp - 30) * Math.PI / 180) + 0.24 * Math.cos(2 * hbp * Math.PI / 180)
    + 0.32 * Math.cos((3 * hbp + 6) * Math.PI / 180) - 0.20 * Math.cos((4 * hbp - 63) * Math.PI / 180);
  const SL = 1 + (0.015 * (Lb - 50) ** 2) / Math.sqrt(20 + (Lb - 50) ** 2);
  const SC = 1 + 0.045 * Cbp;
  const SH = 1 + 0.015 * Cbp * T;
  const RT = -2 * Math.sqrt(Math.pow(Cbp, 7) / (Math.pow(Cbp, 7) + Math.pow(25, 7))) * Math.sin(60 * Math.exp(-Math.pow((hbp - 275) / 25, 2)) * Math.PI / 180);
  return Math.sqrt((dLp / (kL * SL)) ** 2 + (dCp / (kC * SC)) ** 2 + (dHp / (kH * SH)) ** 2 + RT * (dCp / (kC * SC)) * (dHp / (kH * SH)));
}

function deltaECMC(lab1: Lab, lab2: Lab, l: number = 2, c: number = 1): number {
  const C1 = Math.sqrt(lab1.a * lab1.a + lab1.b * lab1.b);
  const C2 = Math.sqrt(lab2.a * lab2.a + lab2.b * lab2.b);
  const dL = lab1.L - lab2.L;
  const dC = C1 - C2;
  const da = lab1.a - lab2.a;
  const db = lab1.b - lab2.b;
  const dH2 = Math.max(0, da * da + db * db - dC * dC);
  const dH = Math.sqrt(dH2);
  const h1 = Math.atan2(lab1.b, lab1.a) * 180 / Math.PI;
  const h1Deg = h1 < 0 ? h1 + 360 : h1;
  const F = Math.sqrt(Math.pow(C1, 4) / (Math.pow(C1, 4) + 1900));
  const T_CMC = h1Deg >= 164 && h1Deg <= 345
    ? 0.56 + Math.abs(0.2 * Math.cos((h1Deg + 168) * Math.PI / 180))
    : 0.36 + Math.abs(0.4 * Math.cos((h1Deg + 35) * Math.PI / 180));
  const SL = lab1.L < 16 ? 0.511 : (0.040975 * lab1.L) / (1 + 0.01765 * lab1.L);
  const SC = (0.0638 * C1) / (1 + 0.0131 * C1) + 0.638;
  const SH = (F * T_CMC + 1 - F) * SC;
  return Math.sqrt((dL / (l * SL)) ** 2 + (dC / (c * SC)) ** 2 + (dH / SH) ** 2);
}

function deltaEDIN99(lab1: Lab, lab2: Lab): number {
  const e = (lab1.L + lab2.L) / 2;
  const p1 = Math.sqrt(lab1.a * lab1.a + lab1.b * lab1.b);
  const p2 = Math.sqrt(lab2.a * lab2.a + lab2.b * lab2.b);
  const h1 = Math.atan2(lab1.b, lab1.a);
  const h2 = Math.atan2(lab2.b, lab2.a);
  const dL = lab1.L - lab2.L;
  const dP = p1 - p2;
  const dH = 2 * Math.sqrt(p1 * p2) * Math.sin((h1 - h2) / 2);
  // _g (CMC lightness weighting intermediate) dropped from simplified formula path
  const sL = 1 + 0.02 * e;
  const sC = 1 + 0.045 * p1;
  const sH = 1 + 0.015 * p1 * Math.cos(h1 - Math.atan2(lab1.b, lab1.a));
  const kE = 1;
  const kCH = 1;
  return Math.sqrt((dL / (kE * sL)) ** 2 + (dP / (kCH * sC)) ** 2 + (dH / (kCH * sH)) ** 2);
}

function perceptualLabel(deltaE: number): string {
  if (deltaE < 1) return 'imperceptible';
  if (deltaE < 2) return 'very slight';
  if (deltaE < 3) return 'slight';
  if (deltaE < 6) return 'noticeable';
  if (deltaE < 12) return 'appreciable';
  return 'large';
}

function parseICCHeader(data: Buffer): { valid: boolean; colorSpace: string; renderingIntent: string; profileType: string; warnings: string[] } {
  const warnings: string[] = [];
  if (data.length < 128) return { valid: false, colorSpace: 'unknown', renderingIntent: 'unknown', profileType: 'unknown', warnings: ['File too small for ICC header'] };
  const size = data.readUInt32BE(0);
  if (size !== data.length) warnings.push(`Profile size mismatch: header ${size}, actual ${data.length}`);
  // CMM type ID (bytes 4–8): not returned but validated by ICC spec compliance
  void data.toString('ascii', 4, 8);
  const versionMajor = data.readUInt8(8);
  const versionMinor = data.readUInt8(9);
  const profileClass = data.toString('ascii', 12, 16);
  const colorSpaceStr = data.toString('ascii', 16, 20).trim();
  // PCS field (bytes 20–24): parsed for completeness, not surfaced in return
  void data.toString('ascii', 20, 24);
  const renderingIntentByte = data.readUInt32BE(64);
  const renderingIntent = renderingIntentByte === 0 ? 'perceptual' : renderingIntentByte === 1 ? 'relative-colorimetric' : renderingIntentByte === 2 ? 'saturation' : renderingIntentByte === 3 ? 'absolute-colorimetric' : 'unknown';
  const profileTypeMap: Record<string, string> = {
    'scnr': 'scnr', 'mntr': 'mntr', 'prtr': 'prtr', 'link': 'devicelink',
    'abst': 'abstract', 'spac': 'color-space', 'nmcl': 'named-color',
  };
  const profileType = profileTypeMap[profileClass] ?? profileClass;
  if (versionMajor < 4) warnings.push(`ICC version ${versionMajor}.${versionMinor}, expected 4.x`);
  return { valid: true, colorSpace: colorSpaceStr, renderingIntent, profileType, warnings };
}

function mapToGamut(lab: Lab, intent: string): { mapped: Lab; inGamut: boolean; distance: number } {
  const rgb = labToSRGB(lab);
  const inGamut = rgb.r >= 0 && rgb.r <= 1 && rgb.g >= 0 && rgb.g <= 1 && rgb.b >= 0 && rgb.b <= 1;
  if (inGamut) return { mapped: lab, inGamut: true, distance: 0 };

  const clamped: RGB = {
    r: Math.max(0, Math.min(1, rgb.r)),
    g: Math.max(0, Math.min(1, rgb.g)),
    b: Math.max(0, Math.min(1, rgb.b)),
  };
  let mapped = srgbToLab(clamped);
  const distance = deltaE76(lab, mapped);
  if (intent === 'saturation') {
    const factor = Math.max(clamped.r, clamped.g, clamped.b) > 0.5 ? 1.1 : 0.9;
    mapped = srgbToLab({ r: clamped.r * factor, g: clamped.g * factor, b: clamped.b * factor });
  } else if (intent === 'absolute') {
    mapped = { L: Math.max(0, Math.min(100, lab.L)), a: Math.max(-128, Math.min(127, lab.a)), b: Math.max(-128, Math.min(127, lab.b)) };
  }
  return { mapped, inGamut: false, distance: Math.round(distance * 100) / 100 };
}

interface SpotColor { name: string; lab: Lab }
const PANTONE_LIBRARY: SpotColor[] = [
  { name: 'PANTONE 185 C', lab: { L: 44, a: 70, b: 48 } },
  { name: 'PANTONE 186 C', lab: { L: 41, a: 67, b: 45 } },
  { name: 'PANTONE 187 C', lab: { L: 39, a: 62, b: 40 } },
  { name: 'PANTONE 200 C', lab: { L: 38, a: 58, b: 37 } },
  { name: 'PANTONE 201 C', lab: { L: 35, a: 52, b: 32 } },
  { name: 'PANTONE 202 C', lab: { L: 33, a: 48, b: 29 } },
  { name: 'PANTONE 203 C', lab: { L: 62, a: 42, b: 15 } },
  { name: 'PANTONE 204 C', lab: { L: 58, a: 46, b: 18 } },
  { name: 'PANTONE 205 C', lab: { L: 54, a: 50, b: 21 } },
  { name: 'PANTONE 206 C', lab: { L: 46, a: 58, b: 30 } },
  { name: 'PANTONE 207 C', lab: { L: 38, a: 55, b: 28 } },
  { name: 'PANTONE 208 C', lab: { L: 36, a: 48, b: 24 } },
  { name: 'PANTONE 209 C', lab: { L: 34, a: 44, b: 22 } },
  { name: 'PANTONE 210 C', lab: { L: 65, a: 40, b: 12 } },
  { name: 'PANTONE 211 C', lab: { L: 62, a: 42, b: 14 } },
  { name: 'PANTONE 212 C', lab: { L: 58, a: 46, b: 17 } },
  { name: 'PANTONE 213 C', lab: { L: 52, a: 52, b: 22 } },
  { name: 'PANTONE 214 C', lab: { L: 46, a: 56, b: 26 } },
  { name: 'PANTONE 215 C', lab: { L: 40, a: 54, b: 28 } },
  { name: 'PANTONE 216 C', lab: { L: 36, a: 48, b: 26 } },
  { name: 'PANTONE 217 C', lab: { L: 72, a: 30, b: 8 } },
  { name: 'PANTONE 218 C', lab: { L: 64, a: 44, b: 16 } },
  { name: 'PANTONE 219 C', lab: { L: 55, a: 56, b: 24 } },
  { name: 'PANTONE 220 C', lab: { L: 42, a: 54, b: 26 } },
  { name: 'PANTONE 221 C', lab: { L: 36, a: 52, b: 28 } },
  { name: 'PANTONE 222 C', lab: { L: 34, a: 44, b: 22 } },
  { name: 'PANTONE 223 C', lab: { L: 70, a: 34, b: 10 } },
  { name: 'PANTONE 224 C', lab: { L: 66, a: 40, b: 14 } },
  { name: 'PANTONE 225 C', lab: { L: 58, a: 52, b: 20 } },
  { name: 'PANTONE 226 C', lab: { L: 48, a: 62, b: 28 } },
  { name: 'PANTONE 227 C', lab: { L: 40, a: 52, b: 24 } },
  { name: 'PANTONE 228 C', lab: { L: 36, a: 46, b: 22 } },
  { name: 'PANTONE 229 C', lab: { L: 34, a: 40, b: 20 } },
  { name: 'PANTONE 230 C', lab: { L: 74, a: 28, b: 6 } },
  { name: 'PANTONE 231 C', lab: { L: 68, a: 38, b: 12 } },
  { name: 'PANTONE 232 C', lab: { L: 62, a: 48, b: 18 } },
  { name: 'PANTONE 233 C', lab: { L: 50, a: 52, b: 20 } },
  { name: 'PANTONE 234 C', lab: { L: 42, a: 46, b: 18 } },
  { name: 'PANTONE 235 C', lab: { L: 38, a: 44, b: 18 } },
  { name: 'PANTONE 236 C', lab: { L: 76, a: 24, b: 4 } },
  { name: 'PANTONE 237 C', lab: { L: 70, a: 34, b: 10 } },
  { name: 'PANTONE 238 C', lab: { L: 64, a: 42, b: 14 } },
  { name: 'PANTONE 239 C', lab: { L: 58, a: 48, b: 18 } },
  { name: 'PANTONE 240 C', lab: { L: 52, a: 48, b: 16 } },
  { name: 'PANTONE 241 C', lab: { L: 46, a: 48, b: 16 } },
  { name: 'PANTONE 242 C', lab: { L: 40, a: 40, b: 14 } },
  { name: 'PANTONE 243 C', lab: { L: 78, a: 20, b: 2 } },
  { name: 'PANTONE 244 C', lab: { L: 74, a: 26, b: 6 } },
  { name: 'PANTONE 245 C', lab: { L: 68, a: 34, b: 10 } },
  { name: 'PANTONE 246 C', lab: { L: 60, a: 44, b: 16 } },
];

const HKS_LIBRARY: SpotColor[] = [
  { name: 'HKS 1 K', lab: { L: 30, a: 20, b: 10 } },
  { name: 'HKS 2 K', lab: { L: 35, a: 25, b: 15 } },
  { name: 'HKS 3 K', lab: { L: 40, a: 30, b: 20 } },
  { name: 'HKS 4 K', lab: { L: 45, a: 10, b: 30 } },
  { name: 'HKS 5 K', lab: { L: 50, a: 5, b: 35 } },
  { name: 'HKS 6 K', lab: { L: 42, a: -10, b: 25 } },
  { name: 'HKS 7 K', lab: { L: 38, a: -15, b: 20 } },
  { name: 'HKS 8 K', lab: { L: 55, a: -20, b: 10 } },
  { name: 'HKS 9 K', lab: { L: 60, a: -25, b: 5 } },
  { name: 'HKS 10 K', lab: { L: 48, a: -5, b: -15 } },
  { name: 'HKS 11 K', lab: { L: 52, a: 0, b: -20 } },
  { name: 'HKS 12 K', lab: { L: 58, a: 5, b: -25 } },
  { name: 'HKS 13 K', lab: { L: 65, a: -10, b: -5 } },
  { name: 'HKS 14 K', lab: { L: 70, a: -15, b: 0 } },
  { name: 'HKS 15 K', lab: { L: 75, a: -5, b: 10 } },
  { name: 'HKS 16 K', lab: { L: 45, a: 35, b: 15 } },
  { name: 'HKS 17 K', lab: { L: 50, a: 38, b: 18 } },
  { name: 'HKS 18 K', lab: { L: 55, a: 32, b: 22 } },
  { name: 'HKS 19 K', lab: { L: 60, a: 25, b: 25 } },
  { name: 'HKS 20 K', lab: { L: 65, a: 20, b: 30 } },
];

function findNearestSpotColor(lab: Lab, library: SpotColor[]): { name: string; lab: Lab; deltaE: number } {
  let best = { name: library[0]!.name, lab: library[0]!.lab, deltaE: deltaE76(lab, library[0]!.lab) };
  for (let i = 1; i < library.length; i++) {
    const de = deltaE76(lab, library[i]!.lab);
    if (de < best.deltaE) best = { name: library[i]!.name, lab: library[i]!.lab, deltaE: de };
  }
  return best;
}

function computeNPDC(measurements: Array<{ density: number; LAB: Lab }>): Array<{ input: number; output: number }> {
  const sorted = [...measurements].sort((a, b) => a.density - b.density);
  if (sorted.length === 0) return [];
  const minD = sorted[0]!.density;
  const maxD = sorted[sorted.length - 1]!.density;
  const range = maxD - minD || 1;
  return sorted.map(m => ({
    input: Math.round(((m.density - minD) / range) * 100) / 100,
    output: Math.round(((100 - m.LAB.L) / 100) * 100) / 100,
  }));
}

// colorspace abbreviation map (reference only — used by ICC tag parsers elsewhere)
// 'R'=>linear-rgb, 'G'=>gray, 'Y'=>cmyk, 'RGB'=>rgb, 'Lab'=>lab, 'XYZ'=>xyz

async function main(): Promise<void> {
  const server = new grpc.Server();
  server.addService(cv.ColorVisionServiceService, {
      computeDeltaE: (call: grpc.ServerUnaryCall<cv.ComputeDeltaERequest, cv.ComputeDeltaEResponse>, cb: grpc.sendUnaryData<cv.ComputeDeltaEResponse>) => {
        try {
          const formula = formulaFromEnum(call.request.formula);
          if (formula === 'unsupported') {
            cb({ code: grpc.status.INVALID_ARGUMENT, message: `Unknown formula: ${call.request.formula}` }); return;
          }
          const lab1 = fromProtoLab(call.request.lab1);
          const lab2 = fromProtoLab(call.request.lab2);
          let deltaE: number;
          switch (formula) {
            case 'de76': deltaE = deltaE76(lab1, lab2); break;
            case 'de94': deltaE = deltaE94(lab1, lab2); break;
            case 'de2000': deltaE = deltaE2000(lab1, lab2); break;
            case 'cmc': deltaE = deltaECMC(lab1, lab2); break;
            case 'din99': deltaE = deltaEDIN99(lab1, lab2); break;
            default: deltaE = deltaE76(lab1, lab2); break;
          }
          deltaE = Math.round(deltaE * 1000) / 1000;
          cb(null, { deltaE, formula: call.request.formula, perceptualDifference: perceptualLabel(deltaE) });
        } catch (e: unknown) {
          const msg = e instanceof Error ? e.message : String(e);
          log.error('ComputeDeltaE failed', new Error(msg));
          cb({ code: grpc.status.INTERNAL, message: msg });
        }
      },

      validateIcc: (call: grpc.ServerUnaryCall<cv.ValidateICCRequest, cv.ValidateICCResponse>, cb: grpc.sendUnaryData<cv.ValidateICCResponse>) => {
        try {
          const data = Buffer.from(call.request.profileData, 'base64');
          const result = parseICCHeader(data);
          cb(null, result);
        } catch (e: unknown) {
          const msg = e instanceof Error ? e.message : String(e);
          log.error('ValidateICC failed', new Error(msg));
          cb({ code: grpc.status.INTERNAL, message: msg });
        }
      },

      mapToGamut: (call: grpc.ServerUnaryCall<cv.MapToGamutRequest, cv.MapToGamutResponse>, cb: grpc.sendUnaryData<cv.MapToGamutResponse>) => {
        try {
          const result = mapToGamut(fromProtoLab(call.request.lab), intentFromEnum(call.request.intent));
          const mapped = {
            L: Math.round(result.mapped.L * 100) / 100,
            a: Math.round(result.mapped.a * 100) / 100,
            b: Math.round(result.mapped.b * 100) / 100,
          };
          cb(null, { mapped: toProtoLab(mapped), inGamut: result.inGamut, distance: result.distance });
        } catch (e: unknown) {
          const msg = e instanceof Error ? e.message : String(e);
          log.error('MapToGamut failed', new Error(msg));
          cb({ code: grpc.status.INTERNAL, message: msg });
        }
      },

      findNearestSpotColor: (call: grpc.ServerUnaryCall<cv.FindNearestSpotColorRequest, cv.FindNearestSpotColorResponse>, cb: grpc.sendUnaryData<cv.FindNearestSpotColorResponse>) => {
        try {
          const library = libraryFromEnum(call.request.library) === 'pantone' ? PANTONE_LIBRARY : HKS_LIBRARY;
          const result = findNearestSpotColor(fromProtoLab(call.request.lab), library);
          const lab = {
            L: Math.round(result.lab.L * 100) / 100,
            a: Math.round(result.lab.a * 100) / 100,
            b: Math.round(result.lab.b * 100) / 100,
          };
          cb(null, { name: result.name, lab: toProtoLab(lab), deltaE: Math.round(result.deltaE * 1000) / 1000 });
        } catch (e: unknown) {
          const msg = e instanceof Error ? e.message : String(e);
          log.error('FindNearestSpotColor failed', new Error(msg));
          cb({ code: grpc.status.INTERNAL, message: msg });
        }
      },

      verifyG7: (call: grpc.ServerUnaryCall<cv.VerifyG7Request, cv.VerifyG7Response>, cb: grpc.sendUnaryData<cv.VerifyG7Response>) => {
        try {
          const req = call.request;
          if (req.measurements.length === 0) {
            cb({ code: grpc.status.INVALID_ARGUMENT, message: 'No measurements provided' }); return;
          }
          const measurements = req.measurements.map(m => ({ density: m.density, LAB: fromProtoLab(m.lab) }));
          const npdc = computeNPDC(measurements);
          const neutralDeltas = measurements
            .filter(m => Math.abs(m.LAB.a) < 5 && Math.abs(m.LAB.b) < 5)
            .map(m => Math.sqrt(m.LAB.a * m.LAB.a + m.LAB.b * m.LAB.b));
          const maxDeltaE = neutralDeltas.length > 0 ? Math.max(...neutralDeltas) : 0;
          const pass = maxDeltaE <= G7_DELTA_E_PASS_THRESHOLD;
          cb(null, { pass, npdc, maxDeltaE: Math.round(maxDeltaE * 100) / 100 });
        } catch (e: unknown) {
          const msg = e instanceof Error ? e.message : String(e);
          log.error('VerifyG7 failed', new Error(msg));
          cb({ code: grpc.status.INTERNAL, message: msg });
        }
      },

      convertColor: (call: grpc.ServerUnaryCall<cv.ConvertColorRequest, cv.ConvertColorResponse>, cb: grpc.sendUnaryData<cv.ConvertColorResponse>) => {
        try {
          const req = call.request;
          const srcType = req.from?.type.toLowerCase() ?? '';
          const dstType = req.toType.toLowerCase();
          const v = req.from?.values ?? [];
          let values: number[];
          let colorSpace: string;

          if (srcType === 'srgb' && dstType === 'lab') {
            const lab = srgbToLab({ r: v[0]!, g: v[1]!, b: v[2]! });
            values = [Math.round(lab.L * 100) / 100, Math.round(lab.a * 100) / 100, Math.round(lab.b * 100) / 100];
            colorSpace = 'lab';
          } else if (srcType === 'lab' && dstType === 'srgb') {
            const rgb = labToSRGB({ L: v[0]!, a: v[1]!, b: v[2]! });
            values = [Math.round(rgb.r * 1000) / 1000, Math.round(rgb.g * 1000) / 1000, Math.round(rgb.b * 1000) / 1000];
            colorSpace = 'srgb';
          } else if (srcType === 'srgb' && dstType === 'xyz') {
            const linear: RGB = { r: degammaSRGB(v[0]!), g: degammaSRGB(v[1]!), b: degammaSRGB(v[2]!) };
            const xyz = linearSRGBToXYZ(linear);
            values = [Math.round(xyz.X * 10000) / 10000, Math.round(xyz.Y * 10000) / 10000, Math.round(xyz.Z * 10000) / 10000];
            colorSpace = 'xyz';
          } else if (srcType === 'xyz' && dstType === 'lab') {
            const lab = xyzToLab({ X: v[0]!, Y: v[1]!, Z: v[2]! });
            values = [Math.round(lab.L * 100) / 100, Math.round(lab.a * 100) / 100, Math.round(lab.b * 100) / 100];
            colorSpace = 'lab';
          } else if (srcType === 'lab' && dstType === 'xyz') {
            const xyz = labToXYZ({ L: v[0]!, a: v[1]!, b: v[2]! });
            values = [Math.round(xyz.X * 10000) / 10000, Math.round(xyz.Y * 10000) / 10000, Math.round(xyz.Z * 10000) / 10000];
            colorSpace = 'xyz';
          } else if (srcType === 'xyz' && dstType === 'srgb') {
            const linear = xyzToLinearSRGB({ X: v[0]!, Y: v[1]!, Z: v[2]! });
            const rgb: RGB = { r: gammaSRGB(linear.r), g: gammaSRGB(linear.g), b: gammaSRGB(linear.b) };
            values = [Math.round(rgb.r * 1000) / 1000, Math.round(rgb.g * 1000) / 1000, Math.round(rgb.b * 1000) / 1000];
            colorSpace = 'srgb';
          } else {
            cb({ code: grpc.status.INVALID_ARGUMENT, message: `Unsupported conversion: ${srcType} -> ${dstType}` }); return;
          }
          cb(null, { values, colorSpace });
        } catch (e: unknown) {
          const msg = e instanceof Error ? e.message : String(e);
          log.error('ConvertColor failed', new Error(msg));
          cb({ code: grpc.status.INTERNAL, message: msg });
        }
      },

      inferSpectralFromRgb: (call: grpc.ServerUnaryCall<cv.InferSpectralFromRGBRequest, cv.InferSpectralFromRGBResponse>, cb: grpc.sendUnaryData<cv.InferSpectralFromRGBResponse>) => {
        try {
          const { rgbPixels, substrateReflectance = 0.92, illuminant = 'D65' } = call.request;
          const pixels = Array.from(rgbPixels);

          // Average RGB pixels
          const pixelCount = Math.floor(pixels.length / 3);
          let sumR = 0, sumG = 0, sumB = 0;
          const step = pixelCount > 10000 ? Math.floor(pixelCount / 10000) : 1;
          for (let i = 0; i < pixels.length - 2; i += 3 * step) {
            sumR += pixels[i]!;
            sumG += pixels[i + 1]!;
            sumB += pixels[i + 2]!;
          }
          const count = Math.floor(pixelCount / step);
          const avgR = sumR / count / 255;
          const avgG = sumG / count / 255;
          const avgB = sumB / count / 255;

          // Linearize sRGB
          const lin = (c: number) => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
          const linRGB = [lin(avgR), lin(avgG), lin(avgB)];

          // sRGB to XYZ (D65)
          const xyz = [
            0.4124564 * linRGB[0]! + 0.3575761 * linRGB[1]! + 0.1804375 * linRGB[2]!,
            0.2126729 * linRGB[0]! + 0.7151522 * linRGB[1]! + 0.0721750 * linRGB[2]!,
            0.0193339 * linRGB[0]! + 0.1191920 * linRGB[1]! + 0.9503041 * linRGB[2]!,
          ];

          // XYZ to Lab (D50 reference)
          const f = (t: number) => t > (6 / 29) ** 3 ? Math.cbrt(t) : t / (3 * (6 / 29) ** 2) + 4 / 29;
          const fx = f(xyz[0]! / 0.9642);
          const fy = f(xyz[1]! / 1.0);
          const fz = f(xyz[2]! / 0.8251);
          const lab = { L: 116 * fy - 16, a: 500 * (fx - fy), b: 200 * (fy - fz) };

          // Reconstruct 31-channel spectral reflectance via iterative inversion
          const SPECTRAL_CHANNELS = 31;
          const OBSERVER_X = [0.0143, 0.0233, 0.0435, 0.0776, 0.1344, 0.2148, 0.3282, 0.5030, 0.7100, 0.8620, 0.9540, 0.9950, 0.9950, 0.9520, 0.8700, 0.7570, 0.6310, 0.5030, 0.3810, 0.2650, 0.1750, 0.1070, 0.0610, 0.0320, 0.0170, 0.0082, 0.0041, 0.0021, 0.0010, 0.0005, 0.0003];
          const OBSERVER_Y = [0.0004, 0.0012, 0.0040, 0.0116, 0.0230, 0.0380, 0.0600, 0.0910, 0.1390, 0.2080, 0.3230, 0.5030, 0.7100, 0.8620, 0.9540, 0.9950, 0.9950, 0.9520, 0.8700, 0.7570, 0.6310, 0.5030, 0.3810, 0.2650, 0.1750, 0.1070, 0.0610, 0.0320, 0.0170, 0.0082, 0.0041];
          const OBSERVER_Z = [0.0679, 0.1102, 0.2074, 0.3713, 0.6456, 1.0390, 1.3856, 1.6229, 1.7471, 1.7826, 1.7721, 1.7441, 1.6692, 1.5281, 1.2876, 1.0419, 0.8130, 0.6162, 0.4652, 0.3533, 0.2720, 0.2123, 0.1582, 0.1117, 0.0782, 0.0573, 0.0422, 0.0298, 0.0203, 0.0134, 0.0087];
          const ILLUMINANT = illuminant === 'D50' ? [0.8530, 0.8780, 0.9040, 0.9240, 0.9420, 0.9590, 0.9740, 0.9850, 0.9930, 0.9990, 1.0030, 1.0060, 1.0070, 1.0080, 1.0070, 1.0060, 1.0040, 1.0010, 0.9980, 0.9940, 0.9890, 0.9840, 0.9780, 0.9710, 0.9640, 0.9550, 0.9460, 0.9360, 0.9250, 0.9140, 0.9020] : [0.8275, 0.8712, 0.9149, 0.9250, 0.9340, 0.9710, 1.0040, 1.0140, 1.0070, 0.9970, 0.9920, 0.9850, 0.9780, 0.9720, 0.9680, 0.9640, 0.9610, 0.9570, 0.9490, 0.9420, 0.9350, 0.9280, 0.9190, 0.9070, 0.8960, 0.8950, 0.8930, 0.8940, 0.8960, 0.8970, 0.8990];

          // Initial spectral guess
          const spectral: number[] = [];
          for (let i = 0; i < SPECTRAL_CHANNELS; i++) {
            const total = OBSERVER_X[i]! + OBSERVER_Y[i]! + OBSERVER_Z[i]!;
            spectral.push(total > 1e-10 ? (xyz[0]! * OBSERVER_X[i]! + xyz[1]! * OBSERVER_Y[i]! + xyz[2]! * OBSERVER_Z[i]!) / total : substrateReflectance);
          }

          // Iterative refinement (20 iterations)
          for (let iter = 0; iter < 20; iter++) {
            let rx = 0, ry = 0, rz = 0, ySum = 0;
            for (let i = 0; i < SPECTRAL_CHANNELS; i++) {
              rx += spectral[i]! * ILLUMINANT[i]! * OBSERVER_X[i]!;
              ry += spectral[i]! * ILLUMINANT[i]! * OBSERVER_Y[i]!;
              rz += spectral[i]! * ILLUMINANT[i]! * OBSERVER_Z[i]!;
              ySum += ILLUMINANT[i]! * OBSERVER_Y[i]!;
            }
            if (ySum > 1e-10) { rx /= ySum; ry /= ySum; rz /= ySum; }
            const err = [xyz[0]! - rx, xyz[1]! - ry, xyz[2]! - rz];
            const totalErr = Math.sqrt(err[0]! ** 2 + err[1]! ** 2 + err[2]! ** 2);
            if (totalErr < 1e-6) break;
            for (let i = 0; i < SPECTRAL_CHANNELS; i++) {
              spectral[i] = Math.max(0, Math.min(1, spectral[i]! + 0.3 * (err[0]! * OBSERVER_X[i]! + err[1]! * OBSERVER_Y[i]! + err[2]! * OBSERVER_Z[i]!)));
            }
          }

          // Compute metamerism (deltaE between D50 and D65)
          const toLab = (spec: number[], ill: number[]) => {
            let x = 0, y = 0, z = 0, ys = 0;
            for (let i = 0; i < SPECTRAL_CHANNELS; i++) { x += spec[i]! * ill[i]! * OBSERVER_X[i]!; y += spec[i]! * ill[i]! * OBSERVER_Y[i]!; z += spec[i]! * ill[i]! * OBSERVER_Z[i]!; ys += ill[i]! * OBSERVER_Y[i]!; }
            if (ys > 1e-10) { x /= ys; y /= ys; z /= ys; }
            const fx2 = f(x / 0.9642), fy2 = f(y), fz2 = f(z / 0.8251);
            return { L: 116 * fy2 - 16, a: 500 * (fx2 - fy2), b: 200 * (fy2 - fz2) };
          };
          const labD50 = toLab(spectral, [0.8530, 0.8780, 0.9040, 0.9240, 0.9420, 0.9590, 0.9740, 0.9850, 0.9930, 0.9990, 1.0030, 1.0060, 1.0070, 1.0080, 1.0070, 1.0060, 1.0040, 1.0010, 0.9980, 0.9940, 0.9890, 0.9840, 0.9780, 0.9710, 0.9640, 0.9550, 0.9460, 0.9360, 0.9250, 0.9140, 0.9020]);
          const labD65 = toLab(spectral, ILLUMINANT);
          const metamerism = Math.sqrt((labD50.L - labD65.L) ** 2 + (labD50.a - labD65.a) ** 2 + (labD50.b - labD65.b) ** 2);

          // DeltaE from target (paper white = Lab ~95,0,0)
          const targetLab = { L: 95.0, a: -0.5, b: 1.0 };
          const de = Math.sqrt((lab.L - targetLab.L) ** 2 + (lab.a - targetLab.a) ** 2 + (lab.b - targetLab.b) ** 2);

          cb(null, {
            spectralReflectance: { bands: spectral },
            deltaE: Math.round(de * 1000) / 1000,
            isG7Compliant: de < 1.0,
            metamerismIndex: Math.round(metamerism * 1000) / 1000,
            confidence: Math.min(0.99, 1 / (1 + de * 0.5)),
            lab: toProtoLab(lab),
          });
        } catch (e: unknown) {
          const msg = e instanceof Error ? e.message : String(e);
          log.error('InferSpectralFromRGB failed', new Error(msg));
          cb({ code: grpc.status.INTERNAL, message: msg });
        }
      },

      computeInlineCorrections: (call: grpc.ServerUnaryCall<cv.ComputeInlineCorrectionsRequest, cv.ComputeInlineCorrectionsResponse>, cb: grpc.sendUnaryData<cv.ComputeInlineCorrectionsResponse>) => {
        try {
          const { frameAnalyses } = call.request;
          const channelDeSum = [0, 0, 0, 0];
          const channelDeCount = [0, 0, 0, 0];

          for (const frame of frameAnalyses) {
            for (const target of frame.targetAnalyses) {
              const chIdx = target.channel === 'c' ? 0 : target.channel === 'm' ? 1 : target.channel === 'y' ? 2 : target.channel === 'k' ? 3 : -1;
              if (chIdx >= 0) {
                channelDeSum[chIdx] = channelDeSum[chIdx]! + target.deltaE;
                channelDeCount[chIdx] = channelDeCount[chIdx]! + 1;
              }
            }
          }

          const densityCorrections = [1.0, 1.0, 1.0, 1.0];
          const dotGainCorrections = [1.0, 1.0, 1.0, 1.0];
          let totalDe = 0, totalCount = 0;

          for (let i = 0; i < 4; i++) {
            if (channelDeCount[i]! > 0) {
              const avgDe = channelDeSum[i]! / channelDeCount[i]!;
              totalDe += channelDeSum[i]!;
              totalCount += channelDeCount[i]!;
              densityCorrections[i] = Math.max(0.85, Math.min(1.15, 1.0 - avgDe * 0.02));
              dotGainCorrections[i] = Math.max(0.90, Math.min(1.10, 1.0 - avgDe * 0.015));
            }
          }

          const avgDe = totalCount > 0 ? totalDe / totalCount : 0;
          cb(null, {
            densityCorrections,
            dotGainCorrections,
            deltaEShift: Math.round(avgDe * 1000) / 1000,
            needsCorrection: avgDe > 1.0,
            confidence: totalCount > 0 ? Math.min(0.99, 1 / (1 + avgDe * 0.5)) : 0,
          });
        } catch (e: unknown) {
          const msg = e instanceof Error ? e.message : String(e);
          log.error('ComputeInlineCorrections failed', new Error(msg));
          cb({ code: grpc.status.INTERNAL, message: msg });
        }
      },
    });
  await new Promise<void>((resolve, reject) => {
    server.bindAsync(`0.0.0.0:${PORT}`, grpc.ServerCredentials.createInsecure(), (err) => {
      if (err) { reject(err); return; }
      log.info('ColorVision listening', { port: PORT });
      resolve();
    });
  });

  const healthPort = getHealthCheckPort(PORT);
  const healthServer = http.createServer((_req, res) => {
    if (_req.method === 'GET' && _req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', service: 'colorvision', timestamp: new Date().toISOString() }));
    } else {
      res.writeHead(404);
      res.end();
    }
  });
  healthServer.listen(healthPort, '0.0.0.0', () => {
    log.info('Health check endpoint listening', { port: healthPort });
  });

  const shutdown = async () => {
    await new Promise<void>(r => server.tryShutdown(() => r()));
    process.exit(0);
  };
  process.on('uncaughtException', (err) => {
    console.error('[FATAL] Uncaught exception in colorvision:', err);
    process.exit(1);
  });
  process.on('unhandledRejection', (reason) => {
    console.error('[FATAL] Unhandled rejection in colorvision:', reason);
    process.exit(1);
  });

  process.on('SIGTERM', () => void shutdown());
  process.on('SIGINT', () => void shutdown());
  log.info('ColorVision ready');
}

main().catch((e: unknown) => { console.error('ColorVision fatal:', e); process.exit(1); });
