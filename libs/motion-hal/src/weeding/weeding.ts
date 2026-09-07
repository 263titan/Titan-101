// ─────────────────────────────────────────────────────────────────────────────
// Vinyl Weeding Geometry
// Auto-weed borders, corridor split lines, and inner-cavity relief slits.
// All geometry is absolute canvas millimetres (y-down) — the spooler's native
// artwork contract — so weed output drops straight into SpoolerContour input.
// ─────────────────────────────────────────────────────────────────────────────

import type { Point2 } from '../kinematics/blade-offset.js';
export type { Point2 } from '../kinematics/blade-offset.js';

export interface BoundsMm {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface ItemBounds extends BoundsMm {
  id: string;
}

/** Union bounding box of every item, expanded by the weed margin. */
export function computeWeedBorder(items: ItemBounds[], marginMm: number): BoundsMm {
  if (items.length === 0) throw new Error('computeWeedBorder requires at least one item');
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const item of items) {
    minX = Math.min(minX, item.minX);
    minY = Math.min(minY, item.minY);
    maxX = Math.max(maxX, item.maxX);
    maxY = Math.max(maxY, item.maxY);
  }
  return {
    minX: minX - marginMm,
    minY: minY - marginMm,
    maxX: maxX + marginMm,
    maxY: maxY + marginMm,
  };
}

export interface WeedLine {
  orientation: 'horizontal' | 'vertical';
  /** Corridor centre coordinate (Y for horizontal lines, X for vertical). */
  positionMm: number;
  startMm: number;
  endMm: number;
}

export interface WeedSplitOptions {
  /** Smallest walkable corridor worth splitting, mm (default 4). */
  minCorridorMm?: number;
  horizontal?: boolean;
  vertical?: boolean;
  /** Clamp line ends inward from the frame edge, mm (default 0 = flush). */
  insetMm?: number;
}

interface Interval {
  start: number;
  end: number;
}

function mergeIntervals(intervals: Interval[]): Interval[] {
  const sorted = [...intervals].sort((a, b) => a.start - b.start);
  const merged: Interval[] = [];
  for (const interval of sorted) {
    const last = merged[merged.length - 1];
    if (last && interval.start <= last.end) {
      last.end = Math.max(last.end, interval.end);
    } else {
      merged.push({ ...interval });
    }
  }
  return merged;
}

function corridorCentres(
  frameStart: number,
  frameEnd: number,
  occupied: Interval[],
  minCorridorMm: number,
): number[] {
  const centres: number[] = [];
  let cursor = frameStart;
  for (const interval of occupied) {
    if (interval.start - cursor >= minCorridorMm) {
      centres.push((cursor + interval.start) / 2);
    }
    cursor = Math.max(cursor, interval.end);
  }
  if (frameEnd - cursor >= minCorridorMm) {
    centres.push((cursor + frameEnd) / 2);
  }
  return centres;
}

/**
 * Split lines through blank corridors between items, so waste vinyl peels
 * off in strips instead of tearing fine detail. Corridors are detected per
 * axis from item bounding boxes; lines span the weed frame.
 */
export function computeWeedSplitLines(
  frame: BoundsMm,
  items: ItemBounds[],
  options: WeedSplitOptions = {},
): WeedLine[] {
  const minCorridorMm = options.minCorridorMm ?? 4;
  const insetMm = options.insetMm ?? 0;
  const lines: WeedLine[] = [];

  const pushAxis = (
    orientation: WeedLine['orientation'],
    enabled: boolean | undefined,
    fixedStart: number,
    fixedEnd: number,
    scanStart: number,
    scanEnd: number,
    intervals: Interval[],
  ) => {
    if (!enabled) return;
    const insetStart = fixedStart + insetMm;
    const insetEnd = fixedEnd - insetMm;
    if (insetEnd <= insetStart) return;
    for (const centre of corridorCentres(scanStart, scanEnd, intervals, minCorridorMm)) {
      // Skip corridors hugging the frame edge — the border already separates them.
      if (centre - scanStart < minCorridorMm || scanEnd - centre < minCorridorMm) continue;
      lines.push({ orientation, positionMm: centre, startMm: insetStart, endMm: insetEnd });
    }
  };

  pushAxis('horizontal', options.horizontal, frame.minX, frame.maxX, frame.minY, frame.maxY,
    mergeIntervals(items.map((i) => ({ start: i.minY, end: i.maxY }))));
  pushAxis('vertical', options.vertical, frame.minY, frame.maxY, frame.minX, frame.maxX,
    mergeIntervals(items.map((i) => ({ start: i.minX, end: i.maxX }))));

  // Deterministic ordering: horizontals top-to-bottom, then verticals left-to-right.
  return lines.sort((a, b) =>
    a.orientation === b.orientation
      ? a.positionMm - b.positionMm
      : a.orientation === 'horizontal' ? -1 : 1,
  );
}

export interface InnerSlitOptions {
  /** Cavities smaller than this are left alone, mm² (default 150). */
  minAreaMm2?: number;
  /** Fraction of the centroid-to-wall ray used for each slit half (default 0.7). */
  reachFraction?: number;
}

export interface InnerSlit {
  a: Point2;
  b: Point2;
}

function polygonArea(points: Point2[]): number {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i]!;
    const q = points[(i + 1) % points.length]!;
    area += p.x * q.y - q.x * p.y;
  }
  return Math.abs(area) / 2;
}

function polygonCentroid(points: Point2[]): Point2 {
  let cx = 0;
  let cy = 0;
  for (const p of points) {
    cx += p.x;
    cy += p.y;
  }
  return { x: cx / points.length, y: cy / points.length };
}

/** Smallest positive ray parameter t ≥ 0 where c + t·d hits segment (p0→p1). */
function raySegmentParameter(c: Point2, dx: number, dy: number, p0: Point2, p1: Point2): number | null {
  const ex = p1.x - p0.x;
  const ey = p1.y - p0.y;
  const denom = dx * ey - dy * ex;
  if (Math.abs(denom) < 1e-12) return null;
  const t = ((p0.x - c.x) * ey - (p0.y - c.y) * ex) / denom;
  const u = ((p0.x - c.x) * dy - (p0.y - c.y) * dx) / denom;
  if (t >= 0 && u >= 0 && u <= 1) return t;
  return null;
}

/** Distance from point c to the loop wall along unit direction (dx,dy). */
function rayDistanceToLoop(c: Point2, dx: number, dy: number, loop: Point2[]): number | null {
  let best: number | null = null;
  for (let i = 0; i < loop.length; i++) {
    const t = raySegmentParameter(c, dx, dy, loop[i]!, loop[(i + 1) % loop.length]!);
    if (t !== null && (best === null || t < best)) best = t;
  }
  return best;
}

/**
 * Micro-slits inside enclosed cavities (the counters of O, B, R, 8…) so the
 * centre vinyl can be picked out without dragging a hook across the stroke.
 *
 * Heuristic (documented limitation): each CLOSED loop with sufficient area
 * gets one straight slit through its centroid, oriented along the cavity's
 * longer bounding dimension, clipped to 70% of the wall distance on both
 * sides so the blade never crosses the stroke. Loops here are the raw
 * counter outlines (e.g. path subpaths reversed out of the glyph).
 */
export function computeInnerWeedSlits(
  loops: Point2[][],
  options: InnerSlitOptions = {},
): InnerSlit[] {
  const minAreaMm2 = options.minAreaMm2 ?? 150;
  const reachFraction = Math.min(0.95, Math.max(0.1, options.reachFraction ?? 0.7));
  const slits: InnerSlit[] = [];

  for (const loop of loops) {
    if (loop.length < 3) continue;
    if (polygonArea(loop) < minAreaMm2) continue;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of loop) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    }
    const along = maxX - minX >= maxY - minY ? { x: 1, y: 0 } : { x: 0, y: 1 };
    const c = polygonCentroid(loop);

    const forward = rayDistanceToLoop(c, along.x, along.y, loop);
    const backward = rayDistanceToLoop(c, -along.x, -along.y, loop);
    if (forward === null || backward === null) continue;

    const reachF = forward * reachFraction;
    const reachB = backward * reachFraction;
    if (reachF + reachB < 1) continue;

    slits.push({
      a: { x: c.x - along.x * reachB, y: c.y - along.y * reachB },
      b: { x: c.x + along.x * reachF, y: c.y + along.y * reachF },
    });
  }
  return slits;
}

/** Convert weed primitives into spooler-ready line contours (machine input). */
export function weedGeometryToSegments(
  frame: BoundsMm | null,
  lines: WeedLine[],
  slits: InnerSlit[],
): Point2[][] {
  const polylines: Point2[][] = [];
  if (frame) {
    polylines.push([
      { x: frame.minX, y: frame.minY },
      { x: frame.maxX, y: frame.minY },
      { x: frame.maxX, y: frame.maxY },
      { x: frame.minX, y: frame.maxY },
      { x: frame.minX, y: frame.minY },
    ]);
  }
  for (const line of lines) {
    polylines.push(
      line.orientation === 'horizontal'
        ? [{ x: line.startMm, y: line.positionMm }, { x: line.endMm, y: line.positionMm }]
        : [{ x: line.positionMm, y: line.startMm }, { x: line.positionMm, y: line.endMm }],
    );
  }
  for (const slit of slits) {
    polylines.push([{ x: slit.a.x, y: slit.a.y }, { x: slit.b.x, y: slit.b.y }]);
  }
  return polylines;
}
