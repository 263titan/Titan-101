import React, { useMemo } from 'react';
import {
  computeBladeOffsetPath,
  flattenCompensatedSegments,
  type BladeOffsetConfig,
  type Point2,
} from '@titan/motion-hal';
import { useCanvasStore } from '../store/canvas-store.js';
import { collectCutPaths } from '../engine/toolpath-export.js';
import type { CollectCutPathsOptions } from '../engine/toolpath-export.js';

const PX_PER_MM = 96 / 25.4;
export const TOOLPATH_PREVIEW_KEY = 'titan-plotsync.toolpath-preview.v1';

export interface ToolpathPreviewSettings {
  swivelLoops: boolean;
  rapidTravels: boolean;
  directionArrows: boolean;
  sequenceBadges: boolean;
}

export function readToolpathPreviewSettings(): ToolpathPreviewSettings | null {
  try {
    const raw = window.localStorage.getItem(TOOLPATH_PREVIEW_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ToolpathPreviewSettings>;
    return {
      swivelLoops: parsed.swivelLoops !== false,
      rapidTravels: parsed.rapidTravels !== false,
      directionArrows: parsed.directionArrows !== false,
      sequenceBadges: parsed.sequenceBadges !== false,
    };
  } catch {
    return null;
  }
}

export function writeToolpathPreviewSettings(settings: ToolpathPreviewSettings | null): void {
  try {
    if (!settings) window.localStorage.removeItem(TOOLPATH_PREVIEW_KEY);
    else window.localStorage.setItem(TOOLPATH_PREVIEW_KEY, JSON.stringify(settings));
  } catch {
    // Persistence failures never break the preview itself.
  }
}

function readBladeConfig(): BladeOffsetConfig & { includeRegistrationMarks: boolean } {
  let offsetMm = 0.25;
  let overcutMm = 0.2;
  let includeRegistrationMarks = false;
  try {
    const cutter = JSON.parse(window.localStorage.getItem('titan-plotsync.cutter-settings.v1') ?? '{}') as {
      bladeOffsetMm?: number;
      overcutMm?: number;
    };
    if (typeof cutter.bladeOffsetMm === 'number') offsetMm = cutter.bladeOffsetMm;
    if (typeof cutter.overcutMm === 'number') overcutMm = cutter.overcutMm;
    const marks = JSON.parse(window.localStorage.getItem('titan-plotsync.regmarks.v1') ?? '{}') as {
      includeInCutFile?: boolean;
    };
    includeRegistrationMarks = marks.includeInCutFile === true;
  } catch {
    // Defaults mirror the dispatch pipeline.
  }
  return { offsetMm, overcutMm, angleThresholdDeg: 30, includeRegistrationMarks };
}

interface PathMotion {
  id: string;
  sequence: number;
  /** Compensated polylines tagged by motion kind. */
  cutPolylines: Array<{ points: Point2[]; kind: 'line' | 'swivel-arc' | 'relocation' }>;
  travelFrom: Point2 | null;
}

/**
 * Real-motion toolpath overlay: compensated drag-knife paths with swivel
 * loops, pen-up rapid travels between contours, direction arrows and
 * sequence badges. Rendered INSIDE the artboard SVG so canvas zoom/pan
 * transforms apply automatically; stroke widths are divided by zoom to keep
 * consistent screen thickness (same convention as the registration marks).
 */
export const ToolpathPreviewOverlay: React.FC<{ settings: ToolpathPreviewSettings }> = ({ settings }) => {
  const zoom = useCanvasStore((s) => s.zoom);
  const shapes = useCanvasStore((s) => s.shapes);

  const motions = useMemo<PathMotion[]>(() => {
    const cfg = readBladeConfig();
    const options: CollectCutPathsOptions = { includeRegistrationMarks: cfg.includeRegistrationMarks };
    const cutPaths = collectCutPaths(shapes, [], options);
    const pxPerMm = PX_PER_MM;

    const out: PathMotion[] = [];
    let lastEnd: Point2 | null = null;

    cutPaths.forEach((path, index) => {
      const segments = computeBladeOffsetPath(
        path.points,
        {
          offsetMm: cfg.offsetMm * pxPerMm,
          overcutMm: cfg.overcutMm * pxPerMm,
          angleThresholdDeg: cfg.angleThresholdDeg,
        },
        { closed: path.closed },
      );
      const polylines = flattenCompensatedSegments(segments);
      const firstLine = segments.find((s) => s.type === 'line');
      const travelFrom = lastEnd ? { ...lastEnd } : null;
      if (firstLine && firstLine.type === 'line') lastEnd = { ...firstLine.end };

      out.push({
        id: `${index}-${path.points.length}`,
        sequence: index + 1,
        cutPolylines: polylines.map((points, i) => ({
          points,
          kind: segments[i]?.type === 'swivel-arc'
            ? 'swivel-arc'
            : segments[i]?.type === 'relocation' ? 'relocation' : 'line',
        })),
        travelFrom,
      });
    });
    return out;
  }, [shapes]);

  if (motions.length === 0) return null;
  const z = Math.max(zoom, 0.0001);

  return (
    <g aria-label="Toolpath motion preview" pointerEvents="none">
      <defs>
        <marker id="tp-pd-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#06b6d4" />
        </marker>
        <marker id="tp-pu-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#f43f5e" />
        </marker>
      </defs>

      {motions.map((motion) => (
        <g key={motion.id}>
          {/* Pen-up rapid travel into this contour (dashed rose). */}
          {settings.rapidTravels && motion.travelFrom && motion.cutPolylines.length > 0 && (
            <line
              x1={motion.travelFrom.x}
              y1={motion.travelFrom.y}
              x2={motion.cutPolylines[0]!.points[0]!.x}
              y2={motion.cutPolylines[0]!.points[0]!.y}
              stroke="#f43f5e"
              strokeWidth={1.1 / z}
              strokeDasharray={`${4 / z} ${3 / z}`}
              opacity={0.75}
              markerEnd={settings.directionArrows ? 'url(#tp-pu-arrow)' : undefined}
            />
          )}

          {motion.cutPolylines.map((poly, i) => {
            if (poly.kind === 'relocation') return null; // drawn only as part of swivel loop styling below
            const d = poly.points.map((p, j) => `${j === 0 ? 'M' : 'L'}${p.x} ${p.y}`).join('');
            if (poly.kind === 'swivel-arc') {
              if (!settings.swivelLoops) return null;
              return (
                <path key={i} d={d} fill="none" stroke="#f59e0b" strokeWidth={1.4 / z} opacity={0.95} />
              );
            }
            return (
              <path
                key={i}
                d={d}
                fill="none"
                stroke="#06b6d4"
                strokeWidth={1.7 / z}
                markerEnd={settings.directionArrows && i % 3 === 0 ? 'url(#tp-pd-arrow)' : undefined}
              />
            );
          })}

          {/* Relocation nudges shown as hairline amber dashes (part of swivel story). */}
          {settings.swivelLoops &&
            motion.cutPolylines
              .filter((poly) => poly.kind === 'relocation')
              .map((poly, i) => (
                <path
                  key={`r-${i}`}
                  d={poly.points.map((p, j) => `${j === 0 ? 'M' : 'L'}${p.x} ${p.y}`).join('')}
                  fill="none"
                  stroke="#f59e0b"
                  strokeWidth={0.9 / z}
                  strokeDasharray={`${2 / z} ${2 / z}`}
                  opacity={0.8}
                />
              ))}

          {/* Sequence badge at the contour entry point. */}
          {settings.sequenceBadges && motion.cutPolylines.length > 0 && (
            <g transform={`translate(${motion.cutPolylines[0]!.points[0]!.x}, ${motion.cutPolylines[0]!.points[0]!.y})`}>
              <circle r={8 / z} fill="#0f172a" stroke="#06b6d4" strokeWidth={1.4 / z} opacity={0.92} />
              <text textAnchor="middle" dy={3 / z} fill="#06b6d4" fontSize={9 / z} fontWeight="bold" fontFamily="Inter, sans-serif">
                {motion.sequence}
              </text>
            </g>
          )}
        </g>
      ))}
    </g>
  );
};
