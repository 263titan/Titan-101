// ─────────────────────────────────────────────────────────────────────────────
// PlotSync — Contextual Property Bar
// Document controls when the page is active, object/typography controls on select.
// ─────────────────────────────────────────────────────────────────────────────

import React from 'react';
import { useCanvasStore } from '../store/canvas-store.js';
import type { DocumentUnit } from '../store/canvas-store.js';
import type { CanvasShape } from '../engine/canvas-operations.js';

const PX_PER_MM = 96 / 25.4;
const PX_PER_INCH = 96;

const PAGE_PRESETS = [
  { id: 'a4', label: 'A4', widthMm: 210, heightMm: 297 },
  { id: 'a3', label: 'A3', widthMm: 297, heightMm: 420 },
  { id: 'a2', label: 'A2', widthMm: 420, heightMm: 594 },
  { id: 'a1', label: 'A1', widthMm: 594, heightMm: 841 },
  { id: 'letter', label: 'Letter', widthMm: 215.9, heightMm: 279.4 },
  { id: 'tabloid', label: 'Tabloid', widthMm: 279.4, heightMm: 431.8 },
] as const;

const FONT_OPTIONS = [
  'Inter, sans-serif',
  'Arial, sans-serif',
  'Montserrat, sans-serif',
  'Poppins, sans-serif',
  'Roboto, sans-serif',
  'Roboto Slab, serif',
] as const;

export function PropertyActionBar() {
  const shapes = useCanvasStore((state) => state.shapes);
  const selectedIds = useCanvasStore((state) => state.selectedIds);
  const activeToolId = useCanvasStore((state) => state.activeToolId);
  const artboardW = useCanvasStore((state) => state.artboardW);
  const artboardH = useCanvasStore((state) => state.artboardH);
  const documentUnit = useCanvasStore((state) => state.documentUnit);
  const nudgeDistance = useCanvasStore((state) => state.nudgeDistance);
  const duplicateOffsetX = useCanvasStore((state) => state.duplicateOffsetX);
  const duplicateOffsetY = useCanvasStore((state) => state.duplicateOffsetY);
  const layers = useCanvasStore((state) => state.layers);
  const activeLayerId = useCanvasStore((state) => state.activeLayerId);
  const setArtboardSize = useCanvasStore((state) => state.setArtboardSize);
  const setDocumentUnit = useCanvasStore((state) => state.setDocumentUnit);
  const setNudgeDistance = useCanvasStore((state) => state.setNudgeDistance);
  const setDuplicateOffset = useCanvasStore((state) => state.setDuplicateOffset);
  const setActiveLayer = useCanvasStore((state) => state.setActiveLayer);
  const updateSelectedShapes = useCanvasStore((state) => state.updateSelectedShapes);

  const selectedShapes = shapes.filter((shape) => selectedIds.includes(shape.id));
  const selectedShape = selectedShapes.length === 1 ? selectedShapes[0] : null;

  return (
    <section className="ps-property-bar" aria-label="Context-sensitive properties">
      <div className="ps-property-context" title={`Active tool: ${toolLabel(activeToolId)}`}>
        <ToolGlyph toolId={activeToolId} />
        <div>
          <span className="ps-property-context-kicker">Tool</span>
          <span className="ps-property-context-name">{toolLabel(activeToolId)}</span>
        </div>
      </div>
      <span className="ps-property-separator" aria-hidden="true" />

      {selectedShapes.length === 0 ? (
        <WorkspaceProperties
          width={artboardW}
          height={artboardH}
          unit={documentUnit}
          nudgeDistance={nudgeDistance}
          duplicateOffsetX={duplicateOffsetX}
          duplicateOffsetY={duplicateOffsetY}
          layers={layers}
          activeLayerId={activeLayerId}
          onSizeChange={setArtboardSize}
          onUnitChange={setDocumentUnit}
          onNudgeChange={setNudgeDistance}
          onDuplicateChange={setDuplicateOffset}
          onLayerChange={setActiveLayer}
        />
      ) : selectedShape?.type === 'text' ? (
        <TextProperties shape={selectedShape} unit={documentUnit} onChange={updateSelectedShapes} />
      ) : (
        <ObjectProperties shapes={selectedShapes} unit={documentUnit} onChange={updateSelectedShapes} />
      )}
    </section>
  );
}

function WorkspaceProperties({
  width,
  height,
  unit,
  nudgeDistance,
  duplicateOffsetX,
  duplicateOffsetY,
  layers,
  activeLayerId,
  onSizeChange,
  onUnitChange,
  onNudgeChange,
  onDuplicateChange,
  onLayerChange,
}: {
  width: number;
  height: number;
  unit: DocumentUnit;
  nudgeDistance: number;
  duplicateOffsetX: number;
  duplicateOffsetY: number;
  layers: Array<{ id: string; name: string }>;
  activeLayerId: string;
  onSizeChange: (width: number, height: number) => void;
  onUnitChange: (unit: DocumentUnit) => void;
  onNudgeChange: (distance: number) => void;
  onDuplicateChange: (x: number, y: number) => void;
  onLayerChange: (id: string) => void;
}) {
  const scale = unitScale(unit);
  const displayWidth = convertFromCanvas(width, unit);
  const displayHeight = convertFromCanvas(height, unit);
  const presetId = matchingPreset(width, height) ?? 'custom';
  const isPortrait = height >= width;

  return (
    <>
      <PropertyGroup label="Workspace">
        <select
          className="ps-property-select ps-property-select-page"
          value={presetId}
          onChange={(event) => {
            const preset = PAGE_PRESETS.find((item) => item.id === event.target.value);
            if (preset) onSizeChange(preset.widthMm * PX_PER_MM, preset.heightMm * PX_PER_MM);
          }}
          aria-label="Page size"
        >
          <option value="custom">Custom</option>
          {PAGE_PRESETS.map((preset) => <option key={preset.id} value={preset.id}>{preset.label}</option>)}
        </select>
        <NumberField label="W" value={displayWidth} suffix={unitSuffix(unit)} min={1} onChange={(value) => onSizeChange(value * scale, height)} />
        <NumberField label="H" value={displayHeight} suffix={unitSuffix(unit)} min={1} onChange={(value) => onSizeChange(width, value * scale)} />
        <button
          className={`ps-property-icon-button${isPortrait ? ' active' : ''}`}
          type="button"
          title="Portrait orientation"
          aria-label="Portrait orientation"
          onClick={() => !isPortrait && onSizeChange(height, width)}
        >
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4"><rect x="4.5" y="2" width="7" height="12" rx="1" /></svg>
        </button>
        <button
          className={`ps-property-icon-button${!isPortrait ? ' active' : ''}`}
          type="button"
          title="Landscape orientation"
          aria-label="Landscape orientation"
          onClick={() => isPortrait && onSizeChange(height, width)}
        >
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4"><rect x="2" y="4.5" width="12" height="7" rx="1" /></svg>
        </button>
      </PropertyGroup>
      <PropertyGroup label="Units">
        <select className="ps-property-select" value={unit} onChange={(event) => onUnitChange(event.target.value as DocumentUnit)} aria-label="Document units">
          <option value="millimeters">Millimeters</option>
          <option value="inches">Inches</option>
        </select>
      </PropertyGroup>
      <PropertyGroup label="Nudge">
        <NumberField label="Distance" value={convertFromCanvas(nudgeDistance, unit)} suffix={unitSuffix(unit)} min={0.01} step={0.1} onChange={(value) => onNudgeChange(value * scale)} />
      </PropertyGroup>
      <PropertyGroup label="Duplicate">
        <NumberField label="X" value={convertFromCanvas(duplicateOffsetX, unit)} suffix={unitSuffix(unit)} onChange={(value) => onDuplicateChange(value * scale, duplicateOffsetY)} />
        <NumberField label="Y" value={convertFromCanvas(duplicateOffsetY, unit)} suffix={unitSuffix(unit)} onChange={(value) => onDuplicateChange(duplicateOffsetX, value * scale)} />
      </PropertyGroup>
      <PropertyGroup label="Layer">
        <select className="ps-property-select ps-property-select-layer" value={activeLayerId} onChange={(event) => onLayerChange(event.target.value)} aria-label="Active layer">
          {layers.map((layer) => <option key={layer.id} value={layer.id}>{layer.name}</option>)}
        </select>
      </PropertyGroup>
    </>
  );
}

function ObjectProperties({ shapes, unit, onChange }: { shapes: CanvasShape[]; unit: DocumentUnit; onChange: (patch: Partial<CanvasShape>) => void }) {
  const shape = shapes[0]!;
  const scale = unitScale(unit);
  const multiple = shapes.length > 1;

  return (
    <>
      <PropertyGroup label="Selection">
        <span className="ps-property-selection-name">{multiple ? `${shapes.length} objects` : shapeLabel(shape)}</span>
      </PropertyGroup>
      {!multiple && (
        <PropertyGroup label="Transform">
          <NumberField label="X" value={convertFromCanvas(shape.x, unit)} suffix={unitSuffix(unit)} onChange={(value) => onChange({ x: value * scale })} />
          <NumberField label="Y" value={convertFromCanvas(shape.y, unit)} suffix={unitSuffix(unit)} onChange={(value) => onChange({ y: value * scale })} />
          <NumberField label="W" value={convertFromCanvas(shape.width, unit)} suffix={unitSuffix(unit)} min={0.1} onChange={(value) => onChange({ width: value * scale })} />
          <NumberField label="H" value={convertFromCanvas(shape.height, unit)} suffix={unitSuffix(unit)} min={0.1} onChange={(value) => onChange({ height: value * scale })} />
          <NumberField label="Angle" value={radiansToDegrees(shape.rotation)} suffix="°" step={1} onChange={(value) => onChange({ rotation: degreesToRadians(value) })} />
        </PropertyGroup>
      )}
      {multiple && (
        <PropertyGroup label="Distribute">
          <button type="button" className="ps-property-icon-button" title="Distribute Horizontally" onClick={() => useCanvasStore.getState().distributeSelected('horizontal')} disabled={shapes.length < 3}>
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M2 1v14M14 1v14M6 4h4v8H6z" />
            </svg>
          </button>
          <button type="button" className="ps-property-icon-button" title="Distribute Vertically" onClick={() => useCanvasStore.getState().distributeSelected('vertical')} disabled={shapes.length < 3}>
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M1 2h14M1 14h14M4 6h8v4H4z" />
            </svg>
          </button>
        </PropertyGroup>
      )}
      <AppearanceProperties shape={shape} onChange={onChange} />

    </>
  );
}

function TextProperties({ shape, unit, onChange }: { shape: CanvasShape; unit: DocumentUnit; onChange: (patch: Partial<CanvasShape>) => void }) {
  const scale = unitScale(unit);
  const fontOptions = Array.from(new Set([shape.fontFamily, ...FONT_OPTIONS]));
  return (
    <>
      <PropertyGroup label="Text">
        <select className="ps-property-select ps-property-select-font" value={shape.fontFamily} onChange={(event) => onChange({ fontFamily: event.target.value })} aria-label="Font family">
          {fontOptions.map((font) => <option key={font} value={font}>{font.split(',')[0]}</option>)}
        </select>
        <NumberField label="Size" value={shape.fontSize} suffix="pt" min={1} step={1} onChange={(value) => onChange({ fontSize: value })} />
      </PropertyGroup>
      <PropertyGroup label="Position">
        <NumberField label="X" value={convertFromCanvas(shape.x, unit)} suffix={unitSuffix(unit)} onChange={(value) => onChange({ x: value * scale })} />
        <NumberField label="Y" value={convertFromCanvas(shape.y, unit)} suffix={unitSuffix(unit)} onChange={(value) => onChange({ y: value * scale })} />
        <NumberField label="Angle" value={radiansToDegrees(shape.rotation)} suffix="°" step={1} onChange={(value) => onChange({ rotation: degreesToRadians(value) })} />
      </PropertyGroup>
      <AppearanceProperties shape={shape} onChange={onChange} textOnly />
    </>
  );
}

function AppearanceProperties({ shape, onChange, textOnly = false }: { shape: CanvasShape; onChange: (patch: Partial<CanvasShape>) => void; textOnly?: boolean }) {
  return (
    <PropertyGroup label="Appearance">
      <ColorField label={textOnly ? 'Color' : 'Fill'} value={shape.fill} onChange={(fill) => onChange({ fill })} />
      {!textOnly && <ColorField label="Stroke" value={shape.stroke} onChange={(stroke) => onChange({ stroke })} />}
      {!textOnly && <NumberField label="Width" value={shape.strokeWidth} suffix="px" min={0} step={0.1} onChange={(strokeWidth) => onChange({ strokeWidth })} />}
      <NumberField label="Opacity" value={shape.opacity * 100} suffix="%" min={0} max={100} step={1} onChange={(opacity) => onChange({ opacity: opacity / 100 })} />
    </PropertyGroup>
  );
}

function PropertyGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="ps-property-group"><span className="ps-property-group-label">{label}</span>{children}</div>;
}

function NumberField({ label, value, suffix, min, max, step = 0.01, onChange }: { label: string; value: number; suffix: string; min?: number; max?: number; step?: number; onChange: (value: number) => void }) {
  return (
    <label className="ps-property-field" title={label}>
      <span>{label}</span>
      <input
        type="number"
        value={rounded(value)}
        min={min}
        max={max}
        step={step}
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => {
          const next = Number(event.target.value);
          if (Number.isFinite(next)) onChange(next);
        }}
      />
      <em>{suffix}</em>
    </label>
  );
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const validColor = value.startsWith('#') ? value : '#ffffff';
  return <label className="ps-property-color" title={label}><span>{label}</span><input type="color" value={validColor} onChange={(event) => onChange(event.target.value)} /></label>;
}

function ToolGlyph({ toolId }: { toolId: string }) {
  if (toolId.includes('text')) return <span className="ps-property-tool-glyph type">T</span>;
  if (toolId.includes('shape') || toolId.includes('anchor')) return <span className="ps-property-tool-glyph nodes">◆</span>;
  return <span className="ps-property-tool-glyph">⌁</span>;
}

function matchingPreset(width: number, height: number): string | null {
  const match = PAGE_PRESETS.find((preset) => {
    const presetWidth = preset.widthMm * PX_PER_MM;
    const presetHeight = preset.heightMm * PX_PER_MM;
    return (
      (Math.abs(width - presetWidth) < 2 && Math.abs(height - presetHeight) < 2)
      || (Math.abs(width - presetHeight) < 2 && Math.abs(height - presetWidth) < 2)
    );
  });
  return match?.id ?? null;
}

function unitScale(unit: DocumentUnit): number {
  return unit === 'millimeters' ? PX_PER_MM : PX_PER_INCH;
}

function convertFromCanvas(value: number, unit: DocumentUnit): number {
  return value / unitScale(unit);
}

function unitSuffix(unit: DocumentUnit): string {
  return unit === 'millimeters' ? 'mm' : 'in';
}

function rounded(value: number): number {
  return Number(value.toFixed(2));
}

function radiansToDegrees(value: number): number {
  return (value * 180) / Math.PI;
}

function degreesToRadians(value: number): number {
  return (value * Math.PI) / 180;
}

function toolLabel(toolId: string): string {
  return toolId.replace(/-/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function shapeLabel(shape: CanvasShape): string {
  if (shape.type === 'path') return shape.closed ? 'Closed path' : 'Open path';
  return shape.type.charAt(0).toUpperCase() + shape.type.slice(1);
}
