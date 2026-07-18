// ─────────────────────────────────────────────────────────────────────────────
// Titan FontSync — Zustand Store
// ─────────────────────────────────────────────────────────────────────────────
import { create } from 'zustand';

// ── Types ────────────────────────────────────────────────────────────────────
export interface FontMeta {
  family: string;
  style: string;
  weight: number;
  format: string;
  filePath: string;
  checksum: string;
}

export interface ActiveFont {
  activationId: string;
  fontPath: string;
  activatedAt: string;
}

export interface MissingFont {
  family: string;
  style: string;
  weight: number;
  substitutes: Array<{ family: string; style: string; weight: number; filePath: string }>;
  sourceJob: string;
}

export type SyncStatus = 'idle' | 'syncing' | 'error';

// ── Store ────────────────────────────────────────────────────────────────────
interface FontSyncState {
  // Library
  fonts: FontMeta[];
  activeFonts: ActiveFont[];
  missingFonts: MissingFont[];
  selectedFont: FontMeta | null;

  // Sync
  syncEnabled: boolean;
  lastSyncAt: string | null;
  syncStatus: SyncStatus;
  syncError: string | null;

  // UI
  searchQuery: string;
  filterFormat: string | null;
  currentView: 'library' | 'active' | 'missing' | 'sync';
  isScanning: boolean;
  systemInfo: { version: string; platform: string; arch: string } | null;

  // Actions
  setFonts: (fonts: FontMeta[]) => void;
  setActiveFonts: (fonts: ActiveFont[]) => void;
  setMissingFonts: (fonts: MissingFont[]) => void;
  setSelectedFont: (font: FontMeta | null) => void;
  setSearchQuery: (query: string) => void;
  setFilterFormat: (format: string | null) => void;
  setCurrentView: (view: FontSyncState['currentView']) => void;
  setIsScanning: (scanning: boolean) => void;
  setSystemInfo: (info: { version: string; platform: string; arch: string }) => void;
  setSyncStatus: (status: SyncStatus, error?: string | null) => void;
  setSyncEnabled: (enabled: boolean) => void;
  setLastSyncAt: (at: string | null) => void;

  // Computed
  filteredFonts: () => FontMeta[];
}

export const useFontSyncStore = create<FontSyncState>((set, get) => ({
  fonts: [],
  activeFonts: [],
  missingFonts: [],
  selectedFont: null,
  syncEnabled: false,
  lastSyncAt: null,
  syncStatus: 'idle',
  syncError: null,
  searchQuery: '',
  filterFormat: null,
  currentView: 'library',
  isScanning: false,
  systemInfo: null,

  setFonts: (fonts) => set({ fonts }),
  setActiveFonts: (activeFonts) => set({ activeFonts }),
  setMissingFonts: (missingFonts) => set({ missingFonts }),
  setSelectedFont: (selectedFont) => set({ selectedFont }),
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setFilterFormat: (filterFormat) => set({ filterFormat }),
  setCurrentView: (currentView) => set({ currentView }),
  setIsScanning: (isScanning) => set({ isScanning }),
  setSystemInfo: (systemInfo) => set({ systemInfo }),
  setSyncStatus: (syncStatus, syncError = null) => set({ syncStatus, syncError }),
  setSyncEnabled: (syncEnabled) => set({ syncEnabled }),
  setLastSyncAt: (lastSyncAt) => set({ lastSyncAt }),

  filteredFonts: () => {
    const { fonts, searchQuery, filterFormat } = get();
    let filtered = fonts;

    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      filtered = filtered.filter(f =>
        f.family.toLowerCase().includes(q) ||
        f.style.toLowerCase().includes(q) ||
        f.filePath.toLowerCase().includes(q),
      );
    }

    if (filterFormat) {
      filtered = filtered.filter(f => f.format === filterFormat);
    }

    return filtered;
  },
}));
