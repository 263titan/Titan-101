export type ProfileColorSpace = 'CMYK' | 'RGB';

export interface ColorProfileDef {
  id: string;
  name: string;
  description: string;
  renderingIntent: string;
  colorSpace: ProfileColorSpace;
  swatch: string;
}

export const COLOR_PROFILES: ColorProfileDef[] = [
  {
    id: 'iso-coated-v2',
    name: 'ISOcoated v2 (FOGRA39)',
    description: 'European coated offset reference, CMYK',
    renderingIntent: 'relative',
    colorSpace: 'CMYK',
    swatch: '#C0392B',
  },
  {
    id: 'gracol-2006',
    name: 'GRACoL 2006',
    description: 'North American coated, sheet-fed SWOP reference',
    renderingIntent: 'relative',
    colorSpace: 'CMYK',
    swatch: '#8E44AD',
  },
  {
    id: 'swop-2006',
    name: 'SWOP 2006 v3',
    description: 'Publication gravure / web offset press profile',
    renderingIntent: 'relative',
    colorSpace: 'CMYK',
    swatch: '#D35400',
  },
  {
    id: 'ps-uncoated',
    name: 'PSO Uncoated v3 (FOGRA52)',
    description: 'Uncoated stock, high ink-load tolerance',
    renderingIntent: 'relative',
    colorSpace: 'CMYK',
    swatch: '#B8860B',
  },
  {
    id: 'adosber1998',
    name: 'AdobeRGB (1998)',
    description: 'Wide-gamut working space for photo workflows',
    renderingIntent: 'perceptual',
    colorSpace: 'RGB',
    swatch: '#16A085',
  },
  {
    id: 'srgb',
    name: 'sRGB IEC61966-2.1',
    description: 'Standard display space, soft-proof fallback',
    renderingIntent: 'perceptual',
    colorSpace: 'RGB',
    swatch: '#2980B9',
  },
];

export const RESOLUTION_PRESETS = [360, 720, 1080, 1440, 2880];

export const DEFAULT_COLOR_PROFILE: ColorProfileDef = {
  id: 'iso-coated-v2',
  name: 'ISOcoated v2 (FOGRA39)',
  description: 'European coated offset reference, CMYK',
  renderingIntent: 'relative',
  colorSpace: 'CMYK',
  swatch: '#C0392B',
};

export function mmToPx(mm: number, dpi: number): number {
  return Math.round((mm / 25.4) * dpi);
}