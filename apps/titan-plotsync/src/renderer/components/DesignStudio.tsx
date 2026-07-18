import React, { useEffect, useState, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { getToolEngine } from '../engine/tool-engine.js';
import { getToolIcon } from '../engine/tool-icons.js';
import { getMaturityColor } from '../engine/tool-registry.js';
import { useCanvasStore } from '../store/canvas-store.js';
import { InteractiveCanvas } from './InteractiveCanvas.js';
import { HorizontalRuler, VerticalRuler, RulerCorner } from './Rulers.js';
import { TitleBar } from './TitleBar.js';
import { TextEditorOverlay } from './TextEditorOverlay.js';
import { ContourDialog } from './ContourDialog.js';
import { ExportDialog } from './ExportDialog.js';
import { NestingOptimizerDialog } from './NestingOptimizerDialog.js';
import { ContextMenu } from './ContextMenu.js';
import type { ToolState } from '../engine/types.js';

interface DesignStudioProps {
  onBack: () => void;
  version: string;
}

export function DesignStudio({ onBack, version }: DesignStudioProps) {
  const engine = getToolEngine();
  const [toolState, setToolState] = useState<ToolState>(engine.getState());
  const zoom = useCanvasStore((s) => s.zoom);
  const setZoom = useCanvasStore((s) => s.setZoom);
  const shapes = useCanvasStore((s) => s.shapes);
  const layers = useCanvasStore((s) => s.layers);
  const selectedIds = useCanvasStore((s) => s.selectedIds);
  const strokeColor = useCanvasStore((s) => s.strokeColor);
  const fillColor = useCanvasStore((s) => s.fillColor);
  const strokeWidth = useCanvasStore((s) => s.strokeWidth);
  const setStrokeColor = useCanvasStore((s) => s.setStrokeColor);
  const setFillColor = useCanvasStore((s) => s.setFillColor);
  const setStrokeWidth = useCanvasStore((s) => s.setStrokeWidth);
  const activeLayerId = useCanvasStore((s) => s.activeLayerId);
  const setActiveLayer = useCanvasStore((s) => s.setActiveLayer);
  const toggleLayerVisibility = useCanvasStore((s) => s.toggleLayerVisibility);
  const cursorX = useCanvasStore((s) => s.cursorX);
  const cursorY = useCanvasStore((s) => s.cursorY);

  const [openGroupId, setOpenGroupId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{ visible: boolean; x: number; y: number }>({ visible: false, x: 0, y: 0 });
  const [exportVisible, setExportVisible] = useState(false);
  const [nestingVisible, setNestingVisible] = useState(false);
  const canvasRef = useRef<HTMLDivElement>(null);
  const families = engine.getFamilies();
  const activeFamily = engine.getActiveFamily();
  const activeTool = engine.getActiveTool();

  useEffect(() => engine.bindKeyboard(), [engine]);
  useEffect(() => engine.subscribe(setToolState), [engine]);

  // Keyboard shortcuts for clipboard and export
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && e.key === 'c') { e.preventDefault(); useCanvasStore.getState().copySelected(); }
      if (ctrl && e.key === 'x') { e.preventDefault(); useCanvasStore.getState().cutSelected(); }
      if (ctrl && e.key === 'v') { e.preventDefault(); useCanvasStore.getState().paste(); }
      if (ctrl && e.key === 'e') { e.preventDefault(); setExportVisible(true); }
      if (ctrl && e.key === 'n' && !e.shiftKey) { e.preventDefault(); setNestingVisible(true); }
      if (ctrl && e.key === 'g' && e.shiftKey) { e.preventDefault(); useCanvasStore.getState().ungroupSelected(); }
      else if (ctrl && e.key === 'g') { e.preventDefault(); useCanvasStore.getState().groupSelected(); }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  // Right-click handler
  const handleContextMenu = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setContextMenu({ visible: true, x: e.clientX, y: e.clientY });
  }, []);

  useEffect(() => {
    if (!openGroupId) return;
    const handler = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('.ps-tool-group')) setOpenGroupId(null);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [openGroupId]);

  const selectedShape = shapes.find((s) => selectedIds.includes(s.id));

  return (
    <div className="ps-studio" onContextMenu={handleContextMenu}>
      <div className="ps-aurora" />

      {/* ── Custom Title Bar ──────────────────────────────────────────────── */}
      <TitleBar title="Titan Design — Design Studio" />

      {/* ── Properties & Tools Bar ───────────────────────────────────────── */}
      <div className="ps-props-bar">
        {/* Back to workspace */}
        <div className="ps-toolbar-group">
          <button className="ps-tool-btn" onClick={onBack} title="Back to workspace">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round">
              <path d="M10 3L5 8l5 5" />
            </svg>
          </button>
        </div>
        <div className="ps-toolbar-sep" />

        {/* Workspace label */}
        <div className="ps-toolbar-group">
          <span className="ps-toolbar-label" style={{ color: 'var(--ps-emerald-light)' }}>Design</span>
        </div>
        <div className="ps-toolbar-sep" />

        {/* Active tool info */}
        <div className="ps-toolbar-group">
          <span className="ps-toolbar-label">{activeTool.label}</span>
          {activeTool.shortcut && (
            <span className="ps-tool-shortcut">{activeTool.shortcut}</span>
          )}
        </div>
        <div className="ps-toolbar-sep" />

        {/* Tool-specific properties */}
        <div className="ps-toolbar-group ps-props-inline">
          {selectedShape && (
            <>
              <span className="ps-prop-inline-label">X</span>
              <input className="ps-prop-inline-input" type="number" value={Math.round(selectedShape.x)}
                onChange={(e) => useCanvasStore.getState().updateShape(selectedShape.id, { x: Number(e.target.value) })} />
              <span className="ps-prop-inline-label">Y</span>
              <input className="ps-prop-inline-input" type="number" value={Math.round(selectedShape.y)}
                onChange={(e) => useCanvasStore.getState().updateShape(selectedShape.id, { y: Number(e.target.value) })} />
              <span className="ps-prop-inline-label">W</span>
              <input className="ps-prop-inline-input" type="number" value={Math.round(selectedShape.width)} min={1}
                onChange={(e) => useCanvasStore.getState().updateShape(selectedShape.id, { width: Number(e.target.value) })} />
              <span className="ps-prop-inline-label">H</span>
              <input className="ps-prop-inline-input" type="number" value={Math.round(selectedShape.height)} min={1}
                onChange={(e) => useCanvasStore.getState().updateShape(selectedShape.id, { height: Number(e.target.value) })} />
              <span className="ps-prop-inline-label">R</span>
              <input className="ps-prop-inline-input" type="number" value={Math.round(selectedShape.rotation)}
                onChange={(e) => useCanvasStore.getState().updateShape(selectedShape.id, { rotation: Number(e.target.value) })} />
            </>
          )}
        </div>

        <div className="ps-toolbar-spacer" />

        {/* Zoom controls */}
        <div className="ps-toolbar-group">
          <button className="ps-tool-btn" onClick={() => setZoom(zoom - 0.15)} title="Zoom out">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round">
              <circle cx="7" cy="7" r="4" /><path d="M10 10l3.5 3.5" /><path d="M5 7h4" />
            </svg>
          </button>
          <div className="ps-zoom-display">{Math.round(zoom * 100)}%</div>
          <button className="ps-tool-btn" onClick={() => setZoom(zoom + 0.15)} title="Zoom in">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round">
              <circle cx="7" cy="7" r="4" /><path d="M10 10l3.5 3.5" /><path d="M5 7h4M7 5v4" />
            </svg>
          </button>
          <button className="ps-tool-btn" onClick={() => setZoom(1)} title="Zoom to 100%">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
              <path d="M2 5V3a1 1 0 011-1h2M11 2h2a1 1 0 011 1v2M14 11v2a1 1 0 01-1 1h-2M5 14H3a1 1 0 01-1-1v-2" />
            </svg>
          </button>
        </div>
      </div>

      {/* ── Left Tools Panel — Grouped Flyout Rail ──────────────────────── */}
      <div className="ps-tools">
        {families.map((fam) => {
          const isActive = toolState.activeFamilyId === fam.id;
          const activeInGroup = fam.tools.find((t) => t.id === toolState.activeToolId) ?? fam.tools[0]!;
          const isOpen = openGroupId === fam.id;
          return (
            <ToolGroupButton
              key={fam.id}
              family={fam}
              isActive={isActive}
              activeToolId={toolState.activeToolId}
              activeInGroup={activeInGroup}
              isOpen={isOpen}
              onToggle={() => { engine.selectTool(activeInGroup.id); setOpenGroupId(isOpen ? null : fam.id); }}
              onOpenFlyout={() => setOpenGroupId(isOpen ? null : fam.id)}
              onPickTool={(toolId: string) => { engine.selectTool(toolId); setOpenGroupId(null); }}
            />
          );
        })}
      </div>

      {/* ── Canvas Area with Rulers ─────────────────────────────────────── */}
      <div className="ps-canvas-area">
        <div className="ps-canvas-with-rulers">
          <RulerCorner />
          <HorizontalRuler />
          <VerticalRuler />
          <InteractiveCanvas />
        </div>
      </div>

      {/* ── Right Panel ──────────────────────────────────────────────────── */}
      <div className="ps-panel">
        <div className="ps-panel-section">
          <div className="ps-panel-header"><span className="ps-panel-title">Layers</span></div>
          {layers.map((l) => (
            <div key={l.id} className={`ps-layer${activeLayerId === l.id ? ' active' : ''}`} onClick={() => setActiveLayer(l.id)}>
              <span className="ps-layer-color" style={{ background: l.color }} />
              <span className="ps-layer-name">{l.name}</span>
              <button className={`ps-layer-eye${l.visible ? '' : ' hidden'}`}
                onClick={(e) => { e.stopPropagation(); toggleLayerVisibility(l.id); }}>
                <svg viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round">
                  {l.visible ? (<><path d="M1 7s2.5-4 6-4 6 4 6 4-2.5 4-6 4-6-4-6-4z" /><circle cx="7" cy="7" r="2" /></>) : (<path d="M1 1l12 12" />)}
                </svg>
              </button>
            </div>
          ))}
        </div>

        <div className="ps-panel-section">
          <div className="ps-panel-header"><span className="ps-panel-title">Fill & Stroke</span></div>
          <div className="ps-color-row">
            <span className="ps-color-label">Fill</span>
            <div className="ps-color-swatch"
              style={{ background: fillColor === 'transparent' ? 'repeating-conic-gradient(#222 0% 25%, #333 0% 50%) 50% / 8px 8px' : fillColor }}>
              <input type="color" value={fillColor === 'transparent' ? '#000000' : fillColor}
                onChange={(e) => { setFillColor(e.target.value); if (selectedIds.length > 0) useCanvasStore.getState().applyStyleToSelected(); }} />
            </div>
            <button className="ps-tool-btn" style={{ width: 20, height: 20, fontSize: 9, padding: 0 }}
              title="No fill" onClick={() => { setFillColor('transparent'); if (selectedIds.length > 0) useCanvasStore.getState().applyStyleToSelected(); }}>∅</button>
          </div>
          <div className="ps-color-row">
            <span className="ps-color-label">Stroke</span>
            <div className="ps-color-swatch" style={{ background: strokeColor }}>
              <input type="color" value={strokeColor}
                onChange={(e) => { setStrokeColor(e.target.value); if (selectedIds.length > 0) useCanvasStore.getState().applyStyleToSelected(); }} />
            </div>
          </div>
          <div className="ps-prop-row" style={{ marginTop: 8 }}>
            <div className="ps-prop-label">W</div>
            <input className="ps-prop-input" type="number" value={strokeWidth} min={0} max={50} step={0.5}
              onChange={(e) => { setStrokeWidth(Number(e.target.value)); if (selectedIds.length > 0) useCanvasStore.getState().applyStyleToSelected(); }} />
          </div>
        </div>

        <div className="ps-panel-section">
          <div className="ps-panel-header"><span className="ps-panel-title">Transform</span></div>
          {selectedShape ? (
            <>
              <div className="ps-prop-row">
                <div className="ps-prop-label">X</div>
                <input className="ps-prop-input" type="number" value={Math.round(selectedShape.x)}
                  onChange={(e) => useCanvasStore.getState().updateShape(selectedShape.id, { x: Number(e.target.value) })} />
                <div className="ps-prop-label">Y</div>
                <input className="ps-prop-input" type="number" value={Math.round(selectedShape.y)}
                  onChange={(e) => useCanvasStore.getState().updateShape(selectedShape.id, { y: Number(e.target.value) })} />
              </div>
              <div className="ps-prop-row">
                <div className="ps-prop-label">W</div>
                <input className="ps-prop-input" type="number" value={Math.round(selectedShape.width)} min={1}
                  onChange={(e) => useCanvasStore.getState().updateShape(selectedShape.id, { width: Number(e.target.value) })} />
                <div className="ps-prop-label">H</div>
                <input className="ps-prop-input" type="number" value={Math.round(selectedShape.height)} min={1}
                  onChange={(e) => useCanvasStore.getState().updateShape(selectedShape.id, { height: Number(e.target.value) })} />
              </div>
              <div className="ps-prop-row">
                <div className="ps-prop-label">R</div>
                <input className="ps-prop-input" type="number" value={Math.round(selectedShape.rotation)}
                  onChange={(e) => useCanvasStore.getState().updateShape(selectedShape.id, { rotation: Number(e.target.value) })} />
                <div className="ps-prop-label">O</div>
                <input className="ps-prop-input" type="number" value={Math.round(selectedShape.opacity * 100)} min={0} max={100}
                  onChange={(e) => useCanvasStore.getState().updateShape(selectedShape.id, { opacity: Number(e.target.value) / 100 })} />
              </div>
            </>
          ) : (
            <div style={{ fontSize: 11, color: 'var(--ps-text-dim)', padding: '8px 0' }}>No object selected</div>
          )}
        </div>

        <div className="ps-panel-section">
          <div className="ps-panel-header"><span className="ps-panel-title">Tool</span></div>
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--ps-text)', marginBottom: 4 }}>{activeTool.label}</div>
          <div style={{ fontSize: 11, color: 'var(--ps-text-muted)', lineHeight: 1.4 }}>{activeTool.description}</div>
          <div style={{ fontSize: 10, color: 'var(--ps-text-dim)', marginTop: 6, fontFamily: 'var(--ps-mono)' }}>
            {activeTool.engine}{activeTool.engineMethod ? `.${activeTool.engineMethod}()` : ''}
          </div>
        </div>
      </div>

      {/* ── Status Bar ───────────────────────────────────────────────────── */}
      <div className="ps-status">
        <div className="ps-status-group">
          <span className="ps-status-dot" />
          <span>PlotSync Design {version}</span>
        </div>
        <div className="ps-status-sep" />
        <div className="ps-status-group">
          <span>{activeTool.label}{activeTool.shortcut ? ` (${activeTool.shortcut})` : ''}</span>
        </div>
        <div className="ps-status-sep" />
        <div className="ps-status-group">
          <span>{activeFamily.name}</span>
        </div>
        <div className="ps-status-sep" />
        <div className="ps-status-group">
          <span>{shapes.length} object{shapes.length !== 1 ? 's' : ''}</span>
        </div>
        <div className="ps-status-sep" />
        <div className="ps-status-group">
          <span>{selectedIds.length > 0 ? `${selectedIds.length} selected` : ''}</span>
        </div>
        <div style={{ flex: 1 }} />
        <div className="ps-status-group">
          <span style={{ fontFamily: 'var(--ps-mono)' }}>
            X: {Math.round(cursorX)} Y: {Math.round(cursorY)}
          </span>
        </div>
        <div className="ps-status-sep" />
        <div className="ps-status-group">
          <span style={{ fontFamily: 'var(--ps-mono)' }}>{Math.round(zoom * 100)}%</span>
        </div>
      </div>

      {/* ── Overlay Components ──────────────────────────────────────────── */}
      <TextEditorOverlay
        canvasRect={canvasRef.current?.getBoundingClientRect() ?? null}
        zoom={zoom}
        panX={useCanvasStore.getState().panX}
        panY={useCanvasStore.getState().panY}
        artboardW={useCanvasStore.getState().artboardW}
        artboardH={useCanvasStore.getState().artboardH}
      />
      <ContourDialog visible={true} onClose={() => {}} />
      <ExportDialog visible={exportVisible} onClose={() => setExportVisible(false)} />
      <NestingOptimizerDialog visible={nestingVisible} onClose={() => setNestingVisible(false)} />
      <ContextMenu
        visible={contextMenu.visible}
        x={contextMenu.x}
        y={contextMenu.y}
        onClose={() => setContextMenu({ visible: false, x: 0, y: 0 })}
      />
    </div>
  );
}

// ── ToolGroupButton — renders the sidebar icon + portal flyout ────────────

interface ToolGroupButtonProps {
  family: import('../engine/types.js').ToolFamily;
  isActive: boolean;
  activeToolId: string;
  activeInGroup: import('../engine/types.js').ToolDef;
  isOpen: boolean;
  onToggle: () => void;
  onOpenFlyout: () => void;
  onPickTool: (toolId: string) => void;
}

function ToolGroupButton({ family, isActive, activeToolId, activeInGroup, isOpen, onToggle, onOpenFlyout, onPickTool }: ToolGroupButtonProps) {
  const btnRef = useRef<HTMLButtonElement>(null);
  const [flyoutPos, setFlyoutPos] = useState<{ top: number; left: number } | null>(null);

  useEffect(() => {
    if (isOpen && btnRef.current) {
      const rect = btnRef.current.getBoundingClientRect();
      setFlyoutPos({ top: rect.top, left: rect.right + 6 });
    } else {
      setFlyoutPos(null);
    }
  }, [isOpen]);

  return (
    <>
      <div className="ps-tool-group">
        <button
          ref={btnRef}
          className={`ps-tool-group-btn${isActive ? ' active' : ''}`}
          onClick={onToggle}
          title={family.name}
        >
          {getToolIcon(activeInGroup.id)}
          <span className="ps-maturity-dot" style={{ background: getMaturityColor(activeInGroup.maturity) }} />
        </button>
        <button className="ps-flyout-trigger" onClick={(e) => { e.stopPropagation(); onOpenFlyout(); }}>
          <svg viewBox="0 0 8 8" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
            <path d="M2 3l2 2 2-2" />
          </svg>
        </button>
      </div>

      {isOpen && flyoutPos && createPortal(
        <div className="ps-flyout" style={{ position: 'fixed', top: flyoutPos.top, left: flyoutPos.left, zIndex: 9999 }}>
          <div className="ps-flyout-header">{family.name}</div>
          <div className="ps-flyout-grid">
            {family.tools.map((t) => (
              <button key={t.id}
                className={`ps-flyout-item${activeToolId === t.id ? ' active' : ''}${t.maturity === 'planned' ? ' disabled' : ''}`}
                onClick={() => { if (t.maturity !== 'planned') onPickTool(t.id); }}>
                <span className="ps-flyout-item-icon">{getToolIcon(t.id)}</span>
                <span className="ps-flyout-item-label">{t.label}</span>
                {t.shortcut && <span className="ps-flyout-item-shortcut">{t.shortcut}</span>}
                <span className="ps-flyout-item-dot" style={{ background: getMaturityColor(t.maturity) }} />
              </button>
            ))}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
