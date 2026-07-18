// ─────────────────────────────────────────────────────────────────────────────
// AI Layout Optimization Hints Engine
// Analyzes canvas shapes and suggests alignment, distribution, grouping,
// spacing, and rotation improvements.
// ─────────────────────────────────────────────────────────────────────────────

export interface CanvasShape {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  opacity: number;
  fill?: string;
  stroke?: string;
  children?: string[];
}

export interface LayoutHint {
  hintId: string;
  type: 'align' | 'distribute' | 'spacing' | 'group' | 'rotate' | 'overlap' | 'consistency';
  severity: 'info' | 'suggestion' | 'warning';
  title: string;
  description: string;
  affectedShapeIds: string[];
  suggestedAction: string;
  previewPositions?: Array<{ id: string; x: number; y: number }>;
}

// ── Geometry helpers ──────────────────────────────────────────────────────

function shapeCenter(s: CanvasShape): { cx: number; cy: number } {
  return { cx: s.x + s.width / 2, cy: s.y + s.height / 2 };
}

function shapeRight(s: CanvasShape): number { return s.x + s.width; }
function shapeBottom(s: CanvasShape): number { return s.y + s.height; }

function distance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);
}

function snapToGrid(value: number, gridSize: number): number {
  return Math.round(value / gridSize) * gridSize;
}

// ── Alignment hints ──────────────────────────────────────────────────────

function checkAlignmentHints(shapes: CanvasShape[]): LayoutHint[] {
  const hints: LayoutHint[] = [];
  const threshold = 5;

  for (let i = 0; i < shapes.length; i++) {
    for (let j = i + 1; j < shapes.length; j++) {
      const a = shapes[i]!;
      const b = shapes[j]!;
      const ca = shapeCenter(a);
      const cb = shapeCenter(b);

      if (Math.abs(ca.cy - cb.cy) < threshold && Math.abs(a.y - b.y) > threshold) {
        const targetY = snapToGrid((a.y + b.y) / 2, 10);
        hints.push({
          hintId: `align-h-${a.id}-${b.id}`,
          type: 'align',
          severity: 'suggestion',
          title: 'Horizontal alignment',
          description: `"${a.id}" and "${b.id}" are nearly horizontally aligned but offset by ${Math.round(Math.abs(a.y - b.y))}px.`,
          affectedShapeIds: [a.id, b.id],
          suggestedAction: `Align both shapes to y=${targetY}`,
          previewPositions: [
            { id: a.id, x: a.x, y: targetY },
            { id: b.id, x: b.x, y: targetY },
          ],
        });
      }

      if (Math.abs(ca.cx - cb.cx) < threshold && Math.abs(a.x - b.x) > threshold) {
        const targetX = snapToGrid((a.x + b.x) / 2, 10);
        hints.push({
          hintId: `align-v-${a.id}-${b.id}`,
          type: 'align',
          severity: 'suggestion',
          title: 'Vertical alignment',
          description: `"${a.id}" and "${b.id}" are nearly vertically aligned but offset by ${Math.round(Math.abs(a.x - b.x))}px.`,
          affectedShapeIds: [a.id, b.id],
          suggestedAction: `Align both shapes to x=${targetX}`,
          previewPositions: [
            { id: a.id, x: targetX, y: a.y },
            { id: b.id, x: targetX, y: b.y },
          ],
        });
      }
    }
  }

  return hints;
}

// ── Distribution hints ──────────────────────────────────────────────────

function checkDistributionHints(shapes: CanvasShape[]): LayoutHint[] {
  const hints: LayoutHint[] = [];

  const horizontalGroups = new Map<number, CanvasShape[]>();
  const verticalGroups = new Map<number, CanvasShape[]>();

  for (const s of shapes) {
    const roundedY = Math.round(s.y / 10) * 10;
    if (!horizontalGroups.has(roundedY)) horizontalGroups.set(roundedY, []);
    horizontalGroups.get(roundedY)!.push(s);

    const roundedX = Math.round(s.x / 10) * 10;
    if (!verticalGroups.has(roundedX)) verticalGroups.set(roundedX, []);
    verticalGroups.get(roundedX)!.push(s);
  }

  for (const [, group] of horizontalGroups) {
    if (group.length < 3) continue;
    const sorted = [...group].sort((a, b) => a.x - b.x);
    const gaps: number[] = [];
    for (let i = 1; i < sorted.length; i++) {
      gaps.push(sorted[i]!.x - (sorted[i - 1]!.x + sorted[i - 1]!.width));
    }
    if (gaps.length < 2) continue;
    const avgGap = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    const variance = gaps.reduce((s, g) => s + (g - avgGap) ** 2, 0) / gaps.length;
    const stdDev = Math.sqrt(variance);

    if (stdDev > 3 && avgGap > 0) {
      hints.push({
        hintId: `dist-h-${sorted.map(s => s.id).join('-')}`,
        type: 'distribute',
        severity: 'info',
        title: 'Uneven horizontal spacing',
        description: `${sorted.length} shapes have uneven horizontal gaps (std dev: ${stdDev.toFixed(1)}px).`,
        affectedShapeIds: sorted.map(s => s.id),
        suggestedAction: `Distribute shapes evenly with ${Math.round(avgGap)}px gaps`,
      });
    }
  }

  return hints;
}

// ── Spacing consistency hints ───────────────────────────────────────────

function checkSpacingHints(shapes: CanvasShape[]): LayoutHint[] {
  const hints: LayoutHint[] = [];
  const gridSize = 10;

  for (let i = 0; i < shapes.length; i++) {
    for (let j = i + 1; j < shapes.length; j++) {
      const a = shapes[i]!;
      const b = shapes[j]!;

      const gapX = Math.max(0, Math.max(a.x, b.x) - Math.min(shapeRight(a), shapeRight(b)));
      const gapY = Math.max(0, Math.max(a.y, b.y) - Math.min(shapeBottom(a), shapeBottom(b)));

      if (gapX > 0 && gapX < 20 && Math.abs(gapX - snapToGrid(gapX, gridSize)) > 2) {
        hints.push({
          hintId: `snap-x-${a.id}-${b.id}`,
          type: 'spacing',
          severity: 'info',
          title: 'Off-grid spacing',
          description: `Horizontal gap between "${a.id}" and "${b.id}" is ${gapX.toFixed(1)}px (not on ${gridSize}px grid).`,
          affectedShapeIds: [a.id, b.id],
          suggestedAction: `Snap gap to ${snapToGrid(gapX, gridSize)}px`,
        });
      }
    }
  }

  return hints.slice(0, 5);
}

// ── Overlap detection ──────────────────────────────────────────────────

function checkOverlapHints(shapes: CanvasShape[]): LayoutHint[] {
  const hints: LayoutHint[] = [];

  for (let i = 0; i < shapes.length; i++) {
    for (let j = i + 1; j < shapes.length; j++) {
      const a = shapes[i]!;
      const b = shapes[j]!;

      if (a.children?.includes(b.id) || b.children?.includes(a.id)) continue;

      const overlapX = Math.max(0, Math.min(shapeRight(a), shapeRight(b)) - Math.max(a.x, b.x));
      const overlapY = Math.max(0, Math.min(shapeBottom(a), shapeBottom(b)) - Math.max(a.y, b.y));

      if (overlapX > 0 && overlapY > 0) {
        const overlapArea = overlapX * overlapY;
        const minArea = Math.min(a.width * a.height, b.width * b.height);
        if (minArea > 0 && overlapArea / minArea > 0.1) {
          hints.push({
            hintId: `overlap-${a.id}-${b.id}`,
            type: 'overlap',
            severity: 'warning',
            title: 'Shape overlap detected',
            description: `"${a.id}" and "${b.id}" overlap by ${Math.round(overlapArea)}px² (${Math.round((overlapArea / minArea) * 100)}% of smaller shape).`,
            affectedShapeIds: [a.id, b.id],
            suggestedAction: 'Move shapes apart or arrange layers',
          });
        }
      }
    }
  }

  return hints;
}

// ── Rotation hints ─────────────────────────────────────────────────────

function checkRotationHints(shapes: CanvasShape[]): LayoutHint[] {
  const hints: LayoutHint[] = [];

  for (const s of shapes) {
    if (s.rotation !== 0 && Math.abs(s.rotation % 15) > 0.5 && Math.abs(s.rotation % 15) < 14.5) {
      const snapped = snapToGrid(s.rotation, 15);
      hints.push({
        hintId: `rotate-${s.id}`,
        type: 'rotate',
        severity: 'info',
        title: 'Off-angle rotation',
        description: `"${s.id}" is rotated ${s.rotation.toFixed(1)}° — nearest 15° snap is ${snapped}°.`,
        affectedShapeIds: [s.id],
        suggestedAction: `Rotate to ${snapped}°`,
        previewPositions: [{ id: s.id, x: s.x, y: s.y }],
      });
    }
  }

  return hints;
}

// ── Consistency hints (similar shapes with different sizes) ──────────────

function checkConsistencyHints(shapes: CanvasShape[]): LayoutHint[] {
  const hints: LayoutHint[] = [];
  const typeGroups = new Map<string, CanvasShape[]>();

  for (const s of shapes) {
    if (s.children && s.children.length > 0) continue;
    const key = s.type;
    if (!typeGroups.has(key)) typeGroups.set(key, []);
    typeGroups.get(key)!.push(s);
  }

  for (const [type, group] of typeGroups) {
    if (group.length < 3) continue;

    const widths = group.map(s => Math.round(s.width));
    const heights = group.map(s => Math.round(s.height));
    const uniqueWidths = new Set(widths);
    const uniqueHeights = new Set(heights);

    if (uniqueWidths.size > 1 && uniqueWidths.size <= 3) {
      hints.push({
        hintId: `consistency-w-${type}`,
        type: 'consistency',
        severity: 'info',
        title: `Inconsistent ${type} widths`,
        description: `${group.length} ${type} shapes have ${uniqueWidths.size} different widths. Standardizing improves visual consistency.`,
        affectedShapeIds: group.map(s => s.id),
        suggestedAction: 'Match widths to the most common value',
      });
    }
  }

  return hints;
}

// ── Main analysis function ─────────────────────────────────────────────

export function analyzeLayout(shapes: CanvasShape[]): LayoutHint[] {
  const rootShapes = shapes.filter(s => !s.children || s.children.length === 0);
  if (rootShapes.length < 2) return [];

  const hints: LayoutHint[] = [
    ...checkOverlapHints(rootShapes),
    ...checkAlignmentHints(rootShapes),
    ...checkDistributionHints(rootShapes),
    ...checkSpacingHints(rootShapes),
    ...checkRotationHints(rootShapes),
    ...checkConsistencyHints(rootShapes),
  ];

  const severityOrder = { warning: 0, suggestion: 1, info: 2 };
  hints.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]);

  return hints.slice(0, 20);
}
