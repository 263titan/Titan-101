// ─────────────────────────────────────────────────────────────────────────────
// PlotSync Design Studio — Vector Path Operations Engine
// Powers Combine, Weld (Union), Intersect, Trim, Simplify, Front Minus Back,
// and Back Minus Front for vinyl cutting and plotters.
// ─────────────────────────────────────────────────────────────────────────────

import { engineBridge } from './engine-bridge.js';
import {
  type CanvasShape,
  type Point2D,
  type PathSegment,
  type Subpath,
  pathToSvgD,
  createPathShape,
} from './canvas-operations.js';

export type BooleanOp = 'combine' | 'weld' | 'intersect' | 'trim' | 'frontMinusBack' | 'backMinusFront';

export interface PathShape {
  id: string;
  type: 'path';
  pathData: string;
  fill: string;
  fillRule?: 'evenodd' | 'nonzero';
  stroke: string;
  strokeWidth: number;
  x: number;
  y: number;
  zIndex?: number;
}

// ── Douglas-Peucker Simplification ──────────────────────────────────────────

/**
 * Douglas-Peucker algorithm to reduce node bloat for smooth plotter / vinyl cutting.
 */
export function douglasPeucker(points: Point2D[], tolerance: number = 0.5): Point2D[] {
  if (points.length <= 2) return [...points];

  const sqDist = (p1: Point2D, p2: Point2D) => (p1.x - p2.x) ** 2 + (p1.y - p2.y) ** 2;

  const sqDistToSegment = (p: Point2D, a: Point2D, b: Point2D) => {
    const l = sqDist(a, b);
    if (l === 0) return sqDist(p, a);
    let t = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l;
    t = Math.max(0, Math.min(1, t));
    return sqDist(p, { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) });
  };

  const rdp = (pts: Point2D[], first: number, last: number, tol: number, keep: boolean[]): void => {
    let maxDist = 0;
    let maxIdx = first;
    for (let i = first + 1; i < last; i++) {
      const d = sqDistToSegment(pts[i]!, pts[first]!, pts[last]!);
      if (d > maxDist) {
        maxDist = d;
        maxIdx = i;
      }
    }
    if (maxDist > tol * tol) {
      keep[maxIdx] = true;
      rdp(pts, first, maxIdx, tol, keep);
      rdp(pts, maxIdx, last, tol, keep);
    }
  };

  const keep = new Array(points.length).fill(false);
  keep[0] = true;
  keep[points.length - 1] = true;
  rdp(points, 0, points.length - 1, tolerance, keep);

  return points.filter((_, i) => keep[i]);
}

/**
 * Simplifies an SVG path data string using Douglas-Peucker polyline reduction.
 */
export function simplifyPathData(pathData: string, tolerance: number = 0.5): string {
  if (!pathData) return '';
  const pts = parseSvgPathToPoints(pathData);
  if (pts.length <= 2) return pathData;
  const simplified = douglasPeucker(pts, tolerance);
  return pointsToSvgPath(simplified);
}

/**
 * Extracts point coordinates from standard SVG path d strings.
 */
export function parseSvgPathToPoints(d: string): Point2D[] {
  const points: Point2D[] = [];
  const regex = /([MLHVCSQTAZ])([^MLHVCSQTAZ]*)/gi;
  let match: RegExpExecArray | null;
  let currX = 0;
  let currY = 0;

  while ((match = regex.exec(d)) !== null) {
    const cmd = match[1]!;
    const args = match[2]!
      .trim()
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number);

    switch (cmd.toUpperCase()) {
      case 'M':
      case 'L':
        for (let i = 0; i < args.length; i += 2) {
          currX = cmd === cmd.toLowerCase() ? currX + args[i]! : args[i]!;
          currY = cmd === cmd.toLowerCase() ? currY + args[i + 1]! : args[i + 1]!;
          points.push({ x: currX, y: currY });
        }
        break;
      case 'H':
        for (const arg of args) {
          currX = cmd === 'h' ? currX + arg : arg;
          points.push({ x: currX, y: currY });
        }
        break;
      case 'V':
        for (const arg of args) {
          currY = cmd === 'v' ? currY + arg : arg;
          points.push({ x: currX, y: currY });
        }
        break;
      case 'C':
        for (let i = 0; i < args.length; i += 6) {
          currX = cmd === 'c' ? currX + args[i + 4]! : args[i + 4]!;
          currY = cmd === 'c' ? currY + args[i + 5]! : args[i + 5]!;
          points.push({ x: currX, y: currY });
        }
        break;
      case 'Z':
        if (points.length > 0) {
          points.push({ x: points[0]!.x, y: points[0]!.y });
        }
        break;
    }
  }

  return points;
}

/**
 * Converts an array of points into an SVG path d string.
 */
export function pointsToSvgPath(pts: Point2D[], closed: boolean = true): string {
  if (pts.length === 0) return '';
  let d = `M ${pts[0]!.x.toFixed(3)} ${pts[0]!.y.toFixed(3)}`;
  for (let i = 1; i < pts.length; i++) {
    d += ` L ${pts[i]!.x.toFixed(3)} ${pts[i]!.y.toFixed(3)}`;
  }
  if (closed) d += ' Z';
  return d;
}

// ── Polygon Conversion Helper ───────────────────────────────────────────────

export function shapeToPolygonPoints(shape: CanvasShape): Point2D[] {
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
      if (shape.pathSegments && shape.pathSegments.length > 0) {
        return shape.pathSegments.map((s) => s.anchor);
      }
      if (shape.points && shape.points.length > 0) {
        return shape.points;
      }
      if (shape.pathData) {
        return parseSvgPathToPoints(shape.pathData);
      }
      return [
        { x: shape.x, y: shape.y },
        { x: shape.x + shape.width, y: shape.y },
        { x: shape.x + shape.width, y: shape.y + shape.height },
        { x: shape.x, y: shape.y + shape.height },
      ];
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

// ── Native or JS Polygon Clipping ──────────────────────────────────────────

function runClipping(op: 'union' | 'subtract' | 'intersect' | 'xor', polyA: Point2D[], polyB: Point2D[]): Point2D[][] {
  return engineBridge.booleanOperation(polyA, polyB, op);
}

// ── Execute Vector Path Operation on Canvas Shapes ─────────────────────────

export function executePathOperationOnShapes(
  op: BooleanOp,
  shapes: CanvasShape[]
): CanvasShape | null {
  if (shapes.length === 0) return null;
  if (shapes.length === 1 && op !== 'combine') return shapes[0]!;

  const primary = shapes[0]!;
  const layerId = primary.layerId;
  const stroke = primary.stroke || '#000000';
  const fill = primary.fill && primary.fill !== 'transparent' ? primary.fill : '#1a1a2e';
  const strokeWidth = primary.strokeWidth || 1;

  // ── 1. Combine ───────────────────────────────────────────────────────────
  if (op === 'combine') {
    const allSubpaths: Subpath[] = [];

    for (const shape of shapes) {
      if (shape.subpaths && shape.subpaths.length > 0) {
        allSubpaths.push(...shape.subpaths);
      } else if (shape.type === 'path' && shape.pathSegments && shape.pathSegments.length > 0) {
        allSubpaths.push({ segments: shape.pathSegments, closed: shape.closed });
      } else {
        const poly = shapeToPolygonPoints(shape);
        allSubpaths.push({
          segments: poly.map((p) => ({ anchor: p, handleIn: null, handleOut: null })),
          closed: true,
        });
      }
    }

    if (allSubpaths.length === 0) return null;

    const allAnchors = allSubpaths.flatMap((sp) => sp.segments.map((s) => s.anchor));
    const minX = Math.min(...allAnchors.map((p) => p.x));
    const minY = Math.min(...allAnchors.map((p) => p.y));
    const maxX = Math.max(...allAnchors.map((p) => p.x));
    const maxY = Math.max(...allAnchors.map((p) => p.y));
    const firstSubpath = allSubpaths[0]!;

    const combined: CanvasShape = {
      id: `path-op-combine-${Date.now()}`,
      type: 'path',
      layerId,
      x: Number.isFinite(minX) ? minX : 0,
      y: Number.isFinite(minY) ? minY : 0,
      width: Math.max(1, Number.isFinite(maxX - minX) ? maxX - minX : 1),
      height: Math.max(1, Number.isFinite(maxY - minY) ? maxY - minY : 1),
      rotation: 0,
      points: allAnchors,
      pathSegments: firstSubpath.segments,
      subpaths: allSubpaths,
      pathData: allSubpaths.map((sp) => pointsToSvgPath(sp.segments.map((s) => s.anchor), sp.closed)).join(' '),
      closed: firstSubpath.closed,
      text: `Combined (${shapes.length})`,
      fontSize: 14,
      fontFamily: 'Inter, sans-serif',
      stroke,
      fill,
      fillRule: 'evenodd',
      strokeWidth,
      opacity: 1,
    };
    return combined;
  }

  // ── Shapes in document order: bottom-most is back (index 0), top-most is front (last) ──
  const backShape = shapes[0]!;
  const frontShape = shapes[shapes.length - 1]!;

  const backPoly = shapeToPolygonPoints(backShape);
  const frontPoly = shapeToPolygonPoints(frontShape);

  let resultPolys: Point2D[][] = [];
  let fillRule: 'evenodd' | 'nonzero' = 'nonzero';

  switch (op) {
    case 'weld': {
      // UNION: Merge overlapping shapes into one outline
      let current = shapeToPolygonPoints(shapes[0]!);
      for (let i = 1; i < shapes.length; i++) {
        const next = shapeToPolygonPoints(shapes[i]!);
        const welded = runClipping('union', current, next);
        if (welded.length > 0 && welded[0]!.length >= 3) {
          current = welded[0]!;
        }
      }
      resultPolys = [current];
      fillRule = 'nonzero';
      break;
    }

    case 'intersect': {
      // INTERSECTION: Keep only overlapping geometry
      let current = shapeToPolygonPoints(shapes[0]!);
      for (let i = 1; i < shapes.length; i++) {
        const next = shapeToPolygonPoints(shapes[i]!);
        const inter = runClipping('intersect', current, next);
        if (inter.length > 0 && inter[0]!.length >= 3) {
          current = inter[0]!;
        } else {
          return null; // Empty intersection
        }
      }
      resultPolys = [current];
      fillRule = 'nonzero';
      break;
    }

    case 'frontMinusBack': {
      // Difference: Front shape minus Back shape
      resultPolys = runClipping('subtract', frontPoly, backPoly);
      fillRule = 'nonzero';
      break;
    }

    case 'backMinusFront': {
      // Difference: Back shape minus Front shape
      resultPolys = runClipping('subtract', backPoly, frontPoly);
      fillRule = 'nonzero';
      break;
    }

    case 'trim': {
      // Trim: Cut the front shape's footprint out of the back shape
      resultPolys = runClipping('subtract', backPoly, frontPoly);
      fillRule = 'evenodd';
      break;
    }
  }

  if (resultPolys.length === 0 || resultPolys[0]!.length < 3) {
    return null;
  }

  const primaryPoly = resultPolys[0]!;
  const allSubpaths: Subpath[] = resultPolys.map((poly) => ({
    segments: poly.map((p) => ({ anchor: p, handleIn: null, handleOut: null })),
    closed: true,
  }));

  const allPoints = resultPolys.flat();
  const minX = Math.min(...allPoints.map((p) => p.x));
  const minY = Math.min(...allPoints.map((p) => p.y));
  const maxX = Math.max(...allPoints.map((p) => p.x));
  const maxY = Math.max(...allPoints.map((p) => p.y));

  const resultShape: CanvasShape = {
    id: `path-op-${op}-${Date.now()}`,
    type: 'path',
    layerId,
    x: Number.isFinite(minX) ? minX : 0,
    y: Number.isFinite(minY) ? minY : 0,
    width: Math.max(1, Number.isFinite(maxX - minX) ? maxX - minX : 1),
    height: Math.max(1, Number.isFinite(maxY - minY) ? maxY - minY : 1),
    rotation: 0,
    points: allPoints,
    pathSegments: primaryPoly.map((p) => ({ anchor: p, handleIn: null, handleOut: null })),
    subpaths: allSubpaths,
    pathData: resultPolys.map((poly) => pointsToSvgPath(poly, true)).join(' '),
    closed: true,
    text: '',
    fontSize: 14,
    fontFamily: 'Inter, sans-serif',
    stroke,
    fill,
    fillRule,
    strokeWidth,
    opacity: 1,
  };

  return resultShape;
}
