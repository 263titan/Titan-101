import { create } from 'zustand';
import type { FontInfo, FontFormat, FontReference, MissingFontReport, SubstituteMatch } from '@titan/common';

interface FontStore {
  fonts: FontInfo[];
  activatedFontIds: Set<string>;
  searchQuery: string;
  selectedFont: FontInfo | null;
  filterFormat: FontFormat | 'all';
  filterActivated: boolean | 'all';
  missingFonts: FontReference[];
  loading: boolean;
  substituteSuggestions: SubstituteMatch[];
  substituteTarget: string | null;

  loadFonts: () => Promise<void>;
  activateFont: (path: string) => Promise<void>;
  deactivateFont: (id: string) => Promise<void>;
  searchFonts: (query: string) => void;
  selectFont: (font: FontInfo | null) => void;
  setFilterFormat: (f: FontFormat | 'all') => void;
  setFilterActivated: (f: boolean | 'all') => void;
  findMissingFonts: (paths: string[]) => Promise<void>;
  suggestSubstitutes: (family: string) => Promise<void>;
  filteredFonts: () => FontInfo[];
}

export const useFontStore = create<FontStore>((set, get) => ({
  fonts: [],
  activatedFontIds: new Set<string>(),
  searchQuery: '',
  selectedFont: null,
  filterFormat: 'all',
  filterActivated: 'all',
  missingFonts: [],
  loading: false,
  substituteSuggestions: [],
  substituteTarget: null,

  loadFonts: async () => {
    set({ loading: true });
    try {
      const fonts = await window.titan.fonts.scan();
      const activatedFontIds = new Set(
        fonts.filter((f) => f.isActivated).map((f) => f.id),
      );
      set({ fonts, activatedFontIds, loading: false });
    } catch {
      set({ loading: false });
    }
  },

  activateFont: async (fontPath: string) => {
    try {
      await window.titan.fonts.activate(fontPath);
      set((state) => {
        const updatedFonts = state.fonts.map((f) =>
          f.filePath === fontPath ? { ...f, isActivated: true } : f,
        );
        const activatedFontIds = new Set(state.activatedFontIds);
        const activatedFont = updatedFonts.find((f) => f.filePath === fontPath);
        if (activatedFont) activatedFontIds.add(activatedFont.id);
        return { fonts: updatedFonts, activatedFontIds };
      });
    } catch {
    }
  },

  deactivateFont: async (id: string) => {
    try {
      await window.titan.fonts.deactivate(id);
      set((state) => {
        const updatedFonts = state.fonts.map((f) =>
          f.id === id ? { ...f, isActivated: false } : f,
        );
        const activatedFontIds = new Set(state.activatedFontIds);
        activatedFontIds.delete(id);
        return { fonts: updatedFonts, activatedFontIds };
      });
    } catch {
    }
  },

  searchFonts: (query: string) => {
    set({ searchQuery: query });
  },

  selectFont: (font: FontInfo | null) => {
    set({ selectedFont: font });
  },

  setFilterFormat: (f: FontFormat | 'all') => {
    set({ filterFormat: f });
  },

  setFilterActivated: (f: boolean | 'all') => {
    set({ filterActivated: f });
  },

  findMissingFonts: async (paths: string[]) => {
    set({ loading: true });
    try {
      const report: MissingFontReport = await window.titan.fonts.findMissing(paths);
      set({ missingFonts: report.missing, loading: false });
    } catch {
      set({ loading: false });
    }
  },

  suggestSubstitutes: async (family: string) => {
    set({ substituteTarget: family });
    try {
      const suggestions = await window.titan.fonts.suggestSubstitutes(family);
      set({ substituteSuggestions: suggestions });
    } catch {
      set({ substituteSuggestions: [] });
    }
  },

  filteredFonts: () => {
    const { fonts, searchQuery, filterFormat, filterActivated } = get();
    return fonts.filter((font) => {
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        const matchesFamily = font.family.toLowerCase().includes(q);
        const matchesStyle = font.style.toLowerCase().includes(q);
        const matchesPath = font.filePath.toLowerCase().includes(q);
        if (!matchesFamily && !matchesStyle && !matchesPath) return false;
      }
      if (filterFormat !== 'all' && font.format !== filterFormat) return false;
      if (filterActivated === true && !font.isActivated) return false;
      if (filterActivated === false && font.isActivated) return false;
      return true;
    });
  },
}));
