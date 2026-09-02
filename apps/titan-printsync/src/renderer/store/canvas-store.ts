import { create } from 'zustand';

interface CanvasState {
  zoom: number;
  panX: number;
  panY: number;
  mediaW: number;
  mediaH: number;
  colorProfileId: string;
  resolutionDpi: number;
  setZoom: (z: number) => void;
  setPan: (x: number, y: number) => void;
  setMedia: (w: number, h: number) => void;
  setColorProfile: (id: string) => void;
  setResolutionDpi: (dpi: number) => void;
}

export const useCanvasStore = create<CanvasState>((set) => ({
  zoom: 0.5,
  panX: 80,
  panY: 80,
  mediaW: 1600,
  mediaH: 3000,
  colorProfileId: 'iso-coated-v2',
  resolutionDpi: 1440,
  setZoom: (zoom) => set({ zoom }),
  setPan: (panX, panY) => set({ panX, panY }),
  setMedia: (mediaW, mediaH) => set({ mediaW, mediaH }),
  setColorProfile: (colorProfileId) => set({ colorProfileId }),
  setResolutionDpi: (resolutionDpi) => set({ resolutionDpi }),
}));