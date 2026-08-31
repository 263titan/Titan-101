// @titan/common colorimetry — canonical, framework-free color science helpers.
//
// This is the single source of truth for color-difference math across the
// TypeScript workspace. Consumers should import from here (via the `@titan/common`
// barrel) instead of reproducing the formulas locally.

/** CIE L*a*b* color in D50-adapted space. */
export interface Lab {
  L: number;
  a: number;
  b: number;
}

/**
 * CIEDE2000 color difference between two Lab colors (Sharma/Wu/Dalal 2005).
 *
 * Faithful implementation including the zero-chroma guards:
 * when `C1p * C2p === 0` the hue-difference and mean-hue terms are handled
 * specially so neutral/achromatic samples (a* = b* = 0, or either chroma zero)
 * do not produce `NaN` or spurious hue contributions.
 */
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
