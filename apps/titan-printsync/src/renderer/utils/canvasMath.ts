export interface ViewportState {
  panX: number;
  panY: number;
  zoom: number;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface ArtworkObject {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotationDeg: number;
  scaleX: number;
  scaleY: number;
  zIndex: number;
  filePath: string;
  label: string;
}

const MM_TO_PX = 3.779528;

export class CanvasMathEngine {
  static MM_TO_PX = MM_TO_PX;

  static sheetToScreen(sheetPt: Point2D, vp: ViewportState): Point2D {
    return {
      x: sheetPt.x * MM_TO_PX * vp.zoom + vp.panX,
      y: sheetPt.y * MM_TO_PX * vp.zoom + vp.panY,
    };
  }

  static screenToSheet(screenPt: Point2D, vp: ViewportState): Point2D {
    return {
      x: (screenPt.x - vp.panX) / (MM_TO_PX * vp.zoom),
      y: (screenPt.y - vp.panY) / (MM_TO_PX * vp.zoom),
    };
  }

  static calculateZoomToCursor(
    mouseScreenPt: Point2D,
    currentVp: ViewportState,
    newZoom: number,
  ): ViewportState {
    const sheetPt = this.screenToSheet(mouseScreenPt, currentVp);
    return {
      zoom: Math.min(Math.max(0.01, newZoom), 50),
      panX: mouseScreenPt.x - sheetPt.x * MM_TO_PX * newZoom,
      panY: mouseScreenPt.y - sheetPt.y * MM_TO_PX * newZoom,
    };
  }

  static isPointInArtwork(sheetPt: Point2D, art: ArtworkObject): boolean {
    const cx = art.x + (art.width * art.scaleX) / 2;
    const cy = art.y + (art.height * art.scaleY) / 2;
    const w = art.width * art.scaleX;
    const h = art.height * art.scaleY;

    const dx = sheetPt.x - cx;
    const dy = sheetPt.y - cy;

    const rad = (-art.rotationDeg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const localX = dx * cos - dy * sin;
    const localY = dx * sin + dy * cos;

    return (
      localX >= -w / 2 &&
      localX <= w / 2 &&
      localY >= -h / 2 &&
      localY <= h / 2
    );
  }

  static hitTest(
    sheetPt: Point2D,
    objects: ArtworkObject[],
  ): ArtworkObject | null {
    const sorted = [...objects].sort((a, b) => b.zIndex - a.zIndex);
    for (const obj of sorted) {
      if (this.isPointInArtwork(sheetPt, obj)) return obj;
    }
    return null;
  }

  static getScaleHandle(
    sheetPt: Point2D,
    art: ArtworkObject,
    handleSizeMm: number = 4,
  ): string | null {
    const cx = art.x + (art.width * art.scaleX) / 2;
    const cy = art.y + (art.height * art.scaleY) / 2;
    const w = (art.width * art.scaleX) / 2;
    const h = (art.height * art.scaleY) / 2;

    const rad = (art.rotationDeg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);

    const handles: Record<string, Point2D> = {
      nw: { x: cx + (-w) * cos - (-h) * sin, y: cy + (-w) * sin + (-h) * cos },
      n:  { x: cx + (0) * cos - (-h) * sin,  y: cy + (0) * sin + (-h) * cos },
      ne: { x: cx + (w) * cos - (-h) * sin,  y: cy + (w) * sin + (-h) * cos },
      e:  { x: cx + (w) * cos - (0) * sin,   y: cy + (w) * sin + (0) * cos },
      se: { x: cx + (w) * cos - (h) * sin,   y: cy + (w) * sin + (h) * cos },
      s:  { x: cx + (0) * cos - (h) * sin,   y: cy + (0) * sin + (h) * cos },
      sw: { x: cx + (-w) * cos - (h) * sin,  y: cy + (-w) * sin + (h) * cos },
      w:  { x: cx + (-w) * cos - (0) * sin,  y: cy + (-w) * sin + (0) * cos },
    };

    for (const [name, hp] of Object.entries(handles)) {
      const dist = Math.hypot(sheetPt.x - hp.x, sheetPt.y - hp.y);
      if (dist <= handleSizeMm) return name;
    }
    return null;
  }

  static oppositeHandle(h: string): string {
    const map: Record<string, string> = {
      nw: 'se', n: 's', ne: 'sw', e: 'w',
      se: 'nw', s: 'n', sw: 'ne', w: 'e',
    };
    return map[h] ?? h;
  }

  static getAnchorPoint(
    art: ArtworkObject,
    handle: string,
  ): Point2D {
    const cx = art.x + (art.width * art.scaleX) / 2;
    const cy = art.y + (art.height * art.scaleY) / 2;
    const w = (art.width * art.scaleX) / 2;
    const h = (art.height * art.scaleY) / 2;
    const rad = (art.rotationDeg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);

    const opp = this.oppositeHandle(handle);
    const offsets: Record<string, Point2D> = {
      nw: { x: -w, y: -h }, n: { x: 0, y: -h }, ne: { x: w, y: -h },
      e: { x: w, y: 0 }, se: { x: w, y: h }, s: { x: 0, y: h },
      sw: { x: -w, y: h }, w: { x: -w, y: 0 },
    };
    const off = offsets[opp] ?? { x: 0, y: 0 };
    return {
      x: cx + off.x * cos - off.y * sin,
      y: cy + off.x * sin + off.y * cos,
    };
  }

  static mmToScreen(mm: number): number {
    return mm * MM_TO_PX;
  }

  static screenToMm(px: number): number {
    return px / MM_TO_PX;
  }
}
