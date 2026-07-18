// ─────────────────────────────────────────────────────────────────────────────
// PlotSync Design Studio — Pen Tool Engine v2
// Advanced pen tool: click corners, drag curves, rubber band preview,
// segment bending, anchor node switching, auto-smoothing, predictive
// ghosting, micro-animation state, and snapping guides.
//
// Clothoid-inspired auto-smoothing via Catmull-Rom → Bézier conversion.
// B(t) = (1-t)³P₀ + 3(1-t)²tP₁ + 3(1-t)t²P₂ + t³P₃
// ─────────────────────────────────────────────────────────────────────────────

import type { Point2D, PathSegment, ControlPoint } from './canvas-operations.js';

// ── Constants ────────────────────────────────────────────────────────────────

const ANCHOR_SIZE = 5;
const HANDLE_RADIUS = 3.5;
const CLOSE_HIT_RADIUS = 8;
const SEGMENT_HIT_TOLERANCE = 12;
export const RUBBER_BAND_DASH = '6 4';

// ── Animation State ──────────────────────────────────────────────────────────

export interface MicroAnimState {
  /** Timestamp when anchor was first hovered (for pulse animation) */
  anchorHoverStart: number;
  /** Timestamp when segment was first hovered (for glow animation) */
  segmentHoverStart: number;
  /** 0-1 progress of the closing indicator ring animation */
  closeProgress: number;
  /** Timestamp of last animation frame for time-based increments */
  lastFrameTime: number;
}

// ── Snap Guides ──────────────────────────────────────────────────────────────

export interface SnapGuide {
  /** Start and end points of the guide line */
  start: Point2D;
  end: Point2D;
  /** Type of guide for visual styling */
  type: 'parallel' | 'perpendicular' | 'tangent' | 'angle' | 'baseline';
  /** Angle in radians for angle guides */
  angle?: number;
}

// ── Pen State ────────────────────────────────────────────────────────────────

export interface PenToolState {
  active: boolean;
  points: PathSegment[];
  draggingIndex: number;
  isDragging: boolean;
  mousePos: Point2D;
  isHoveringFirst: boolean;

  /** Node mode: index of anchor being hovered for switching */
  nodeHoverIndex: number;
  /** Node mode: whether an anchor is being dragged (spacebar move) */
  nodeDragIndex: number;

  /** Segment bending state */
  bendSegmentIndex: number;
  bendT: number;
  bendStart: Point2D;

  /** Predictive ghost path points (sampled Bézier curve) */
  ghostPath: Point2D[];

  /** Auto-smoothing enabled (toggle with 'A' key) */
  autoSmooth: boolean;

  /** Snap guides for the current cursor position */
  snapGuides: SnapGuide[];

  /** Micro-animation timestamps */
  anim: MicroAnimState;

  /** Cursor velocity for predictive ghosting */
  velocity: Point2D;
  /** Last mouse position for velocity calculation */
  lastMousePos: Point2D;
  /** Timestamp of last mouse move */
  lastMoveTime: number;
}

export function createPenToolState(): PenToolState {
  return {
    active: false,
    points: [],
    draggingIndex: -1,
    isDragging: false,
    mousePos: { x: 0, y: 0 },
    isHoveringFirst: false,
    nodeHoverIndex: -1,
    nodeDragIndex: -1,
    bendSegmentIndex: -1,
    bendT: 0,
    bendStart: { x: 0, y: 0 },
    ghostPath: [],
    autoSmooth: true,
    snapGuides: [],
    anim: { anchorHoverStart: 0, segmentHoverStart: 0, closeProgress: 0, lastFrameTime: 0 },
    velocity: { x: 0, y: 0 },
    lastMousePos: { x: 0, y: 0 },
    lastMoveTime: 0,
  };
}

// ── Auto-Smoothing (Clothoid-inspired) ───────────────────────────────────────

/**
 * Convert a series of anchors into smooth Bézier segments using Catmull-Rom
 * interpolation. This approximates clothoid-like curvature continuity (G²).
 */
export function autoSmoothPath(points: PathSegment[], tension = 0.4): PathSegment[] {
  if (points.length < 3) return points;

  const n = points.length;
  const result = points.map(p => ({ ...p }));

  for (let i = 0; i < n; i++) {
    const prev = points[(i - 1 + n) % n]!;
    const curr = points[i]!;
    const next = points[(i + 1) % n]!;

    // Tangent direction from prev to next
    const dx = next.anchor.x - prev.anchor.x;
    const dy = next.anchor.y - prev.anchor.y;

    // Handle length scaled by distance to neighbors and tension
    const dPrev = dist(curr.anchor, prev.anchor);
    const dNext = dist(curr.anchor, next.anchor);
    const handleLen = Math.min(dPrev, dNext) * tension;

    if (handleLen > 0.5) {
      const angle = Math.atan2(dy, dx);
      result[i] = {
        anchor: { ...curr.anchor },
        handleIn: {
          x: curr.anchor.x - handleLen * Math.cos(angle),
          y: curr.anchor.y - handleLen * Math.sin(angle),
        },
        handleOut: {
          x: curr.anchor.x + handleLen * Math.cos(angle),
          y: curr.anchor.y + handleLen * Math.sin(angle),
        },
      };
    } else {
      result[i] = { anchor: { ...curr.anchor }, handleIn: null, handleOut: null };
    }
  }
  return result;
}

// ── Predictive Ghost Path ────────────────────────────────────────────────────

/**
 * Generate a ghost (preview) path for the next segment using cursor velocity
 * and Catmull-Rom interpolation to predict ideal handle placement.
 */
export function computeGhostPath(
  points: PathSegment[], mousePos: Point2D, velocity: Point2D
): Point2D[] {
  if (points.length === 0) return [];

  const last = points[points.length - 1]!;
  const lastAnchor = last.anchor;

  // Predicted handle out based on velocity direction
  const velMag = Math.sqrt(velocity.x * velocity.x + velocity.y * velocity.y);
  let predictedHandleOut = last.handleOut;

  if (velMag > 1) {
    const handleLen = Math.min(velMag * 0.3, 60);
    const angle = Math.atan2(velocity.y, velocity.x);
    predictedHandleOut = {
      x: lastAnchor.x + handleLen * Math.cos(angle),
      y: lastAnchor.y + handleLen * Math.sin(angle),
    };
  }

  // Predicted handle in (mirror of handle out, or based on velocity)
  const predictedHandleIn = {
    x: 2 * mousePos.x - (predictedHandleOut?.x ?? lastAnchor.x),
    y: 2 * mousePos.y - (predictedHandleOut?.y ?? lastAnchor.y),
  };

  // Sample the predicted Bézier curve
  const samples: Point2D[] = [];
  const cp1 = predictedHandleOut ?? lastAnchor;
  const cp2 = predictedHandleIn;
  const steps = 16;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    samples.push({
      x: u * u * u * lastAnchor.x + 3 * u * u * t * cp1.x + 3 * u * t * t * cp2.x + t * t * t * mousePos.x,
      y: u * u * u * lastAnchor.y + 3 * u * u * t * cp1.y + 3 * u * t * t * cp2.y + t * t * t * mousePos.y,
    });
  }
  return samples;
}

// ── Segment Bending ──────────────────────────────────────────────────────────

/** Hit-test a Bézier segment for bending interaction */
export function hitTestSegment(
  mouse: Point2D, points: PathSegment[], tolerance: number
): { segIndex: number; t: number } | null {
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i]!.anchor;
    const p1 = points[i]!.handleOut ?? p0;
    const p2 = points[i + 1]!.handleIn ?? points[i + 1]!.anchor;
    const p3 = points[i + 1]!.anchor;

    const result = closestPointOnCubicBezier(mouse, p0, p1, p2, p3);
    if (result.dist <= tolerance) {
      return { segIndex: i, t: result.t };
    }
  }
  // Check closing segment
  if (points.length > 2) {
    const last = points[points.length - 1]!;
    const first = points[0]!;
    const p0 = last.anchor;
    const p1 = last.handleOut ?? p0;
    const p2 = first.handleIn ?? first.anchor;
    const p3 = first.anchor;
    const result = closestPointOnCubicBezier(mouse, p0, p1, p2, p3);
    if (result.dist <= tolerance) {
      return { segIndex: points.length - 1, t: result.t };
    }
  }
  return null;
}

/** Find the closest point on a cubic Bézier curve to a given point */
function closestPointOnCubicBezier(
  mouse: Point2D, p0: Point2D, p1: Point2D, p2: Point2D, p3: Point2D
): { t: number; dist: number; point: Point2D } {
  const steps = 32;
  let bestT = 0;
  let bestDist = Infinity;
  let bestPoint = p0;

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const pt = cubicBezierPoint(p0, p1, p2, p3, t);
    const d = dist(mouse, pt);
    if (d < bestDist) {
      bestDist = d;
      bestT = t;
      bestPoint = pt;
    }
  }

  // Refine with binary search
  let lo = Math.max(0, bestT - 1 / steps);
  let hi = Math.min(1, bestT + 1 / steps);
  for (let i = 0; i < 16; i++) {
    const mid1 = lo + (hi - lo) * 0.333;
    const mid2 = lo + (hi - lo) * 0.667;
    const d1 = dist(mouse, cubicBezierPoint(p0, p1, p2, p3, mid1));
    const d2 = dist(mouse, cubicBezierPoint(p0, p1, p2, p3, mid2));
    if (d1 < d2) { hi = mid2; bestT = mid1; bestDist = d1; }
    else { lo = mid1; bestT = mid2; bestDist = d2; }
  }

  return { t: bestT, dist: bestDist, point: cubicBezierPoint(p0, p1, p2, p3, bestT) };
}

function cubicBezierPoint(
  p0: Point2D, p1: Point2D, p2: Point2D, p3: Point2D, t: number
): Point2D {
  const u = 1 - t;
  return {
    x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
    y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
  };
}

/** Bend a path segment by adjusting control points to pass through target at t */
export function bendSegment(
  points: PathSegment[], segIndex: number, t: number, target: Point2D
): PathSegment[] {
  if (segIndex < 0 || segIndex >= points.length - 1) return points;

  const result = points.map(p => ({
    ...p,
    handleIn: p.handleIn ? { ...p.handleIn } : null,
    handleOut: p.handleOut ? { ...p.handleOut } : null,
  }));

  const seg0 = result[segIndex]!;
  const seg1 = result[segIndex + 1]!;
  const p0 = seg0.anchor;
  const p3 = seg1.anchor;

  // We adjust the two control points so the curve passes through target at t
  // B(t) = (1-t)³P₀ + 3(1-t)²t·C₁ + 3(1-t)t²·C₂ + t³P₃ = target
  // Solve for C₁ and C₂ (2 unknowns, 2 equations)
  const u = 1 - t;
  const u2t = 3 * u * u * t;
  const ut2 = 3 * u * t * t;

  if (u2t < 0.001 || ut2 < 0.001) return result;

  // Simple approach: distribute the bend equally between the two handles
  const baseX = u * u * u * p0.x + t * t * t * p3.x;
  const baseY = u * u * u * p0.y + t * t * t * p3.y;
  const deltaX = target.x - baseX;
  const deltaY = target.y - baseY;

  const ratio = u2t / (u2t + ut2);
  const c1ShiftX = deltaX * ratio / u2t;
  const c1ShiftY = deltaY * ratio / u2t;
  const c2ShiftX = deltaX * (1 - ratio) / ut2;
  const c2ShiftY = deltaY * (1 - ratio) / ut2;

  seg0.handleOut = {
    x: (seg0.handleOut?.x ?? p0.x) + c1ShiftX,
    y: (seg0.handleOut?.y ?? p0.y) + c1ShiftY,
  };
  seg1.handleIn = {
    x: (seg1.handleIn?.x ?? p3.x) + c2ShiftX,
    y: (seg1.handleIn?.y ?? p3.y) + c2ShiftY,
  };

  return result;
}

// ── Node Conversion ──────────────────────────────────────────────────────────

/** Convert an anchor between corner (no handles) and smooth (with handles) */
export function toggleNodeSmooth(
  points: PathSegment[], index: number
): PathSegment[] {
  if (index < 0 || index >= points.length) return points;

  const seg = points[index]!;
  const result = points.map(p => ({
    ...p,
    handleIn: p.handleIn ? { ...p.handleIn } : null,
    handleOut: p.handleOut ? { ...p.handleOut } : null,
  }));

  if (seg.handleIn || seg.handleOut) {
    // Has handles → convert to corner
    result[index] = { anchor: { ...seg.anchor }, handleIn: null, handleOut: null };
  } else {
    // Corner → convert to smooth using adjacent points
    const n = points.length;
    const prev = points[(index - 1 + n) % n]!;
    const next = points[(index + 1) % n]!;

    const dx = next.anchor.x - prev.anchor.x;
    const dy = next.anchor.y - prev.anchor.y;
    const angle = Math.atan2(dy, dx);
    const len = Math.min(dist(seg.anchor, prev.anchor), dist(seg.anchor, next.anchor)) * 0.3;

    result[index] = {
      anchor: { ...seg.anchor },
      handleIn: {
        x: seg.anchor.x - len * Math.cos(angle),
        y: seg.anchor.y - len * Math.sin(angle),
      },
      handleOut: {
        x: seg.anchor.x + len * Math.cos(angle),
        y: seg.anchor.y + len * Math.sin(angle),
      },
    };
  }
  return result;
}

// ── Snapping Guides ──────────────────────────────────────────────────────────

/** Compute snap guides for the current cursor position */
export function computeSnapGuides(
  mouse: Point2D, points: PathSegment[], prevPoint: Point2D | null
): SnapGuide[] {
  const guides: SnapGuide[] = [];
  if (!prevPoint) return guides;

  const angleSnapThreshold = 5 * (Math.PI / 180); // 5 degrees
  const parallelThreshold = 8 * (Math.PI / 180);

  // 1. Angle snap guides (0°, 45°, 90°, etc.)
  const dx = mouse.x - prevPoint.x;
  const dy = mouse.y - prevPoint.y;
  const angle = Math.atan2(dy, dx);
  const snapAngles = [0, Math.PI / 4, Math.PI / 2, 3 * Math.PI / 4, Math.PI, -Math.PI / 4, -Math.PI / 2, -3 * Math.PI / 4];

  for (const sa of snapAngles) {
    if (Math.abs(angle - sa) < angleSnapThreshold || Math.abs(angle - sa + 2 * Math.PI) < angleSnapThreshold || Math.abs(angle - sa - 2 * Math.PI) < angleSnapThreshold) {
      const guideLen = 200;
      guides.push({
        start: prevPoint,
        end: { x: prevPoint.x + guideLen * Math.cos(sa), y: prevPoint.y + guideLen * Math.sin(sa) },
        type: 'angle',
        angle: sa,
      });
    }
  }

  // 2. Parallel/perpendicular guides to previous segments
  for (let i = 0; i < points.length - 1; i++) {
    const segDx = points[i + 1]!.anchor.x - points[i]!.anchor.x;
    const segDy = points[i + 1]!.anchor.y - points[i]!.anchor.y;
    const segAngle = Math.atan2(segDy, segDx);

    // Check if current angle is parallel to this segment
    const angleDiff = Math.abs(angle - segAngle);
    const normalizedDiff = Math.min(angleDiff, Math.abs(angleDiff - Math.PI), Math.abs(angleDiff + Math.PI));
    if (normalizedDiff < parallelThreshold) {
      const guideLen = 150;
      guides.push({
        start: prevPoint,
        end: { x: prevPoint.x + guideLen * Math.cos(segAngle), y: prevPoint.y + guideLen * Math.sin(segAngle) },
        type: 'parallel',
        angle: segAngle,
      });
    }

    // Perpendicular check
    const perpAngle = segAngle + Math.PI / 2;
    const perpDiff = Math.abs(angle - perpAngle);
    const normPerpDiff = Math.min(perpDiff, Math.abs(perpDiff - Math.PI), Math.abs(perpDiff + Math.PI));
    if (normPerpDiff < parallelThreshold) {
      const guideLen = 150;
      guides.push({
        start: prevPoint,
        end: { x: prevPoint.x + guideLen * Math.cos(perpAngle), y: prevPoint.y + guideLen * Math.sin(perpAngle) },
        type: 'perpendicular',
        angle: perpAngle,
      });
    }
  }

  // 3. Baseline snap (horizontal/vertical from prev point)
  const hSnap = 8;
  if (Math.abs(dy) < hSnap && Math.abs(dx) > 10) {
    guides.push({
      start: { x: prevPoint.x - Math.sign(dx) * 20, y: prevPoint.y },
      end: { x: mouse.x + Math.sign(dx) * 40, y: prevPoint.y },
      type: 'baseline',
    });
  }
  if (Math.abs(dx) < hSnap && Math.abs(dy) > 10) {
    guides.push({
      start: { x: prevPoint.x, y: prevPoint.y - Math.sign(dy) * 20 },
      end: { x: prevPoint.x, y: mouse.y + Math.sign(dy) * 40 },
      type: 'baseline',
    });
  }

  return guides;
}

// ── Angle Constraint ─────────────────────────────────────────────────────────

/** Snap a handle angle to the nearest 45° increment when Shift is held */
export function constrainAngle(from: Point2D, to: Point2D, snap = true): Point2D {
  if (!snap) return to;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.sqrt(dx * dx + dy * dy);
  if (len < 0.5) return to;
  const angle = Math.atan2(dy, dx);
  const snapped = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
  return {
    x: from.x + len * Math.cos(snapped),
    y: from.y + len * Math.sin(snapped),
  };
}

// ── Handle Compute ───────────────────────────────────────────────────────────

export interface PenModifiers {
  shift: boolean;
  alt: boolean;
  space: boolean;
}

/** Compute handleOut from anchor toward mouse position with modifier support */
export function computeHandleOut(
  anchor: Point2D, mousePos: Point2D, mods: PenModifiers
): Point2D {
  let handleOut = mousePos;
  if (mods.shift) {
    handleOut = constrainAngle(anchor, mousePos, true);
  }
  return handleOut;
}

// ── Handle Mirror ────────────────────────────────────────────────────────────

export function mirrorHandle(anchor: Point2D, handleOut: Point2D): ControlPoint {
  return { x: 2 * anchor.x - handleOut.x, y: 2 * anchor.y - handleOut.y };
}

export function computeHandleIn(
  anchor: Point2D, handleOut: Point2D, alt: boolean
): ControlPoint {
  if (alt) {
    return { x: 2 * anchor.x - handleOut.x, y: 2 * anchor.y - handleOut.y };
  }
  return mirrorHandle(anchor, handleOut);
}

// ── Hit Testing ──────────────────────────────────────────────────────────────

export function hitTestFirstAnchor(mouse: Point2D, firstAnchor: Point2D, zoom: number): boolean {
  const r = CLOSE_HIT_RADIUS / zoom;
  const dx = mouse.x - firstAnchor.x;
  const dy = mouse.y - firstAnchor.y;
  return dx * dx + dy * dy <= r * r;
}

export function hitTestAnchor(mouse: Point2D, anchor: Point2D, zoom: number): boolean {
  const r = ANCHOR_SIZE / zoom;
  const half = r / 2;
  return Math.abs(mouse.x - anchor.x) <= half && Math.abs(mouse.y - anchor.y) <= half;
}

export function hitTestHandlePoint(mouse: Point2D, handle: Point2D, zoom: number): boolean {
  const r = HANDLE_RADIUS / zoom;
  const dx = mouse.x - handle.x;
  const dy = mouse.y - handle.y;
  return dx * dx + dy * dy <= r * r;
}

// ── SVG Helpers ──────────────────────────────────────────────────────────────

export function rubberBandD(lastAnchor: Point2D, mousePos: Point2D): string {
  return `M${lastAnchor.x},${lastAnchor.y} L${mousePos.x},${mousePos.y}`;
}

export function pathPreviewD(points: PathSegment[], closed: boolean): string {
  if (points.length < 2) return '';
  const parts: string[] = [];
  for (let i = 0; i < points.length; i++) {
    const seg = points[i]!;
    if (i === 0) {
      parts.push(`M${seg.anchor.x},${seg.anchor.y}`);
    } else {
      const prevSeg = points[i - 1]!;
      const cp1 = prevSeg.handleOut ?? prevSeg.anchor;
      const cp2 = seg.handleIn ?? seg.anchor;
      const isLine = cp1.x === prevSeg.anchor.x && cp1.y === prevSeg.anchor.y
                  && cp2.x === seg.anchor.x && cp2.y === seg.anchor.y;
      if (isLine) {
        parts.push(`L${seg.anchor.x},${seg.anchor.y}`);
      } else {
        parts.push(`C${cp1.x},${cp1.y} ${cp2.x},${cp2.y} ${seg.anchor.x},${seg.anchor.y}`);
      }
    }
  }
  if (closed && points.length > 2) {
    const last = points[points.length - 1]!;
    const first = points[0]!;
    const cp1 = last.handleOut ?? last.anchor;
    const cp2 = first.handleIn ?? first.anchor;
    const isLine = cp1.x === last.anchor.x && cp1.y === last.anchor.y
                && cp2.x === first.anchor.x && cp2.y === first.anchor.y;
    if (isLine) {
      parts.push('Z');
    } else {
      parts.push(`C${cp1.x},${cp1.y} ${cp2.x},${cp2.y} ${first.anchor.x},${first.anchor.y}Z`);
    }
  }
  return parts.join(' ');
}

/** Build SVG d attribute from ghost path sample points */
export function ghostPathD(samples: Point2D[]): string {
  if (samples.length === 0) return '';
  let d = `M${samples[0]!.x},${samples[0]!.y}`;
  for (let i = 1; i < samples.length; i++) {
    d += ` L${samples[i]!.x},${samples[i]!.y}`;
  }
  return d;
}

// ── Path Utilities ───────────────────────────────────────────────────────────

export function moveAnchor(seg: PathSegment, newAnchor: Point2D): PathSegment {
  const dx = newAnchor.x - seg.anchor.x;
  const dy = newAnchor.y - seg.anchor.y;
  return {
    ...seg,
    anchor: { ...newAnchor },
    handleIn: seg.handleIn ? { x: seg.handleIn.x + dx, y: seg.handleIn.y + dy } : null,
    handleOut: seg.handleOut ? { x: seg.handleOut.x + dx, y: seg.handleOut.y + dy } : null,
  };
}

export function penPathBounds(points: PathSegment[]): { x: number; y: number; width: number; height: number } | null {
  if (points.length === 0) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const seg of points) {
    minX = Math.min(minX, seg.anchor.x); minY = Math.min(minY, seg.anchor.y);
    maxX = Math.max(maxX, seg.anchor.x); maxY = Math.max(maxY, seg.anchor.y);
    if (seg.handleIn) {
      minX = Math.min(minX, seg.handleIn.x); minY = Math.min(minY, seg.handleIn.y);
      maxX = Math.max(maxX, seg.handleIn.x); maxY = Math.max(maxY, seg.handleIn.y);
    }
    if (seg.handleOut) {
      minX = Math.min(minX, seg.handleOut.x); minY = Math.min(minY, seg.handleOut.y);
      maxX = Math.max(maxX, seg.handleOut.x); maxY = Math.max(maxY, seg.handleOut.y);
    }
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

function dist(a: Point2D, b: Point2D): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

// ── Pen Sub-Tool Functions ─────────────────────────────────────────────────

/** Find the closest segment index to a point, within tolerance */
export function hitTestSegmentIndex(
  px: number, py: number, points: PathSegment[], tolerance: number, closed: boolean
): { segIndex: number; t: number } | null {
  let bestDist = tolerance;
  let bestResult: { segIndex: number; t: number } | null = null;
  const n = points.length;
  for (let i = 0; i < n; i++) {
    if (!closed && i === n - 1) break;
    const curr = points[i]!;
    const next = points[(i + 1) % n]!;
    // Sample the bezier
    for (let step = 0; step <= 20; step++) {
      const t1 = step / 20;
      const t2 = (step + 1) / 20;
      if (t2 > 1) break;
      const p1 = evalCubicBezier(curr.anchor, curr.handleOut ?? curr.anchor, next.handleIn ?? next.anchor, next.anchor, t1);
      const p2 = evalCubicBezier(curr.anchor, curr.handleOut ?? curr.anchor, next.handleIn ?? next.anchor, next.anchor, t2);
      const d = distToSeg(px, py, p1.x, p1.y, p2.x, p2.y);
      if (d < bestDist) {
        bestDist = d;
        bestResult = { segIndex: i, t: (t1 + t2) / 2 };
      }
    }
  }
  return bestResult;
}

/** Insert a new anchor point at the given segment and parameter t */
export function addAnchorPoint(
  points: PathSegment[], segIndex: number, t: number
): PathSegment[] {
  const n = points.length;
  const curr = points[segIndex]!;
  const next = points[(segIndex + 1) % n]!;

  // De Casteljau split at t
  const p0 = curr.anchor;
  const p1 = curr.handleOut ?? curr.anchor;
  const p2 = next.handleIn ?? next.anchor;
  const p3 = next.anchor;

  const lerp = (a: Point2D, b: Point2D, t: number): Point2D => ({
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  });

  const q0 = lerp(p0, p1, t);
  const q1 = lerp(p1, p2, t);
  const q2 = lerp(p2, p3, t);
  const r0 = lerp(q0, q1, t);
  const r1 = lerp(q1, q2, t);
  const s = lerp(r0, r1, t);

  // Create new segments: [curr → s] and [s → next]
  const newSeg1: PathSegment = {
    anchor: { ...p0 },
    handleIn: curr.handleIn ? { ...curr.handleIn } : null,
    handleOut: { ...q0 },
  };
  const newSeg2: PathSegment = {
    anchor: { ...s },
    handleIn: { ...r0 },
    handleOut: { ...r1 },
  };

  const result = [...points];
  result.splice(segIndex, 1, newSeg1, newSeg2);
  return result;
}

/** Delete an anchor point from a path, bridging neighbors */
export function deleteAnchorPoint(
  points: PathSegment[], anchorIndex: number
): PathSegment[] {
  if (points.length <= 2) return points;
  const n = points.length;
  const result = [...points];
  result.splice(anchorIndex, 1);
  return result;
}

/** Toggle smooth/corner at an anchor point */
export function convertAnchorPoint(
  points: PathSegment[], anchorIndex: number
): PathSegment[] {
  const result = points.map((s) => ({ ...s, anchor: { ...s.anchor }, handleIn: s.handleIn ? { ...s.handleIn } : null, handleOut: s.handleOut ? { ...s.handleOut } : null }));
  const seg = result[anchorIndex]!;
  if (seg.handleIn || seg.handleOut) {
    // Smooth → sharp corner: remove handles
    seg.handleIn = null;
    seg.handleOut = null;
  } else {
    // Sharp corner → smooth: create handles based on neighbors
    const n = result.length;
    const prev = result[(anchorIndex - 1 + n) % n]!;
    const next = result[(anchorIndex + 1) % n]!;
    if (prev && next) {
      const dx = next.anchor.x - prev.anchor.x;
      const dy = next.anchor.y - prev.anchor.y;
      const angle = Math.atan2(dy, dx);
      const len = Math.min(dist(seg.anchor, prev.anchor), dist(seg.anchor, next.anchor)) * 0.3;
      seg.handleIn = { x: seg.anchor.x - len * Math.cos(angle), y: seg.anchor.y - len * Math.sin(angle) };
      seg.handleOut = { x: seg.anchor.x + len * Math.cos(angle), y: seg.anchor.y + len * Math.sin(angle) };
    }
  }
  return result;
}

// ── Helpers for sub-tools ────────────────────────────────────────────────

function evalCubicBezier(p0: Point2D, p1: Point2D, p2: Point2D, p3: Point2D, t: number): Point2D {
  const u = 1 - t;
  return {
    x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
    y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
  };
}

function distToSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.sqrt((px - ax) ** 2 + (py - ay) ** 2);
  let t = ((px - ax) * dx + (py - ay) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.sqrt((px - (ax + t * dx)) ** 2 + (py - (ay + t * dy)) ** 2);
}
