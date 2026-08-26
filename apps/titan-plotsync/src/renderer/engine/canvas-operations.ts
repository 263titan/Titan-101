// ─────────────────────────────────────────────────────────────────────────────
// PlotSync Design Studio — Canvas Operations
// Real implementations of all drawing, editing, and boolean tool operations.
// Delegates to engineBridge (native or JS fallback) for geometry math.
// ─────────────────────────────────────────────────────────────────────────────

import { engineBridge, exactBooleanOperation, exactOffsetPolygon } from './engine-bridge.js';

// ── Shape model ──────────────────────────────────────────────────────────────

export interface Point2D {
  x: number;
  y: number;
}

export interface ControlPoint {
  /** Position of the control point (off-curve handle) */
  x: number;
  y: number;
}

export interface PathSegment {
  /** The on-curve anchor point */
  anchor: Point2D;
  /** Incoming handle (from previous point) */
  handleIn: ControlPoint | null;
  /** Outgoing handle (to next point) */
  handleOut: ControlPoint | null;
}

export interface Subpath {
  segments: PathSegment[];
  closed: boolean;
}

export type CanvasShapeType = 'rect' | 'ellipse' | 'line' | 'path' | 'text' | 'image' | 'group';

/** Canvas pixels per world millimetre at 100% zoom (96dpi convention). */
export const PX_PER_MM = 96 / 25.4;

/**
 * Millimetre-authoritative text metrics. When present on a text shape these
 * values drive cut/spool output; `fontSize` stays as the px preview derived
 * from them so legacy consumers keep rendering unchanged.
 */
export interface TextTypography {
  /** Block height in millimetres — the number that reaches vinyl/paper. */
  fontSizeMm: number;
  /** Extra tracking between characters, millimetres. */
  letterSpacingMm: number;
  /** Multi-line leading factor (1 = single spacing). */
  lineHeightMultiplier: number;
  textAlign: 'left' | 'center' | 'right';
}

export const TEXT_TYPOGRAPHY_DEFAULTS: Omit<TextTypography, 'fontSizeMm'> = {
  letterSpacingMm: 0,
  lineHeightMultiplier: 1,
  textAlign: 'left',
};

/** Preview px for a text shape, honouring mm-authoritative typography when present. */
export function textShapeFontSizePx(shape: Pick<CanvasShape, 'fontSize' | 'typography'>): number {
  return shape.typography ? shape.typography.fontSizeMm * PX_PER_MM : shape.fontSize;
}

export interface ArtworkAsset {
  /** A self-contained data URL so imported work remains available after reopening the app session. */
  dataUrl: string;
  mimeType: string;
  name: string;
  sourceFormat: string;
  renderedFrom?: string;
}

export interface CanvasShape {
  id: string;
  type: CanvasShapeType;
  layerId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  /** For line shapes: [start, end] */
  points: Point2D[];
  /** For path shapes: sequence of anchor points with optional bezier handles */
  pathSegments: PathSegment[];
  /** For compound path shapes: multiple subpaths (e.g. outer loop + inner counter holes for letters B, e, a, P, R, A) */
  subpaths?: Subpath[];
  /** Optional raw path data descriptor */
  pathData?: string;
  /** Fill rule: 'evenodd' (default for cutouts/holes) or 'nonzero' */
  fillRule?: 'evenodd' | 'nonzero';
  /** Whether the path is closed */
  closed: boolean;
  text: string;
  fontSize: number;
  fontFamily: string;
  stroke: string;
  fill: string;
  strokeWidth: number;
  opacity: number;
  /** Embedded artwork for SVG and raster imports. */
  asset?: ArtworkAsset;
  /** Marks machine-generated cutlines (e.g. traced contour paths) for cut-aware tooling. */
  isCutPath?: boolean;
  /** Marks optical registration fiducials (ARMS print-and-cut marks); excluded from cut files by default. */
  isRegistrationMark?: boolean;
  /** For group shapes: child shape IDs */
  children?: string[];
  /**
   * Durable child geometry for groups. Keeping the full child snapshot on the
   * group makes imported SVGs editable and lets Ungroup restore exact vectors.
   */
  childShapes?: CanvasShape[];
  /** Millimetre-authoritative type metrics for text shapes (see TextTypography). */
  typography?: TextTypography;
}

export interface SelectionHandle {
  id: string;
  x: number;
  y: number;
  cursor: string;
}

export interface DragState {
  type: 'move' | 'resize' | 'draw' | 'pen' | 'pan' | 'rotate' | 'marquee';
  startMouse: Point2D;
  startShapes: Map<string, {
    x: number; y: number; width: number; height: number;
    points: Point2D[];
    pathSegments: PathSegment[];
    /** Deep-copied compound-path loops so restore resets them too — otherwise
     *  every mousemove frame re-applies the delta on top of the last one and
     *  the visible geometry runs away from its bounding box. */
    subpaths?: Subpath[];
    childShapes?: CanvasShape[];
  }>;
  handleId?: string;
  initialPan?: Point2D;
  /** Shift held at drag start — for proportional resize / angle snap */
  shiftKey?: boolean;
  /** Alt held at drag start — for resize from center */
  altKey?: boolean;
  /** For marquee selection */
  marqueeRect?: { x: number; y: number; w: number; h: number };
}

// ── ID Generation ────────────────────────────────────────────────────────────

let _shapeCounter = 0;

export function nextShapeId(): string {
  return `shape-${Date.now()}-${(++_shapeCounter).toString(36)}`;
}

// ── Hit Testing ──────────────────────────────────────────────────────────────

export function hitTestPoint(px: number, py: number, shape: CanvasShape, tolerance: number = 4): boolean {
  const t = tolerance / 1;

  switch (shape.type) {
    case 'rect':
    case 'image': {
      return px >= shape.x - t && px <= shape.x + shape.width + t
        && py >= shape.y - t && py <= shape.y + shape.height + t;
    }

    case 'ellipse': {
      const cx = shape.x + shape.width / 2;
      const cy = shape.y + shape.height / 2;
      const rx = shape.width / 2 + t;
      const ry = shape.height / 2 + t;
      if (rx === 0 || ry === 0) return false;
      const nx = (px - cx) / rx;
      const ny = (py - cy) / ry;
      return nx * nx + ny * ny <= 1;
    }

    case 'line': {
      if (shape.points.length < 2) return false;
      const [a, b] = shape.points;
      return distToSegment(px, py, a!.x, a!.y, b!.x, b!.y) <= t + shape.strokeWidth / 2;
    }

    case 'path': {
      if (shape.subpaths && shape.subpaths.length > 0) {
        for (const sub of shape.subpaths) {
          for (let i = 0; i < sub.segments.length; i++) {
            const curr = sub.segments[i]!;
            const next = sub.segments[(i + 1) % sub.segments.length]!;
            if (!sub.closed && i === sub.segments.length - 1) break;
            const pts = engineBridge.flattenBezier(
              curr.anchor, curr.handleOut ?? curr.anchor,
              next.handleIn ?? next.anchor, next.anchor, 0.1
            );
            for (let j = 0; j < pts.length - 1; j++) {
              if (distToSegment(px, py, pts[j]!.x, pts[j]!.y, pts[j + 1]!.x, pts[j + 1]!.y) <= t) {
                return true;
              }
            }
          }
        }
        return false;
      }
      if (shape.pathSegments.length === 0) {
        return shape.points.some((p) => dist(px, py, p.x, p.y) <= t);
      }
      // First check stroke (distance to flattened bezier segments)
      for (let i = 0; i < shape.pathSegments.length; i++) {
        const curr = shape.pathSegments[i]!;
        const next = shape.pathSegments[(i + 1) % shape.pathSegments.length]!;
        if (!shape.closed && i === shape.pathSegments.length - 1) break;
        const pts = engineBridge.flattenBezier(
          curr.anchor, curr.handleOut ?? curr.anchor,
          next.handleIn ?? next.anchor, next.anchor, 0.1
        );
        for (let j = 0; j < pts.length - 1; j++) {
          if (distToSegment(px, py, pts[j]!.x, pts[j]!.y, pts[j + 1]!.x, pts[j + 1]!.y) <= t) {
            return true;
          }
        }
      }
      // If closed path with fill, check if point is inside the filled area
      if (shape.closed && shape.fill && shape.fill !== 'transparent') {
        const polyPoints = shape.pathSegments.map((seg) => seg.anchor);
        if (polyPoints.length >= 3) {
          return pointInPolygon(px, py, polyPoints);
        }
      }
      return false;
    }

    case 'text': {
      return px >= shape.x - t && px <= shape.x + shape.width + t
        && py >= shape.y - t && py <= shape.y + shape.height + t;
    }

    case 'group': {
      return px >= shape.x - t && px <= shape.x + shape.width + t
        && py >= shape.y - t && py <= shape.y + shape.height + t;
    }

    default:
      return false;
  }
}

/** Hit-test all shapes, return IDs in top-most-first order */
export function hitTestAll(
  px: number, py: number, shapes: CanvasShape[], tolerance: number = 4
): string[] {
  const hits: string[] = [];
  for (let i = shapes.length - 1; i >= 0; i--) {
    if (hitTestPoint(px, py, shapes[i]!, tolerance)) {
      hits.push(shapes[i]!.id);
    }
  }
  return hits;
}

// ── Shape Creation ───────────────────────────────────────────────────────────

export function createRectShape(
  start: Point2D, end: Point2D, layerId: string,
  stroke: string, fill: string, strokeWidth: number
): CanvasShape {
  const x = Math.min(start.x, end.x);
  const y = Math.min(start.y, end.y);
  return {
    id: nextShapeId(), type: 'rect', layerId,
    x, y,
    width: Math.abs(end.x - start.x),
    height: Math.abs(end.y - start.y),
    rotation: 0, points: [], pathSegments: [], closed: false,
    text: '', fontSize: 14, fontFamily: 'Inter, sans-serif',
    stroke, fill, strokeWidth, opacity: 1,
  };
}

export function createImageShape(
  position: Point2D,
  width: number,
  height: number,
  layerId: string,
  asset: ArtworkAsset,
): CanvasShape {
  return {
    id: nextShapeId(),
    type: 'image',
    layerId,
    x: position.x,
    y: position.y,
    width: Math.max(1, width),
    height: Math.max(1, height),
    rotation: 0,
    points: [],
    pathSegments: [],
    closed: false,
    text: asset.name,
    fontSize: 14,
    fontFamily: 'Inter, sans-serif',
    stroke: 'transparent',
    fill: 'transparent',
    strokeWidth: 0,
    opacity: 1,
    asset,
  };
}

export function createGroupShape(
  children: CanvasShape[], layerId: string, label = 'Imported group'
): CanvasShape {
  const minX = Math.min(...children.map((shape) => shape.x));
  const minY = Math.min(...children.map((shape) => shape.y));
  const maxX = Math.max(...children.map((shape) => shape.x + shape.width));
  const maxY = Math.max(...children.map((shape) => shape.y + shape.height));
  return {
    id: nextShapeId(), type: 'group', layerId,
    x: Number.isFinite(minX) ? minX : 0,
    y: Number.isFinite(minY) ? minY : 0,
    width: Math.max(1, Number.isFinite(maxX - minX) ? maxX - minX : 1),
    height: Math.max(1, Number.isFinite(maxY - minY) ? maxY - minY : 1),
    rotation: 0, points: [], pathSegments: [], closed: false,
    text: label, fontSize: 14, fontFamily: 'Inter, sans-serif',
    stroke: 'transparent', fill: 'transparent', strokeWidth: 0, opacity: 1,
    children: children.map((child) => child.id),
    childShapes: children,
  };
}

export function createEllipseShape(
  start: Point2D, end: Point2D, layerId: string,
  stroke: string, fill: string, strokeWidth: number
): CanvasShape {
  const x = Math.min(start.x, end.x);
  const y = Math.min(start.y, end.y);
  return {
    id: nextShapeId(), type: 'ellipse', layerId,
    x, y,
    width: Math.abs(end.x - start.x),
    height: Math.abs(end.y - start.y),
    rotation: 0, points: [], pathSegments: [], closed: false,
    text: '', fontSize: 14, fontFamily: 'Inter, sans-serif',
    stroke, fill, strokeWidth, opacity: 1,
  };
}

export function createLineShape(
  start: Point2D, end: Point2D, layerId: string,
  stroke: string, strokeWidth: number
): CanvasShape {
  return {
    id: nextShapeId(), type: 'line', layerId,
    x: Math.min(start.x, end.x), y: Math.min(start.y, end.y),
    width: Math.abs(end.x - start.x), height: Math.abs(end.y - start.y),
    rotation: 0, points: [start, end], pathSegments: [], closed: false,
    text: '', fontSize: 14, fontFamily: 'Inter, sans-serif',
    stroke, fill: 'transparent', strokeWidth, opacity: 1,
  };
}

export function createPathShape(
  segments: PathSegment[], closed: boolean, layerId: string,
  stroke: string, fill: string, strokeWidth: number
): CanvasShape {
  const pts = segments.map((s) => s.anchor);
  const bbox = engineBridge.computeBoundingBox(pts);
  return {
    id: nextShapeId(), type: 'path', layerId,
    x: bbox ? bbox[0].x : 0, y: bbox ? bbox[0].y : 0,
    width: bbox ? bbox[1].x - bbox[0].x : 0,
    height: bbox ? bbox[1].y - bbox[0].y : 0,
    rotation: 0, points: pts, pathSegments: segments, closed,
    text: '', fontSize: 14, fontFamily: 'Inter, sans-serif',
    stroke, fill, strokeWidth, opacity: 1,
    fillRule: 'evenodd',
  };
}

/**
 * Bounding box for rendered text using the studio's 0.6em advance heuristic.
 * Multi-line aware: `\n` splits lines, leading follows lineHeightMultiplier.
 */
export function measureTextBox(
  text: string,
  fontSizePx: number,
  typography?: Pick<TextTypography, 'letterSpacingMm' | 'lineHeightMultiplier'>,
): { width: number; height: number } {
  const lines = text.split('\n');
  const letterSpacingPx = (typography?.letterSpacingMm ?? 0) * PX_PER_MM;
  const lineHeight = fontSizePx * 1.4 * (typography?.lineHeightMultiplier ?? 1);
  const longest = lines.reduce((max, line) => Math.max(max, line.length), 0);
  const width = lines.length > 1
    ? Math.max(...lines.map((line) => line.length)) * (fontSizePx * 0.6 + letterSpacingPx)
    : longest === 0 ? 0 : longest * fontSizePx * 0.6 + Math.max(0, longest - 1) * letterSpacingPx;
  return { width, height: lines.length * lineHeight };
}

export function createTextShape(
  pos: Point2D, text: string, layerId: string,
  stroke: string, fill: string, fontSize: number, fontFamily: string,
  typography?: Partial<TextTypography>,
): CanvasShape {
  const fullTypography: TextTypography = {
    ...TEXT_TYPOGRAPHY_DEFAULTS,
    ...typography,
    fontSizeMm: typography?.fontSizeMm ?? fontSize / PX_PER_MM,
  };
  const px = fullTypography.fontSizeMm * PX_PER_MM;
  const box = measureTextBox(text, px, fullTypography);
  return {
    id: nextShapeId(), type: 'text', layerId,
    x: pos.x, y: pos.y - box.height,
    width: box.width, height: box.height,
    rotation: 0, points: [], pathSegments: [], closed: false,
    text, fontSize: px, fontFamily,
    stroke: 'transparent', fill: stroke, strokeWidth: 0, opacity: 1,
    typography: fullTypography,
  };
}

/** Recomputes a text shape's bbox after a typography/content edit (mutates in place). */
export function applyTextTypography(shape: CanvasShape, patch: Partial<TextTypography>): void {
  if (!shape.typography) {
    shape.typography = {
      ...TEXT_TYPOGRAPHY_DEFAULTS,
      fontSizeMm: shape.fontSize / PX_PER_MM,
    };
  }
  Object.assign(shape.typography, patch);
  shape.fontSize = shape.typography.fontSizeMm * PX_PER_MM;
  const box = measureTextBox(shape.text, shape.fontSize, shape.typography);
  shape.width = box.width;
  shape.height = box.height;
}

export function createPolygonShape(
  center: Point2D, radius: number, sides: number, layerId: string,
  stroke: string, fill: string, strokeWidth: number
): CanvasShape {
  const segments: PathSegment[] = [];
  for (let i = 0; i < sides; i++) {
    const angle = (Math.PI * 2 * i) / sides - Math.PI / 2;
    segments.push({
      anchor: { x: center.x + radius * Math.cos(angle), y: center.y + radius * Math.sin(angle) },
      handleIn: null, handleOut: null,
    });
  }
  return createPathShape(segments, true, layerId, stroke, fill, strokeWidth);
}

export function createStarShape(
  center: Point2D, outerR: number, innerR: number, points: number, layerId: string,
  stroke: string, fill: string, strokeWidth: number
): CanvasShape {
  const segs: PathSegment[] = [];
  for (let i = 0; i < points * 2; i++) {
    const angle = (Math.PI * i) / points - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    segs.push({
      anchor: { x: center.x + r * Math.cos(angle), y: center.y + r * Math.sin(angle) },
      handleIn: null, handleOut: null,
    });
  }
  return createPathShape(segs, true, layerId, stroke, fill, strokeWidth);
}

// ── Selection Handles ────────────────────────────────────────────────────────

export interface RotationHandle {
  id: string;
  x: number;
  y: number;
}

export function getSelectionHandles(shape: CanvasShape): SelectionHandle[] {
  const { x, y, width: w, height: h } = shape;
  return [
    { id: 'nw', x: x,         y: y,         cursor: 'nw-resize' },
    { id: 'n',  x: x + w / 2, y: y,         cursor: 'n-resize' },
    { id: 'ne', x: x + w,     y: y,         cursor: 'ne-resize' },
    { id: 'e',  x: x + w,     y: y + h / 2, cursor: 'e-resize' },
    { id: 'se', x: x + w,     y: y + h,     cursor: 'se-resize' },
    { id: 's',  x: x + w / 2, y: y + h,     cursor: 's-resize' },
    { id: 'sw', x: x,         y: y + h,     cursor: 'sw-resize' },
    { id: 'w',  x: x,         y: y + h / 2, cursor: 'w-resize' },
  ];
}

/** Get rotation handle position — sits above the top-center of the bounding box */
export function getRotationHandle(shape: CanvasShape): RotationHandle {
  const { x, y, width: w } = shape;
  return { id: 'rotate', x: x + w / 2, y: y - 24 };
}

/** Hit test the rotation handle */
export function hitTestRotationHandle(
  px: number, py: number, shape: CanvasShape, zoom: number
): boolean {
  const rh = getRotationHandle(shape);
  const hitRadius = 8 / zoom;
  return Math.abs(px - rh.x) <= hitRadius && Math.abs(py - rh.y) <= hitRadius;
}

/** Compute rotation angle (radians) from shape center to a point */
export function computeRotationAngle(
  shape: CanvasShape, mousePt: Point2D
): number {
  const cx = shape.x + shape.width / 2;
  const cy = shape.y + shape.height / 2;
  return Math.atan2(mousePt.y - cy, mousePt.x - cx);
}

/** Snap angle to nearest 15-degree increment */
export function snapAngle(angle: number): number {
  const deg = (angle * 180) / Math.PI;
  const snapped = Math.round(deg / 15) * 15;
  return (snapped * Math.PI) / 180;
}

/** Rotate a shape around its center by the given angle (radians) */
export function rotateShape(shape: CanvasShape, angleRad: number): CanvasShape {
  // Group children remain in document coordinates; the group transform rotates
  // the complete artwork around its own center in the renderer.
  if (shape.type === 'group') {
    return { ...shape, rotation: shape.rotation + angleRad };
  }
  const cx = shape.x + shape.width / 2;
  const cy = shape.y + shape.height / 2;
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);

  const rotatePoint = (p: Point2D): Point2D => {
    const dx = p.x - cx;
    const dy = p.y - cy;
    return { x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos };
  };

  const newPts = shape.points.map(rotatePoint);
  const newSegs = shape.pathSegments.map((seg) => ({
    ...seg,
    anchor: rotatePoint(seg.anchor),
    handleIn: seg.handleIn ? rotatePoint(seg.handleIn) : null,
    handleOut: seg.handleOut ? rotatePoint(seg.handleOut) : null,
  }));
  const newSubpaths = shape.subpaths?.map((subpath) => ({
    closed: subpath.closed,
    segments: subpath.segments.map((seg) => ({
      ...seg,
      anchor: rotatePoint(seg.anchor),
      handleIn: seg.handleIn ? rotatePoint(seg.handleIn) : null,
      handleOut: seg.handleOut ? rotatePoint(seg.handleOut) : null,
    })),
  }));

  return { ...shape, rotation: shape.rotation + angleRad, points: newPts, pathSegments: newSegs, subpaths: newSubpaths };
}

export function hitTestHandle(
  px: number, py: number, shape: CanvasShape, zoom: number
): SelectionHandle | null {
  const handles = getSelectionHandles(shape);
  const hitRadius = 6 / zoom;
  for (const h of handles) {
    if (Math.abs(px - h.x) <= hitRadius && Math.abs(py - h.y) <= hitRadius) {
      return h;
    }
  }
  return null;
}

// ── Transform Operations ─────────────────────────────────────────────────────

export function moveShapes(
  shapes: CanvasShape[], ids: string[], dx: number, dy: number
): CanvasShape[] {
  const idSet = new Set(ids);
  return shapes.map((s) => {
    if (!idSet.has(s.id)) return s;
    const newPts = s.points.map((p) => ({ x: p.x + dx, y: p.y + dy }));
    const newSegs = s.pathSegments.map((seg) => ({
      ...seg,
      anchor: { x: seg.anchor.x + dx, y: seg.anchor.y + dy },
      handleIn: seg.handleIn ? { x: seg.handleIn.x + dx, y: seg.handleIn.y + dy } : null,
      handleOut: seg.handleOut ? { x: seg.handleOut.x + dx, y: seg.handleOut.y + dy } : null,
    }));
    const newSubpaths = s.subpaths?.map((subpath) => ({
      closed: subpath.closed,
      segments: subpath.segments.map((seg) => ({
        ...seg,
        anchor: { x: seg.anchor.x + dx, y: seg.anchor.y + dy },
        handleIn: seg.handleIn ? { x: seg.handleIn.x + dx, y: seg.handleIn.y + dy } : null,
        handleOut: seg.handleOut ? { x: seg.handleOut.x + dx, y: seg.handleOut.y + dy } : null,
      })),
    }));
    const childShapes = s.childShapes?.map((child) => moveShape(child, dx, dy));
    return { ...s, x: s.x + dx, y: s.y + dy, points: newPts, pathSegments: newSegs, subpaths: newSubpaths, childShapes };
  });
}

function moveShape(shape: CanvasShape, dx: number, dy: number): CanvasShape {
  const newPts = shape.points.map((p) => ({ x: p.x + dx, y: p.y + dy }));
  const newSegs = shape.pathSegments.map((seg) => ({
    ...seg,
    anchor: { x: seg.anchor.x + dx, y: seg.anchor.y + dy },
    handleIn: seg.handleIn ? { x: seg.handleIn.x + dx, y: seg.handleIn.y + dy } : null,
    handleOut: seg.handleOut ? { x: seg.handleOut.x + dx, y: seg.handleOut.y + dy } : null,
  }));
  const newSubpaths = shape.subpaths?.map((subpath) => ({
    closed: subpath.closed,
    segments: subpath.segments.map((seg) => ({
      ...seg,
      anchor: { x: seg.anchor.x + dx, y: seg.anchor.y + dy },
      handleIn: seg.handleIn ? { x: seg.handleIn.x + dx, y: seg.handleIn.y + dy } : null,
      handleOut: seg.handleOut ? { x: seg.handleOut.x + dx, y: seg.handleOut.y + dy } : null,
    })),
  }));
  return {
    ...shape,
    x: shape.x + dx,
    y: shape.y + dy,
    points: newPts,
    pathSegments: newSegs,
    subpaths: newSubpaths,
    childShapes: shape.childShapes?.map((child) => moveShape(child, dx, dy)),
  };
}

export function resizeShape(
  shape: CanvasShape, handleId: string, dx: number, dy: number,
  proportional = false, fromCenter = false
): CanvasShape {
  const { x, y, width: w, height: h } = shape;
  const aspect = w / h;
  let nx = x, ny = y, nw = w, nh = h;

  if (fromCenter) {
    // Resize from center: opposite edge moves equally
    const hdx = dx / 2;
    const hdy = dy / 2;
    switch (handleId) {
      case 'nw': nx -= hdx; ny -= hdy; nw += dx; nh += dy; break;
      case 'n':  ny -= hdy; nh += dy; break;
      case 'ne': ny -= hdy; nw += dx; nh += dy; break;
      case 'e':  nw += dx; break;
      case 'se': nw += dx; nh += dy; break;
      case 's':  nh += dy; break;
      case 'sw': nx -= hdx; nw += dx; nh += dy; break;
      case 'w':  nx -= hdx; nw += dx; break;
    }
  } else {
    switch (handleId) {
      case 'nw': nx += dx; ny += dy; nw -= dx; nh -= dy; break;
      case 'n':  ny += dy; nh -= dy; break;
      case 'ne': ny += dy; nw += dx; nh -= dy; break;
      case 'e':  nw += dx; break;
      case 'se': nw += dx; nh += dy; break;
      case 's':  nh += dy; break;
      case 'sw': nx += dx; nw -= dx; nh += dy; break;
      case 'w':  nx += dx; nw -= dx; break;
    }
  }

  // Proportional: lock aspect ratio
  if (proportional) {
    const isCorner = ['nw', 'ne', 'se', 'sw'].includes(handleId);
    const isHorizontal = ['e', 'w'].includes(handleId);
    const isVertical = ['n', 's'].includes(handleId);
    if (isCorner) {
      const avg = (Math.abs(nw) + Math.abs(nh)) / 2;
      nw = nw >= 0 ? avg : -avg;
      nh = nh >= 0 ? avg / aspect : -avg / aspect;
    } else if (isHorizontal) {
      nh = nw / aspect;
    } else if (isVertical) {
      nw = nh * aspect;
    }
  }

  // Enforce minimum size
  const minSize = 2;
  if (Math.abs(nw) < minSize) nw = nw >= 0 ? minSize : -minSize;
  if (Math.abs(nh) < minSize) nh = nh >= 0 ? minSize : -minSize;

  const sx = nw / w;
  const sy = nh / h;
  const newPts = shape.points.map((p) => ({
    x: nx + (p.x - x) * sx,
    y: ny + (p.y - y) * sy,
  }));
  const newSegs = shape.pathSegments.map((seg) => ({
    ...seg,
    anchor: { x: nx + (seg.anchor.x - x) * sx, y: ny + (seg.anchor.y - y) * sy },
    handleIn: seg.handleIn ? { x: nx + (seg.handleIn.x - x) * sx, y: ny + (seg.handleIn.y - y) * sy } : null,
    handleOut: seg.handleOut ? { x: nx + (seg.handleOut.x - x) * sx, y: ny + (seg.handleOut.y - y) * sy } : null,
  }));
  const newSubpaths = shape.subpaths?.map((subpath) => ({
    closed: subpath.closed,
    segments: subpath.segments.map((seg) => ({
      ...seg,
      anchor: { x: nx + (seg.anchor.x - x) * sx, y: ny + (seg.anchor.y - y) * sy },
      handleIn: seg.handleIn ? { x: nx + (seg.handleIn.x - x) * sx, y: ny + (seg.handleIn.y - y) * sy } : null,
      handleOut: seg.handleOut ? { x: nx + (seg.handleOut.x - x) * sx, y: ny + (seg.handleOut.y - y) * sy } : null,
    })),
  }));

  const childShapes = shape.childShapes?.map((child) => resizeChildShape(child, x, y, w, h, nx, ny, nw, nh));
  return { ...shape, x: nx, y: ny, width: nw, height: nh, points: newPts, pathSegments: newSegs, subpaths: newSubpaths, childShapes };
}

/** Apply property-bar geometry edits to a shape and keep durable group children in sync. */
export function updateShapeGeometry(shape: CanvasShape, patch: Partial<CanvasShape>): CanvasShape {
  const next = { ...shape, ...patch };
  if (shape.type !== 'group' || !shape.childShapes) return next;
  const geometryChanged = ['x', 'y', 'width', 'height'].some((key) => key in patch);
  if (!geometryChanged) return next;
  return {
    ...next,
    childShapes: shape.childShapes.map((child) => resizeChildShape(
      child,
      shape.x, shape.y, shape.width, shape.height,
      next.x, next.y, next.width, next.height,
    )),
  };
}

/** Bake a group's rotation into child geometry before Ungroup restores it. */
export function bakeGroupTransform(shape: CanvasShape): CanvasShape[] {
  const children = shape.childShapes ?? [];
  if (shape.rotation === 0) return children;
  const center = { x: shape.x + shape.width / 2, y: shape.y + shape.height / 2 };
  const cos = Math.cos(shape.rotation);
  const sin = Math.sin(shape.rotation);
  const rotatePoint = (point: Point2D): Point2D => {
    const dx = point.x - center.x;
    const dy = point.y - center.y;
    return { x: center.x + dx * cos - dy * sin, y: center.y + dx * sin + dy * cos };
  };
  const rotateChild = (child: CanvasShape): CanvasShape => {
    const points = child.points.map(rotatePoint);
    const pathSegments = child.pathSegments.map((segment) => ({
      ...segment,
      anchor: rotatePoint(segment.anchor),
      handleIn: segment.handleIn ? rotatePoint(segment.handleIn) : null,
      handleOut: segment.handleOut ? rotatePoint(segment.handleOut) : null,
    }));
    const subpaths = child.subpaths?.map((subpath) => ({
      closed: subpath.closed,
      segments: subpath.segments.map((segment) => ({
        ...segment,
        anchor: rotatePoint(segment.anchor),
        handleIn: segment.handleIn ? rotatePoint(segment.handleIn) : null,
        handleOut: segment.handleOut ? rotatePoint(segment.handleOut) : null,
      })),
    }));
    const corners = [
      rotatePoint({ x: child.x, y: child.y }),
      rotatePoint({ x: child.x + child.width, y: child.y }),
      rotatePoint({ x: child.x + child.width, y: child.y + child.height }),
      rotatePoint({ x: child.x, y: child.y + child.height }),
    ];
    const allPoints = [...points, ...pathSegments.map((segment) => segment.anchor), ...corners];
    const minX = Math.min(...allPoints.map((point) => point.x));
    const minY = Math.min(...allPoints.map((point) => point.y));
    const maxX = Math.max(...allPoints.map((point) => point.x));
    const maxY = Math.max(...allPoints.map((point) => point.y));
    return {
      ...child,
      x: minX,
      y: minY,
      width: Math.max(1, maxX - minX),
      height: Math.max(1, maxY - minY),
      rotation: 0,
      points,
      pathSegments,
      subpaths,
      childShapes: child.childShapes?.map(rotateChild),
    };
  };
  return children.map(rotateChild);
}

function resizeChildShape(
  shape: CanvasShape,
  oldX: number, oldY: number, oldW: number, oldH: number,
  newX: number, newY: number, newW: number, newH: number,
): CanvasShape {
  const sx = newW / (oldW || 1);
  const sy = newH / (oldH || 1);
  const transformPoint = (point: Point2D): Point2D => ({
    x: newX + (point.x - oldX) * sx,
    y: newY + (point.y - oldY) * sy,
  });
  const points = shape.points.map(transformPoint);
  const pathSegments = shape.pathSegments.map((segment) => ({
    ...segment,
    anchor: transformPoint(segment.anchor),
    handleIn: segment.handleIn ? transformPoint(segment.handleIn) : null,
    handleOut: segment.handleOut ? transformPoint(segment.handleOut) : null,
  }));
  const subpaths = shape.subpaths?.map((subpath) => ({
    closed: subpath.closed,
    segments: subpath.segments.map((segment) => ({
      ...segment,
      anchor: transformPoint(segment.anchor),
      handleIn: segment.handleIn ? transformPoint(segment.handleIn) : null,
      handleOut: segment.handleOut ? transformPoint(segment.handleOut) : null,
    })),
  }));
  return {
    ...shape,
    x: newX + (shape.x - oldX) * sx,
    y: newY + (shape.y - oldY) * sy,
    width: shape.width * Math.abs(sx),
    height: shape.height * Math.abs(sy),
    points,
    pathSegments,
    subpaths,
    childShapes: shape.childShapes?.map((child) => resizeChildShape(child, oldX, oldY, oldW, oldH, newX, newY, newW, newH)),
  };
}

// ── Boolean Operations ───────────────────────────────────────────────────────

function shapeToPolygon(shape: CanvasShape): Point2D[] {
  switch (shape.type) {
    case 'rect':
    case 'image':
      return [
        { x: shape.x, y: shape.y },
        { x: shape.x + shape.width, y: shape.y },
        { x: shape.x + shape.width, y: shape.y + shape.height },
        { x: shape.x, y: shape.y + shape.height },
      ];
    case 'ellipse': {
      const cx = shape.x + shape.width / 2;
      const cy = shape.y + shape.height / 2;
      const rx = shape.width / 2;
      const ry = shape.height / 2;
      const segs = 64;
      const pts: Point2D[] = [];
      for (let i = 0; i < segs; i++) {
        const a = (Math.PI * 2 * i) / segs;
        pts.push({ x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) });
      }
      return pts;
    }
    case 'path':
      if (shape.pathSegments.length > 0) {
        return shape.pathSegments.map((s) => s.anchor);
      }
      return shape.points;
    case 'line':
      return shape.points;
    default:
      return [
        { x: shape.x, y: shape.y },
        { x: shape.x + shape.width, y: shape.y },
        { x: shape.x + shape.width, y: shape.y + shape.height },
        { x: shape.x, y: shape.y + shape.height },
      ];
  }
}

function polygonToShape(poly: Point2D[], layerId: string, stroke: string, fill: string, strokeWidth: number): CanvasShape {
  const bbox = engineBridge.computeBoundingBox(poly);
  return {
    id: nextShapeId(), type: 'path', layerId,
    x: bbox ? bbox[0].x : 0, y: bbox ? bbox[0].y : 0,
    width: bbox ? bbox[1].x - bbox[0].x : 0,
    height: bbox ? bbox[1].y - bbox[0].y : 0,
    rotation: 0, points: poly,
    pathSegments: poly.map((p) => ({ anchor: p, handleIn: null, handleOut: null })),
    closed: true, text: '', fontSize: 14, fontFamily: 'Inter, sans-serif',
    stroke, fill, strokeWidth, opacity: 1,
    fillRule: 'evenodd',
  };
}

export type BooleanOpType = 'union' | 'subtract' | 'intersect' | 'exclude';

export function booleanOp(
  shapeA: CanvasShape, shapeB: CanvasShape, op: BooleanOpType
): CanvasShape | null {
  const polyA = shapeToPolygon(shapeA);
  const polyB = shapeToPolygon(shapeB);
  const result = engineBridge.booleanOperation(polyA, polyB, op === 'exclude' ? 'xor' : op);
  if (result.length === 0) return null;
  return polygonToShape(
    result[0]!, shapeA.layerId, shapeA.stroke,
    shapeA.fill, shapeA.strokeWidth
  );
}

/**
 * Exact boolean via the native Rust engine (async IPC). Unlike {@link booleanOp}
 * this preserves ALL result rings (islands/holes), not just the first.
 * Falls back to the approximate JS path when the bridge is offline — check
 * `exact` in the returned metadata when quality matters.
 */
export async function booleanOpExact(
  shapeA: CanvasShape, shapeB: CanvasShape, op: BooleanOpType
): Promise<{ shapes: CanvasShape[]; exact: boolean; source: string }> {
  const polyA = shapeToPolygon(shapeA);
  const polyB = shapeToPolygon(shapeB);
  const { polygons, exact, source } = await exactBooleanOperation(polyA, polyB, op === 'exclude' ? 'xor' : op);
  const shapes = polygons
    .filter((p) => p.length >= 3)
    .map((p) => polygonToShape(p, shapeA.layerId, shapeA.stroke, shapeA.fill, shapeA.strokeWidth));
  return { shapes, exact, source };
}

// ── Contour / Offset ─────────────────────────────────────────────────────────

export function contourShape(
  shape: CanvasShape, distance: number
): CanvasShape[] {
  const poly = shapeToPolygon(shape);
  const results = engineBridge.offsetPolygon(poly, distance, 'round', 0.1);
  return results.map((p) => polygonToShape(p, shape.layerId, shape.stroke, shape.fill, shape.strokeWidth));
}

/**
 * Exact contour offset via the native Rust offset engine (round joins with
 * self-intersection cleanup). Async — falls back to the JS approximation
 * when the bridge is offline.
 */
export async function contourShapeExact(
  shape: CanvasShape, distance: number
): Promise<{ shapes: CanvasShape[]; exact: boolean; source: string }> {
  const poly = shapeToPolygon(shape);
  const { polygons, exact, source } = await exactOffsetPolygon(poly, distance, 'round', 0.1);
  return {
    shapes: polygons
      .filter((p) => p.length >= 3)
      .map((p) => polygonToShape(p, shape.layerId, shape.stroke, shape.fill, shape.strokeWidth)),
    exact,
    source,
  };
}

// ── Simplify ─────────────────────────────────────────────────────────────────

export function simplifyShape(shape: CanvasShape, tolerance: number): CanvasShape {
  const pts = shapeToPolygon(shape);
  const simplified = engineBridge.simplifyPolyline(pts, tolerance);
  return polygonToShape(simplified, shape.layerId, shape.stroke, shape.fill, shape.strokeWidth);
}

// ── Convex Hull ──────────────────────────────────────────────────────────────

export function convexHullShape(shapes: CanvasShape[], layerId: string, stroke: string, fill: string, strokeWidth: number): CanvasShape | null {
  let allPts: Point2D[] = [];
  for (const s of shapes) allPts = allPts.concat(shapeToPolygon(s));
  if (allPts.length < 3) return null;
  const hull = engineBridge.convexHull(allPts);
  return polygonToShape(hull, layerId, stroke, fill, strokeWidth);
}

// ── Polygon Area ─────────────────────────────────────────────────────────────

export function shapeArea(shape: CanvasShape): number {
  const poly = shapeToPolygon(shape);
  return engineBridge.polygonArea(poly);
}

// ── Smooth Path (Catmull-Rom → Bezier) ───────────────────────────────────────

export function smoothPath(segments: PathSegment[]): PathSegment[] {
  if (segments.length < 3) return segments;
  const result: PathSegment[] = [];
  for (let i = 0; i < segments.length; i++) {
    const prev = segments[(i - 1 + segments.length) % segments.length]!;
    const curr = segments[i]!;
    const next = segments[(i + 1) % segments.length]!;
    const next2 = segments[(i + 2) % segments.length]!;
    const tension = 0.25;
    result.push({
      anchor: curr.anchor,
      handleIn: {
        x: curr.anchor.x + (next.anchor.x - prev.anchor.x) * tension,
        y: curr.anchor.y + (next.anchor.y - prev.anchor.y) * tension,
      },
      handleOut: {
        x: curr.anchor.x - (next2.anchor.x - curr.anchor.x) * tension,
        y: curr.anchor.y - (next2.anchor.y - curr.anchor.y) * tension,
      },
    });
  }
  return result;
}

// ── Path to SVG d attribute ──────────────────────────────────────────────────

export function pathToSvgD(shape: CanvasShape): string {
  if (shape.pathData) {
    return shape.pathData;
  }
  if (shape.subpaths && shape.subpaths.length > 0) {
    return shape.subpaths.map((subpath) => {
      const segs = subpath.segments;
      if (segs.length === 0) return '';
      const parts: string[] = [];
      for (let i = 0; i < segs.length; i++) {
        const curr = segs[i]!;
        const next = segs[(i + 1) % segs.length];
        if (i === 0) {
          parts.push(`M${curr.anchor.x},${curr.anchor.y}`);
        }
        if (curr.handleOut && next) {
          parts.push(`C${curr.handleOut.x},${curr.handleOut.y} ${next.handleIn?.x ?? next.anchor.x},${next.handleIn?.y ?? next.anchor.y} ${next.anchor.x},${next.anchor.y}`);
        } else if (next && (subpath.closed || i < segs.length - 1)) {
          parts.push(`L${next.anchor.x},${next.anchor.y}`);
        }
      }
      if (subpath.closed) parts.push('Z');
      return parts.join(' ');
    }).filter(Boolean).join(' ');
  }
  const segs = shape.pathSegments;
  if (segs.length === 0) {
    return shape.points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`).join(' ');
  }
  const parts: string[] = [];
  for (let i = 0; i < segs.length; i++) {
    const curr = segs[i]!;
    const next = segs[(i + 1) % segs.length];
    if (i === 0) {
      parts.push(`M${curr.anchor.x},${curr.anchor.y}`);
    }
    if (curr.handleOut && next) {
      parts.push(`C${curr.handleOut.x},${curr.handleOut.y} ${next.handleIn?.x ?? next.anchor.x},${next.handleIn?.y ?? next.anchor.y} ${next.anchor.x},${next.anchor.y}`);
    } else if (next && (shape.closed || i < segs.length - 1)) {
      parts.push(`L${next.anchor.x},${next.anchor.y}`);
    }
  }
  if (shape.closed) parts.push('Z');
  return parts.join(' ');
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function dist(px: number, py: number, x: number, y: number): number {
  return Math.sqrt((px - x) ** 2 + (py - y) ** 2);
}

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return dist(px, py, ax, ay);
  let t = ((px - ax) * dx + (py - ay) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return dist(px, py, ax + t * dx, ay + t * dy);
}

/** Ray-casting point-in-polygon test for filled shape hit detection */
function pointInPolygon(px: number, py: number, poly: Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i]!.x, yi = poly[i]!.y;
    const xj = poly[j]!.x, yj = poly[j]!.y;
    if ((yi > py) !== (yj > py) && px < (xj - xi) * (py - yi) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}
