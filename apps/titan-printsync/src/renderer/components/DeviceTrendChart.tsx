import { useMemo } from 'react';

export interface TrendPoint {
  x: number;
  y: number;
}

interface DeviceTrendChartProps {
  data: TrendPoint[];
  color: string;
  height?: number;
  yDomain?: [number, number];
  width?: number;
}

function niceDomain(values: number[]): [number, number] {
  if (values.length === 0) return [0, 100];
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (max - min < 1) {
    min -= 5;
    max += 5;
  }
  const pad = (max - min) * 0.15;
  return [Math.max(0, min - pad), Math.min(100, max + pad)];
}

function downsample(points: TrendPoint[], target: number): TrendPoint[] {
  if (points.length <= target) return points;
  const bucket = Math.ceil(points.length / target);
  const out: TrendPoint[] = [];
  for (let i = 0; i < points.length; i += bucket) {
    const slice = points.slice(i, Math.min(points.length, i + bucket));
    let min = slice[0]!;
    let max = slice[slice.length - 1]!;
    for (const p of slice) {
      if (p.y < min.y) min = p;
      if (p.y > max.y) max = p;
    }
    out.push(min, max);
  }
  return out;
}

/**
 * Minimal inline-SVG area chart (no charting dependency). Draws a monochrome
 * trend line with a soft gradient fill, lightly grid-lined.
 */
export function DeviceTrendChart({ data, color, height = 84, yDomain, width = 240 }: DeviceTrendChartProps) {
  const path = useMemo(() => {
    const pts = downsample(data, 120);
    if (pts.length === 0) return null;
    const domain = yDomain ?? niceDomain(pts.map((p) => p.y));
    const [yMin, yMax] = domain;
    const range = Math.max(yMax - yMin, 1);
    const x0 = pts[0]!.x;
    const x1 = pts[pts.length - 1]!.x;
    const span = Math.max(x1 - x0, 1);
    const padX = 2;
    const padY = 4;
    let line = '';
    const area = [`M ${padX} ${height - padY}`];
    for (const p of pts) {
      const px = padX + ((p.x - x0) / span) * (width - padX * 2);
      const py = padY + (1 - (p.y - yMin) / range) * (height - padY * 2);
      line += `${line ? ' L' : 'M'} ${px.toFixed(1)} ${py.toFixed(1)}`;
      area.push(`L ${px.toFixed(1)} ${py.toFixed(1)}`);
    }
    area.push(`L ${width - padX} ${height - padY}`);
    area.push('Z');
    const id = useMemoId();
    return { line, area: area.join(' '), domain, gradId: id };
  }, [data, height, width, yDomain, color, data.length]);

  if (!path) {
    return (
      <div style={{ height, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--ps-text-dim)', fontSize: 9, fontStyle: 'italic' }}>
        no samples in window
      </div>
    );
  }

  const [yMin, yMax] = path.domain;
  return (
    <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img">
      <defs>
        <linearGradient id={path.gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={0.35} />
          <stop offset="100%" stopColor={color} stopOpacity={0.02} />
        </linearGradient>
      </defs>
      {[0, 0.33, 0.66, 1].map((f) => (
        <line
          key={f}
          x1="0"
          y1={padY(1 - f)}
          x2={width}
          y2={padY(1 - f)}
          stroke="rgba(255,255,255,0.05)"
          strokeWidth="1"
        />
      ))}
      <text x={3} y={8} fill="var(--ps-text-dim)" fontSize="7" fontFamily="var(--ps-mono)">
        {yMax.toFixed(0)}
      </text>
      <text x={3} y={height - 4} fill="var(--ps-text-dim)" fontSize="7" fontFamily="var(--ps-mono)">
        {yMin.toFixed(0)}
      </text>
      <path d={path.area} fill={`url(#${path.gradId})`} />
      <path d={path.line} fill="none" stroke={color} strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );

  function padY(f: number): number {
    return 4 + f * (height - 8);
  }
}

let memoCounter = 0;

function useMemoId(): string {
  // Stable per-render gradient id without useState churn.
  memoCounter += 1;
  return `dtc-${memoCounter}`;
}