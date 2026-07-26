import type { JSX } from 'react';

export type WorkspaceId =
  | 'rip'
  | 'uv-flatbed'
  | 'dtf'
  | 'eco-solvent'
  | 'sublimation'
  | 'latex'
  | 'aqueous'
  | 'hard-solvent'
  | 'dtg';

export interface WorkspaceDefinition {
  id: WorkspaceId;
  name: string;
  desc: string;
  color: string;
  icon: JSX.Element;
}

const ICON_SIZE = { width: 20, height: 20 };

export const WORKSPACES: WorkspaceDefinition[] = [
  {
    id: 'uv-flatbed',
    name: 'UV Flatbed',
    desc: 'Bed size overlays, spot varnish / gloss layers, white undercoat stacks',
    color: '#6C5CE7',
    icon: (
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" {...ICON_SIZE}>
        <circle cx="10" cy="10" r="7" />
        <path d="M10 3v3M10 14v3M3 10h3M14 10h3" />
        <circle cx="10" cy="10" r="2" fill="currentColor" stroke="none" />
      </svg>
    ),
  },
  {
    id: 'dtf',
    name: 'DTF',
    desc: 'Auto-mirror, white ink choke/spread, gang sheet packing',
    color: '#075E54',
    icon: (
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" {...ICON_SIZE}>
        <rect x="3" y="2" width="14" height="16" rx="2" />
        <path d="M3 8h14" />
        <path d="M8 8v6" />
        <path d="M12 8v6" />
        <path d="M5 14l10-4" />
      </svg>
    ),
  },
  {
    id: 'eco-solvent',
    name: 'Eco-Solvent',
    desc: 'Multi-panel banner seam overlaps, grommet positioning, media roll feeds',
    color: '#00B894',
    icon: (
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" {...ICON_SIZE}>
        <rect x="2" y="4" width="16" height="12" rx="2" />
        <path d="M2 8h16" />
        <path d="M6 12h8" />
      </svg>
    ),
  },
  {
    id: 'sublimation',
    name: 'Sublimation',
    desc: 'Profile color matching, auto-flip paper transfer controls',
    color: '#E17055',
    icon: (
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" {...ICON_SIZE}>
        <path d="M4 4h12v12H4z" />
        <path d="M4 4l6 6-6 6" />
        <path d="M16 4l-6 6 6 6" />
      </svg>
    ),
  },
  {
    id: 'latex',
    name: 'Latex',
    desc: 'High-heat curing profile overrides, double-sided print alignment',
    color: '#0984E3',
    icon: (
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" {...ICON_SIZE}>
        <path d="M10 3v14" />
        <path d="M6 7c0-2 4-4 4-4s4 2 4 4-4 4-4 4-4-2-4-4z" />
        <path d="M6 13c0 2 4 4 4 4s4-2 4-4-4-4-4-4-4 2-4 4z" />
      </svg>
    ),
  },
  {
    id: 'aqueous',
    name: 'Aqueous',
    desc: 'Fine art photo dithering, precision paper roll cut-offs',
    color: '#74B9FF',
    icon: (
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" {...ICON_SIZE}>
        <path d="M10 3a5 5 0 0 1 5 5c0 3-5 8-5 8S5 11 5 8a5 5 0 0 1 5-5z" />
      </svg>
    ),
  },
  {
    id: 'hard-solvent',
    name: 'Hard Solvent',
    desc: 'Heavy-duty solvent banners, vehicle wraps, outdoor durability profiles',
    color: '#D63031',
    icon: (
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" {...ICON_SIZE}>
        <rect x="3" y="3" width="14" height="14" rx="2" />
        <path d="M3 9h14" />
        <path d="M9 3v14" />
        <circle cx="6" cy="6" r="1" fill="currentColor" stroke="none" />
        <circle cx="14" cy="14" r="1" fill="currentColor" stroke="none" />
      </svg>
    ),
  },
  {
    id: 'dtg',
    name: 'DTG',
    desc: 'Platen bounds, garment color background masking, pretreat white layer density',
    color: '#A29BFE',
    icon: (
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" {...ICON_SIZE}>
        <path d="M6 3h8l2 4H4l2-4z" />
        <rect x="4" y="7" width="12" height="10" rx="1" />
        <path d="M8 7v-2M12 7v-2" />
      </svg>
    ),
  },
];
