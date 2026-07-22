import { create } from 'zustand';

interface CanvasState {
  zoom: number;
  panX: number;
  panY: number;
  mediaW: number;
  mediaH: number;
  setZoom: (z: number) => void;
  setPan: (x: number, y: number) => void;
  setMedia: (w: number, h: number) => void;
}

export const useCanvasStore = create<CanvasState>((set) => ({
  zoom: 0.5,
  panX: 80,
  panY: 80,
  mediaW: 1600,
  mediaH: 3000,
  setZoom: (zoom) => set({ zoom }),
  setPan: (panX, panY) => set({ panX, panY }),
  setMedia: (mediaW, mediaH) => set({ mediaW, mediaH }),
}));
