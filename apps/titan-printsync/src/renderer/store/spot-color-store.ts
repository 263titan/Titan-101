// ─────────────────────────────────────────────────────────────────────────────
// Titan PrintSync — Spot Color Store
// Manages spot color libraries, white/varnish channels, and per-job assignments.
// ─────────────────────────────────────────────────────────────────────────────

import { create } from 'zustand';
import type { SpotColor, SpotChannel, SpotColorType, SpotChannelType } from '../../shared/types.js';

// ── Built-in Pantone CMYK library (representative subset) ────────────────────

const PANTONE_CMYK: SpotColor[] = [
  { colorId: 'p-c', name: 'PANTONE Process Cyan', type: 'pantone', code: 'C', c: 100, m: 0, y: 0, k: 0, l: 62, a: -30, b: -52, category: 'Process', library: 'PANTONE CMYK' },
  { colorId: 'p-m', name: 'PANTONE Process Magenta', type: 'pantone', code: 'M', c: 0, m: 100, y: 0, k: 0, l: 48, a: 75, b: -6, category: 'Process', library: 'PANTONE CMYK' },
  { colorId: 'p-y', name: 'PANTONE Process Yellow', type: 'pantone', code: 'Y', c: 0, m: 0, y: 100, k: 0, l: 89, a: -5, b: 90, category: 'Process', library: 'PANTONE CMYK' },
  { colorId: 'p-k', name: 'PANTONE Process Black', type: 'pantone', code: 'K', c: 0, m: 0, y: 0, k: 100, l: 16, a: 0, b: 0, category: 'Process', library: 'PANTONE CMYK' },
  { colorId: 'p-185', name: 'PANTONE 185 C', type: 'pantone', code: '185 C', c: 0, m: 90, y: 80, k: 0, l: 50, a: 62, b: 42, category: 'Red', library: 'PANTONE Solid Coated' },
  { colorId: 'p-286', name: 'PANTONE 286 C', type: 'pantone', code: '286 C', c: 100, m: 68, y: 0, k: 2, l: 35, a: 10, b: -65, category: 'Blue', library: 'PANTONE Solid Coated' },
  { colorId: 'p-348', name: 'PANTONE 348 C', type: 'pantone', code: '348 C', c: 100, m: 0, y: 40, k: 25, l: 42, a: -48, b: 30, category: 'Green', library: 'PANTONE Solid Coated' },
  { colorId: 'p-116', name: 'PANTONE 116 C', type: 'pantone', code: '116 C', c: 0, m: 35, y: 95, k: 0, l: 76, a: 12, b: 72, category: 'Yellow', library: 'PANTONE Solid Coated' },
  { colorId: 'p-2685', name: 'PANTONE 2685 C', type: 'pantone', code: '2685 C', c: 70, m: 100, y: 0, k: 0, l: 28, a: 35, b: -58, category: 'Purple', library: 'PANTONE Solid Coated' },
  { colorId: 'p-485', name: 'PANTONE 485 C', type: 'pantone', code: '485 C', c: 0, m: 95, y: 100, k: 0, l: 46, a: 58, b: 48, category: 'Red', library: 'PANTONE Solid Coated' },
  { colorId: 'p-7739', name: 'PANTONE 7739 C', type: 'pantone', code: '7739 C', c: 60, m: 0, y: 30, k: 10, l: 56, a: -38, b: 12, category: 'Teal', library: 'PANTONE Solid Coated' },
  { colorId: 'p-7548', name: 'PANTONE 7548 C', type: 'pantone', code: '7548 C', c: 0, m: 10, y: 100, k: 0, l: 84, a: 2, b: 88, category: 'Yellow', library: 'PANTONE Solid Coated' },
];

interface SpotColorState {
  libraries: Record<string, SpotColor[]>;
  customColors: SpotColor[];
  channels: SpotChannel[];
  selectedColorId: string | null;
  activeLibrary: string;

  addCustomColor: (color: SpotColor) => void;
  removeCustomColor: (colorId: string) => void;
  selectColor: (colorId: string | null) => void;
  setActiveLibrary: (library: string) => void;

  addChannel: (channel: SpotChannel) => void;
  removeChannel: (channelId: string) => void;
  updateChannel: (channelId: string, patch: Partial<SpotChannel>) => void;
  toggleChannel: (channelId: string) => void;
  getEnabledChannels: () => SpotChannel[];
  getChannelForType: (type: SpotChannelType) => SpotChannel | undefined;
}

const api = typeof window !== 'undefined' ? window.titanPrintsync : undefined;

export const useSpotColorStore = create<SpotColorState>((set, get) => ({
  libraries: {
    'PANTONE CMYK': PANTONE_CMYK.filter((c) => c.library === 'PANTONE CMYK'),
    'PANTONE Solid Coated': PANTONE_CMYK.filter((c) => c.library === 'PANTONE Solid Coated'),
  },
  customColors: [],
  channels: [
    { channelId: 'ch-cyan', name: 'Cyan', type: 'process', density: 1.0, overprint: false, screeningFrequency: 175, screeningAngle: 15, enabled: true },
    { channelId: 'ch-magenta', name: 'Magenta', type: 'process', density: 1.0, overprint: false, screeningFrequency: 175, screeningAngle: 75, enabled: true },
    { channelId: 'ch-yellow', name: 'Yellow', type: 'process', density: 1.0, overprint: false, screeningFrequency: 175, screeningAngle: 0, enabled: true },
    { channelId: 'ch-black', name: 'Black', type: 'process', density: 1.0, overprint: false, screeningFrequency: 175, screeningAngle: 45, enabled: true },
    { channelId: 'ch-white', name: 'White', type: 'white', density: 1.0, overprint: true, screeningFrequency: 175, screeningAngle: 45, enabled: false },
    { channelId: 'ch-varnish', name: 'Gloss Varnish', type: 'varnish', density: 1.2, overprint: false, screeningFrequency: 175, screeningAngle: 75, enabled: false },
  ],
  selectedColorId: null,
  activeLibrary: 'PANTONE Solid Coated',

  addCustomColor: (color) => set((s) => ({ customColors: [...s.customColors, color] })),
  removeCustomColor: (colorId) => set((s) => ({ customColors: s.customColors.filter((c) => c.colorId !== colorId) })),
  selectColor: (colorId) => set({ selectedColorId: colorId }),
  setActiveLibrary: (library) => set({ activeLibrary: library }),

  addChannel: (channel) => {
    set((s) => ({ channels: [...s.channels, channel] }));
    api?.spotchannel.save(get().channels as unknown as Record<string, unknown>[]).catch(() => {});
  },
  removeChannel: (channelId) => {
    set((s) => ({ channels: s.channels.filter((c) => c.channelId !== channelId) }));
    api?.spotchannel.save(get().channels as unknown as Record<string, unknown>[]).catch(() => {});
  },
  updateChannel: (channelId, patch) => {
    set((s) => ({
      channels: s.channels.map((c) => (c.channelId === channelId ? { ...c, ...patch } : c)),
    }));
    api?.spotchannel.update({ channelId, patch }).catch(() => {});
  },
  toggleChannel: (channelId) => {
    set((s) => ({
      channels: s.channels.map((c) => (c.channelId === channelId ? { ...c, enabled: !c.enabled } : c)),
    }));
    const ch = get().channels.find((c) => c.channelId === channelId);
    if (ch) api?.spotchannel.update({ channelId, patch: { enabled: ch.enabled } }).catch(() => {});
  },
  getEnabledChannels: () => get().channels.filter((c) => c.enabled),
  getChannelForType: (type) => get().channels.find((c) => c.type === type),
}));
