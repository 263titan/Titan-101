// ─────────────────────────────────────────────────────────────────────────────
// TitanFramework — Shared Graphics Engine
// Ultra-fast rendering abstraction shared across Design, RIP, and Cut modules.
// A vector path tagged as CutContour is held in memory as a native object
// that all modules read simultaneously — no exporting or importing required.
// ─────────────────────────────────────────────────────────────────────────────
import { EventEmitter } from 'events';

// ═══════════════════════════════════════════════════════════════════════════════
// Core Geometry Types
// ═══════════════════════════════════════════════════════════════════════════════

export interface GfxPoint {
  x: number;
  y: number;
}

export interface GfxRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface GfxColor {
  r: number;  // 0-255
  g: number;
  b: number;
  a: number;  // 0-1
}

export interface GfxTransform {
  a: number; b: number; c: number; d: number; tx: number; ty: number;
}

export const IDENTITY_TRANSFORM: GfxTransform = { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 };

// ═══════════════════════════════════════════════════════════════════════════════
// Path Types — Native objects shared across all modules
// ═══════════════════════════════════════════════════════════════════════════════

export type PathTag = 'fill' | 'stroke' | 'cutcontour' | 'perfcut' | 'printonly' | 'fiducial';

export interface GfxPathSegment {
  type: 'move' | 'line' | 'cubic' | 'quadratic' | 'arc' | 'close';
  points: GfxPoint[];
  control1?: GfxPoint;
  control2?: GfxPoint;
}

export interface GfxPath {
  id: string;
  segments: GfxPathSegment[];
  closed: boolean;
  tag: PathTag;
  layer: string;
  strokeColor: GfxColor | null;
  fillColor: GfxColor | null;
  strokeWidth: number;
  opacity: number;
  transform: GfxTransform;
  locked: boolean;
  visible: boolean;
  metadata: Record<string, unknown>;
}

export interface GfxImage {
  id: string;
  width: number;
  height: number;
  pixels: Uint8ClampedArray;
  format: 'rgba8' | 'rgb8' | 'gray8' | 'cmyk8';
  transform: GfxTransform;
  opacity: number;
  tag: PathTag;
  layer: string;
  visible?: boolean;
}

// ═══════════════════════════════════════════════════════════════════════════════
// Graphics Context — Abstraction over rendering backends
// ═══════════════════════════════════════════════════════════════════════════════

export interface GfxBackend {
  name: string;
  init(width: number, height: number, dpi: number): void;
  clear(color: GfxColor): void;
  drawPath(path: GfxPath): void;
  drawImage(image: GfxImage, destRect: GfxRect): void;
  fillRect(rect: GfxRect, color: GfxColor): void;
  strokeRect(rect: GfxRect, color: GfxColor, width: number): void;
  renderToBuffer(): Uint8ClampedArray;
  destroy(): void;
}

/**
 * CPU-based software renderer (fallback when no GPU available).
 * Implements the same GfxBackend interface as the GPU backends.
 */
export class CpuRenderer implements GfxBackend {
  name = 'cpu-software';
  private buffer: Uint8ClampedArray = new Uint8ClampedArray(0);
  private width = 0;
  private height = 0;

  init(width: number, height: number, _dpi: number): void {
    this.width = width;
    this.height = height;
    this.buffer = new Uint8ClampedArray(width * height * 4);
  }

  clear(color: GfxColor): void {
    for (let i = 0; i < this.buffer.length; i += 4) {
      this.buffer[i] = color.r;
      this.buffer[i + 1] = color.g;
      this.buffer[i + 2] = color.b;
      this.buffer[i + 3] = Math.round(color.a * 255);
    }
  }

  drawPath(path: GfxPath): void {
    // Rasterize path to buffer using scanline algorithm
    // This is a simplified implementation — production uses Skia/Cairo
    const points = this._flattenPath(path);
    if (points.length < 3) return;

    const minY = Math.max(0, Math.floor(Math.min(...points.map(p => p.y))));
    const maxY = Math.min(this.height - 1, Math.ceil(Math.max(...points.map(p => p.y))));

    for (let y = minY; y <= maxY; y++) {
      const intersections: number[] = [];
      for (let i = 0; i < points.length; i++) {
        const j = (i + 1) % points.length;
        const yi = points[i]!.y, yj = points[j]!.y;
        if ((yi <= y && yj > y) || (yj <= y && yi > y)) {
          const t = (y - yi) / (yj - yi);
          intersections.push(points[i]!.x + t * (points[j]!.x - points[i]!.x));
        }
      }
      intersections.sort((a, b) => a - b);
      for (let k = 0; k < intersections.length - 1; k += 2) {
        const x0 = Math.max(0, Math.ceil(intersections[k]!));
        const x1 = Math.min(this.width - 1, Math.floor(intersections[k + 1]!));
        const color = path.fillColor ?? { r: 0, g: 0, b: 0, a: 1 };
        for (let x = x0; x <= x1; x++) {
          const idx = (y * this.width + x) * 4;
          this.buffer[idx] = color.r;
          this.buffer[idx + 1] = color.g;
          this.buffer[idx + 2] = color.b;
          this.buffer[idx + 3] = Math.round(color.a * 255 * path.opacity);
        }
      }
    }
  }

  drawImage(image: GfxImage, destRect: GfxRect): void {
    // Bilinear scaling of image into destRect
    const scaleX = image.width / destRect.width;
    const scaleY = image.height / destRect.height;
    for (let dy = 0; dy < destRect.height; dy++) {
      for (let dx = 0; dx < destRect.width; dx++) {
        const sx = Math.floor(dx * scaleX);
        const sy = Math.floor(dy * scaleY);
        const srcIdx = (sy * image.width + sx) * 4;
        const dstIdx = ((Math.floor(destRect.y + dy) * this.width) + Math.floor(destRect.x + dx)) * 4;
        if (dstIdx >= 0 && dstIdx + 3 < this.buffer.length) {
          this.buffer[dstIdx] = image.pixels[srcIdx] ?? 0;
          this.buffer[dstIdx + 1] = image.pixels[srcIdx + 1] ?? 0;
          this.buffer[dstIdx + 2] = image.pixels[srcIdx + 2] ?? 0;
          this.buffer[dstIdx + 3] = image.pixels[srcIdx + 3] ?? 255;
        }
      }
    }
  }

  fillRect(rect: GfxRect, color: GfxColor): void {
    const r = Math.round(color.r), g = Math.round(color.g), b = Math.round(color.b), a = Math.round(color.a * 255);
    for (let y = Math.max(0, Math.floor(rect.y)); y < Math.min(this.height, Math.floor(rect.y + rect.height)); y++) {
      for (let x = Math.max(0, Math.floor(rect.x)); x < Math.min(this.width, Math.floor(rect.x + rect.width)); x++) {
        const idx = (y * this.width + x) * 4;
        this.buffer[idx] = r;
        this.buffer[idx + 1] = g;
        this.buffer[idx + 2] = b;
        this.buffer[idx + 3] = a;
      }
    }
  }

  strokeRect(rect: GfxRect, color: GfxColor, width: number): void {
    this.fillRect({ x: rect.x, y: rect.y, width: rect.width, height: width }, color);
    this.fillRect({ x: rect.x, y: rect.y + rect.height - width, width: rect.width, height: width }, color);
    this.fillRect({ x: rect.x, y: rect.y, width, height: rect.height }, color);
    this.fillRect({ x: rect.x + rect.width - width, y: rect.y, width, height: rect.height }, color);
  }

  renderToBuffer(): Uint8ClampedArray {
    return this.buffer;
  }

  destroy(): void {
    this.buffer = new Uint8ClampedArray(0);
  }

  private _flattenPath(path: GfxPath): GfxPoint[] {
    const points: GfxPoint[] = [];
    for (const seg of path.segments) {
      if (seg.type === 'move' || seg.type === 'line') {
        points.push(...seg.points);
      } else if (seg.type === 'cubic') {
        // Simple subdivision for now
        const [p0, p1, p2, p3] = seg.points;
        if (p0 && p1 && p2 && p3) {
          for (let t = 0; t <= 1; t += 0.05) {
            const mt = 1 - t;
            points.push({
              x: mt * mt * mt * p0.x + 3 * mt * mt * t * (seg.control1?.x ?? p1.x) + 3 * mt * t * t * (seg.control2?.x ?? p2.x) + t * t * t * p3.x,
              y: mt * mt * mt * p0.y + 3 * mt * mt * t * (seg.control1?.y ?? p1.y) + 3 * mt * t * t * (seg.control2?.y ?? p2.y) + t * t * t * p3.y,
            });
          }
        }
      }
    }
    return points;
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// Graphics Engine — High-level rendering API
// ═══════════════════════════════════════════════════════════════════════════════

export class GfxEngine extends EventEmitter {
  private backend: GfxBackend;
  private width = 0;
  private height = 0;
  private dpi = 72;

  constructor(backend?: GfxBackend) {
    super();
    this.backend = backend ?? new CpuRenderer();
  }

  init(width: number, height: number, dpi: number = 72): void {
    this.width = width;
    this.height = height;
    this.dpi = dpi;
    this.backend.init(width, height, dpi);
    this.emit('init', { width, height, dpi });
  }

  render(paths: GfxPath[], images: GfxImage[] = []): Uint8ClampedArray {
    this.backend.clear({ r: 255, g: 255, b: 255, a: 1 });

    // Draw images first (background)
    for (const image of images) {
      if (image.visible !== false) {
        this.backend.drawImage(image, {
          x: image.transform.tx,
          y: image.transform.ty,
          width: image.width,
          height: image.height,
        });
      }
    }

    // Draw paths by layer order
    const sortedPaths = [...paths]
      .filter(p => p.visible)
      .sort((a, b) => a.layer.localeCompare(b.layer));

    for (const path of sortedPaths) {
      this.backend.drawPath(path);
    }

    this.emit('rendered', { pathCount: paths.length, imageCount: images.length });
    return this.backend.renderToBuffer();
  }

  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.backend.destroy();
    this.backend.init(width, height, this.dpi);
    this.emit('resize', { width, height });
  }

  getBackend(): GfxBackend { return this.backend; }
  getSize(): { width: number; height: number; dpi: number } {
    return { width: this.width, height: this.height, dpi: this.dpi };
  }

  destroy(): void {
    this.backend.destroy();
    this.removeAllListeners();
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// Path Builder — Fluent API for creating paths
// ═══════════════════════════════════════════════════════════════════════════════

export class PathBuilder {
  private segments: GfxPathSegment[] = [];
  private closed = false;

  moveTo(x: number, y: number): this {
    this.segments.push({ type: 'move', points: [{ x, y }] });
    return this;
  }

  lineTo(x: number, y: number): this {
    this.segments.push({ type: 'line', points: [{ x, y }] });
    return this;
  }

  cubicTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number): this {
    this.segments.push({
      type: 'cubic',
      points: [{ x: c1x, y: c1y }, { x: c2x, y: c2y }, { x, y }],
      control1: { x: c1x, y: c1y },
      control2: { x: c2x, y: c2y },
    });
    return this;
  }

  close(): this {
    this.closed = true;
    this.segments.push({ type: 'close', points: [] });
    return this;
  }

  build(options: {
    tag?: PathTag;
    layer?: string;
    fillColor?: GfxColor | null;
    strokeColor?: GfxColor | null;
    strokeWidth?: number;
    opacity?: number;
    id?: string;
  } = {}): GfxPath {
    return {
      id: options.id ?? `path-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      segments: this.segments,
      closed: this.closed,
      tag: options.tag ?? 'fill',
      layer: options.layer ?? 'default',
      fillColor: options.fillColor ?? { r: 0, g: 0, b: 0, a: 1 },
      strokeColor: options.strokeColor ?? null,
      strokeWidth: options.strokeWidth ?? 1,
      opacity: options.opacity ?? 1,
      transform: { ...IDENTITY_TRANSFORM },
      locked: false,
      visible: true,
      metadata: {},
    };
  }
}
