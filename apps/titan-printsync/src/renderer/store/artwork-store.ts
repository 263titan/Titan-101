import { create } from 'zustand';
import { CanvasMathEngine, type ArtworkObject } from '../utils/canvasMath.js';

export type CanvasTool = 'select' | 'pan' | 'zoom';

interface HistoryEntry {
  objects: ArtworkObject[];
  selection: string[];
}

interface ArtworkState {
  objects: ArtworkObject[];
  selection: string[];
  tool: CanvasTool;
  nextZIndex: number;
  clipboard: ArtworkObject[];
  history: HistoryEntry[];
  future: HistoryEntry[];

  setTool: (tool: CanvasTool) => void;
  addObject: (obj: ArtworkObject) => void;
  removeObject: (id: string) => void;
  updateObject: (id: string, patch: Partial<ArtworkObject>) => void;
  selectObject: (id: string) => void;
  selectOnly: (id: string) => void;
  clearSelection: () => void;
  moveObject: (id: string, dxMm: number, dyMm: number) => void;
  duplicateSelection: () => void;
  deleteSelection: () => void;
  bringToFront: (id: string) => void;
  sendToBack: (id: string) => void;
  rotateObject90: (id: string) => void;
  flipHorizontal: (id: string) => void;
  centerOnMedia: (id: string, mediaW: number, mediaH: number) => void;
  undo: () => void;
  redo: () => void;
}

function pushHistory(state: ArtworkState): Partial<ArtworkState> {
  return {
    history: [
      ...state.history.slice(-99),
      { objects: state.objects.map((o) => ({ ...o })), selection: [...state.selection] },
    ],
    future: [],
  };
}

let idCounter = 0;
function nextId(): string {
  return `art_${Date.now()}_${++idCounter}`;
}

export const useArtworkStore = create<ArtworkState>((set, _get) => ({
  objects: [],
  selection: [],
  tool: 'select',
  nextZIndex: 1,
  clipboard: [],
  history: [],
  future: [],

  setTool: (tool) => set({ tool }),

  addObject: (obj) =>
    set((s) => ({
      ...pushHistory(s),
      objects: [...s.objects, { ...obj, id: obj.id || nextId(), zIndex: s.nextZIndex }],
      nextZIndex: s.nextZIndex + 1,
      selection: [obj.id || `art_${Date.now()}_${idCounter}`],
    })),

  removeObject: (id) =>
    set((s) => ({
      ...pushHistory(s),
      objects: s.objects.filter((o) => o.id !== id),
      selection: s.selection.filter((sid) => sid !== id),
    })),

  updateObject: (id, patch) =>
    set((s) => ({
      objects: s.objects.map((o) => (o.id === id ? { ...o, ...patch } : o)),
    })),

  selectObject: (id) =>
    set((s) => ({ selection: s.selection.includes(id) ? s.selection : [...s.selection, id] })),

  selectOnly: (id) => set({ selection: [id] }),

  clearSelection: () => set({ selection: [] }),

  moveObject: (id, dxMm, dyMm) =>
    set((s) => ({
      objects: s.objects.map((o) =>
        o.id === id ? { ...o, x: o.x + dxMm, y: o.y + dyMm } : o,
      ),
    })),

  duplicateSelection: () =>
    set((s) => {
      if (s.selection.length === 0) return {};
      const dupes: ArtworkObject[] = [];
      let z = s.nextZIndex;
      for (const id of s.selection) {
        const orig = s.objects.find((o) => o.id === id);
        if (!orig) continue;
        dupes.push({
          ...orig,
          id: nextId(),
          x: orig.x + 10,
          y: orig.y + 10,
          zIndex: z++,
        });
      }
      return {
        ...pushHistory(s),
        objects: [...s.objects, ...dupes],
        nextZIndex: z,
        selection: dupes.map((d) => d.id),
      };
    }),

  deleteSelection: () =>
    set((s) => {
      if (s.selection.length === 0) return {};
      return {
        ...pushHistory(s),
        objects: s.objects.filter((o) => !s.selection.includes(o.id)),
        selection: [],
      };
    }),

  bringToFront: (id) =>
    set((s) => {
      const maxZ = Math.max(0, ...s.objects.map((o) => o.zIndex));
      return {
        objects: s.objects.map((o) =>
          o.id === id ? { ...o, zIndex: maxZ + 1 } : o,
        ),
      };
    }),

  sendToBack: (id) =>
    set((s) => {
      const minZ = Math.min(0, ...s.objects.map((o) => o.zIndex));
      return {
        objects: s.objects.map((o) =>
          o.id === id ? { ...o, zIndex: minZ - 1 } : o,
        ),
      };
    }),

  rotateObject90: (id) =>
    set((s) => ({
      ...pushHistory(s),
      objects: s.objects.map((o) =>
        o.id === id ? { ...o, rotationDeg: (o.rotationDeg + 90) % 360 } : o,
      ),
    })),

  flipHorizontal: (id) =>
    set((s) => ({
      ...pushHistory(s),
      objects: s.objects.map((o) =>
        o.id === id ? { ...o, scaleX: -o.scaleX } : o,
      ),
    })),

  centerOnMedia: (id, mediaW, mediaH) =>
    set((s) => ({
      objects: s.objects.map((o) =>
        o.id === id
          ? {
              ...o,
              x: (mediaW - o.width * Math.abs(o.scaleX)) / 2,
              y: (mediaH - o.height * Math.abs(o.scaleY)) / 2,
            }
          : o,
      ),
    })),

  undo: () =>
    set((s) => {
      if (s.history.length === 0) return {};
      const prev = s.history[s.history.length - 1]!;
      return {
        objects: prev.objects,
        selection: prev.selection,
        history: s.history.slice(0, -1),
        future: [
          ...s.future,
          { objects: s.objects.map((o) => ({ ...o })), selection: [...s.selection] },
        ],
      };
    }),

  redo: () =>
    set((s) => {
      if (s.future.length === 0) return {};
      const next = s.future[s.future.length - 1]!;
      return {
        objects: next.objects,
        selection: next.selection,
        future: s.future.slice(0, -1),
        history: [
          ...s.history,
          { objects: s.objects.map((o) => ({ ...o })), selection: [...s.selection] },
        ],
      };
    }),
}));

export { CanvasMathEngine };
