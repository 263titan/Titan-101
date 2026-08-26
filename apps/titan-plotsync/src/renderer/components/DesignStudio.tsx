// ─────────────────────────────────────────────────────────────────────────────
// PlotSync Design Studio — Unified Vector Design, Import, Plot & Contour Cut
// Integrates InteractiveCanvas, Rulers, Contour, Nesting, Import & Plot Dispatch
// ─────────────────────────────────────────────────────────────────────────────

import React, { useEffect, useState, useCallback, useRef } from 'react';
import { InteractiveCanvas } from './InteractiveCanvas.js';
import { Rulers } from './Rulers.js';
import { ContourControlPanel } from './ContourControlPanel.js';
import { NestingOptimizerDialog } from './NestingOptimizerDialog.js';
import { RegistrationMarksDialog } from './RegistrationMarksDialog.js';
import {
  readToolpathPreviewSettings,
  writeToolpathPreviewSettings,
  type ToolpathPreviewSettings,
} from './ToolpathPreviewOverlay.js';
import { DiagnosticsOverlay } from './DiagnosticsOverlay.js';
import { ContextMenu } from './ContextMenu.js';
import { TextToolBar } from './TextToolBar.js';
import { useCanvasStore } from '../store/canvas-store.js';
import { createArtworkShapes, type ImportedArtwork } from '../engine/artwork-import.js';
import { getToolEngine } from '../engine/tool-engine.js';
import { dispatchCutJob, readCutterDispatchSettings } from '../engine/cut-dispatch.js';

const PX_PER_MM = 96 / 25.4;

export type StudioAction = 'import' | 'contour' | 'regMarks' | 'nest' | 'plot';

interface StudioActionRequest {
  id: number;
  action: StudioAction;
}

interface DesignStudioProps {
  actionRequest: StudioActionRequest | null;
  version: string;
}

export function DesignStudio({ actionRequest, version }: DesignStudioProps) {
  const [showNestingDialog, setShowNestingDialog] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [showRegMarks, setShowRegMarks] = useState(() => readCutterDispatchSettings().registrationMethod !== 'none');
  const [showRegMarksDialog, setShowRegMarksDialog] = useState(false);
  const [toolpathPreview, setToolpathPreview] = useState<ToolpathPreviewSettings | null>(() => readToolpathPreviewSettings());

  const updateToolpathPreview = useCallback((next: ToolpathPreviewSettings | null) => {
    setToolpathPreview(next);
    writeToolpathPreviewSettings(next);
  }, []);
  const [plotDispatchToast, setPlotDispatchToast] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState({ visible: false, x: 0, y: 0 });
  const handledActionIdRef = useRef<number | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const _shapes = useCanvasStore((s) => s.shapes);
  const addShapes = useCanvasStore((s) => s.addShapes);
  const selectShapes = useCanvasStore((s) => s.selectShapes);
  const pushUndo = useCanvasStore((s) => s.pushUndo);
  const selectedIds = useCanvasStore((s) => s.selectedIds);
  const activeToolId = useCanvasStore((s) => s.activeToolId);
  const setTool = useCanvasStore((s) => s.setTool);
  const applyContour = useCanvasStore((s) => s.applyContour);
  const activeLayerId = useCanvasStore((s) => s.activeLayerId);
  const artboardW = useCanvasStore((s) => s.artboardW);
  const artboardH = useCanvasStore((s) => s.artboardH);

  // Keep keyboard-driven tool changes and the shared shell toolbar in sync.
  useEffect(() => {
    const toolEngine = getToolEngine();
    toolEngine.bindKeyboard();
    const unsubscribe = toolEngine.subscribe((state) => {
      useCanvasStore.setState({
        activeToolId: state.activeToolId,
        activeFamilyId: state.activeFamilyId,
      });
    });
    return () => {
      unsubscribe();
      toolEngine.unbindKeyboard();
    };
  }, []);

  const notify = useCallback((message: string) => {
    setPlotDispatchToast(message);
    window.setTimeout(() => setPlotDispatchToast(null), 3500);
  }, []);

  // ── Artwork import ────────────────────────────────────────────────────────
  // Desktop reads the user-selected file in the main process. The renderer only
  // receives a self-contained payload, then uses the existing canvas primitives
  // to add the artwork to the active document and select it.
  const placeArtwork = useCallback(async (artwork: ImportedArtwork) => {
    try {
      const importedShapes = await createArtworkShapes(artwork, {
        layerId: activeLayerId,
        artboardWidth: artboardW,
        artboardHeight: artboardH,
      });
      pushUndo();
      addShapes(importedShapes);
      selectShapes(importedShapes.map((shape) => shape.id));
      const origin = artwork.renderedFrom ? ` · rendered from ${artwork.renderedFrom}` : '';
      notify(`Imported ${artwork.name}${origin}`);
    } catch (error) {
      notify(error instanceof Error ? error.message : `Unable to place ${artwork.name}`);
    }
  }, [activeLayerId, addShapes, artboardH, artboardW, notify, pushUndo, selectShapes]);

  // Browser fallback is for non-Electron preview builds; the production desktop
  // path always uses the native picker and its real format handlers.
  const handleImportFile = useCallback(async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = '';

    const supportedFallbackFormats = new Set(['svg', 'png', 'jpeg', 'jpg', 'webp', 'gif', 'bmp', 'dxf']);
    const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
    if (!supportedFallbackFormats.has(extension)) {
      notify(`${file.name} needs the PlotSync desktop importer.`);
      return;
    }

    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error(`Unable to read ${file.name}`));
      reader.readAsDataURL(file);
    });
    await placeArtwork({
      name: file.name,
      format: extension === 'jpg' ? 'jpeg' : extension,
      mimeType: file.type || (extension === 'dxf' ? 'image/vnd.dxf' : 'application/octet-stream'),
      dataUrl,
    });
  }, [notify, placeArtwork]);

  const openArtwork = useCallback(async () => {
    const desktopImport = window.titanPlotsync?.artwork?.open;
    if (!desktopImport) {
      fileInputRef.current?.click();
      return;
    }

    const result = await desktopImport();
    if (!result.ok) {
      if (!result.cancelled) notify(result.error);
      return;
    }
    await placeArtwork(result.artwork);
  }, [notify, placeArtwork]);

  // ── Contour Cutline Trigger ───────────────────────────────────────────────
  const handleContourCut = useCallback(() => {
    if (selectedIds.length === 0) {
      setPlotDispatchToast('Select vector objects first to generate contour cutline');
      setTimeout(() => setPlotDispatchToast(null), 3000);
      return;
    }
    void Promise.resolve(applyContour(2.5 * PX_PER_MM)).then(() => {
      setPlotDispatchToast('Generated +2.50mm CutContour offset path');
      setTimeout(() => setPlotDispatchToast(null), 3000);
    });
  }, [selectedIds, applyContour]);

  // ── Plot & Cut Job Dispatch Handler ───────────────────────────────────────
  // Delegates to the shared production pipeline (collect → weld → blade-offset
  // compensation → compile → verify → paced serial send) in engine/cut-dispatch.
  const handlePlotAndCutDispatch = useCallback(async () => {
    const result = await dispatchCutJob({
      artboardWidthPx: artboardW,
      artboardHeightPx: artboardH,
      onProgress: (message) => setPlotDispatchToast(message),
    });
    setPlotDispatchToast(result.message);
    if (result.ok) window.setTimeout(() => setPlotDispatchToast(null), 4000);
  }, [artboardH, artboardW]);

  // Ribbon actions and the in-canvas action bar both target this one studio.
  useEffect(() => {
    if (!actionRequest || handledActionIdRef.current === actionRequest.id) return;
    handledActionIdRef.current = actionRequest.id;

    switch (actionRequest.action) {
      case 'import':
        void openArtwork();
        break;
      case 'contour':
        handleContourCut();
        break;
      case 'regMarks':
        if (readCutterDispatchSettings().registrationMethod === 'none') {
          notify('Enable optical or manual registration in Cutter Setup before showing marks.');
        } else {
          setShowRegMarksDialog(true);
        }
        break;
      case 'nest':
        setShowNestingDialog(true);
        break;
      case 'plot':
        void handlePlotAndCutDispatch();
        break;
    }
  }, [actionRequest, handleContourCut, handlePlotAndCutDispatch, openArtwork]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && e.key === 'D') {
        setShowDiagnostics(s => !s);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <div
      className="titan-design-canvas"
      aria-label={`Titan PlotSync vector design and cut studio ${version}`}
      style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden', display: 'flex', flexDirection: 'column', background: '#0a0d12' }}
      onContextMenu={(event) => {
        event.preventDefault();
        setContextMenu({ visible: true, x: event.clientX, y: event.clientY });
      }}
    >
      {/* Browser fallback; production desktop import uses the native file dialog. */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleImportFile}
        accept=".svg,.dxf,.png,.jpg,.jpeg,.webp,.gif,.bmp"
        style={{ display: 'none' }}
      />

      {/* Retired: actions now live in the persistent desktop quick-action bar. */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          top: 12,
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 40,
          display: 'none',
          alignItems: 'center',
          gap: 8,
          background: 'rgba(15, 23, 42, 0.85)',
          backdropFilter: 'blur(12px)',
          border: '1px solid rgba(255, 255, 255, 0.1)',
          borderRadius: '24px',
          padding: '4px 12px',
          boxShadow: '0 8px 32px rgba(0, 0, 0, 0.36)',
        }}
      >
        <button
          type="button"
          onClick={() => void openArtwork()}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            background: 'rgba(56, 189, 248, 0.12)',
            border: '1px solid rgba(56, 189, 248, 0.3)',
            color: '#38bdf8',
            borderRadius: '16px',
            padding: '6px 14px',
            fontSize: '12px',
            fontWeight: 500,
            cursor: 'pointer',
          }}
        >
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M8 12V3M4 7l4-4 4 4" />
            <path d="M2 13h12" />
          </svg>
          Import Vector
        </button>

        <button
          type="button"
          onClick={handleContourCut}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            background: 'rgba(236, 72, 153, 0.12)',
            border: '1px solid rgba(236, 72, 153, 0.3)',
            color: '#ec4899',
            borderRadius: '16px',
            padding: '6px 14px',
            fontSize: '12px',
            fontWeight: 500,
            cursor: 'pointer',
          }}
        >
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
            <rect x="2" y="2" width="12" height="12" rx="2" strokeDasharray="3 3" />
            <rect x="5" y="5" width="6" height="6" rx="1" />
          </svg>
          Contour Cutline
        </button>

        <button
          type="button"
          onClick={() => setShowNestingDialog(true)}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            background: 'rgba(16, 185, 129, 0.12)',
            border: '1px solid rgba(16, 185, 129, 0.3)',
            color: '#10b981',
            borderRadius: '16px',
            padding: '6px 14px',
            fontSize: '12px',
            fontWeight: 500,
            cursor: 'pointer',
          }}
        >
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
            <rect x="2" y="2" width="5" height="5" rx="1" />
            <rect x="9" y="2" width="5" height="5" rx="1" />
            <rect x="2" y="9" width="5" height="5" rx="1" />
            <rect x="9" y="9" width="5" height="5" rx="1" />
          </svg>
          True-Shape Nest
        </button>

        <button
          type="button"
          onClick={() => setShowRegMarks(!showRegMarks)}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            background: showRegMarks ? 'rgba(245, 158, 11, 0.2)' : 'rgba(255, 255, 255, 0.05)',
            border: `1px solid ${showRegMarks ? 'rgba(245, 158, 11, 0.4)' : 'rgba(255, 255, 255, 0.1)'}`,
            color: showRegMarks ? '#f59e0b' : '#94a3b8',
            borderRadius: '16px',
            padding: '6px 14px',
            fontSize: '12px',
            fontWeight: 500,
            cursor: 'pointer',
          }}
        >
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
            <circle cx="8" cy="8" r="5" />
            <circle cx="8" cy="8" r="2" />
            <path d="M8 1v2M8 13v2M1 8h2M13 8h2" />
          </svg>
          Reg Marks {showRegMarks ? 'ON' : 'OFF'}
        </button>

        <button
          type="button"
          onClick={() => updateToolpathPreview(toolpathPreview ? null : { swivelLoops: true, rapidTravels: true, directionArrows: true, sequenceBadges: true })}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            background: toolpathPreview ? 'rgba(6, 182, 212, 0.2)' : 'rgba(255, 255, 255, 0.05)',
            border: `1px solid ${toolpathPreview ? 'rgba(6, 182, 212, 0.4)' : 'rgba(255, 255, 255, 0.1)'}`,
            color: toolpathPreview ? '#06b6d4' : '#94a3b8',
            borderRadius: '16px',
            padding: '6px 14px',
            fontSize: '12px',
            fontWeight: 500,
            cursor: 'pointer',
          }}
        >
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M2 12 L7 4 L11 9 L14 5" />
          </svg>
          Toolpath
        </button>

        {toolpathPreview && (
          <span style={{ display: 'inline-flex', gap: 4 }}>
            {([
              ['Swivel', 'swivelLoops', '#f59e0b'],
              ['PU Travel', 'rapidTravels', '#f43f5e'],
              ['Arrows', 'directionArrows', '#22d3ee'],
              ['Seq #', 'sequenceBadges', '#22d3ee'],
            ] as Array<[string, keyof ToolpathPreviewSettings, string]>).map(([label, key, color]) => {
              const on = toolpathPreview[key];
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => updateToolpathPreview({ ...toolpathPreview, [key]: !on })}
                  style={{
                    background: on ? `${color}22` : 'rgba(255,255,255,0.04)',
                    border: `1px solid ${on ? `${color}66` : 'rgba(255,255,255,0.08)'}`,
                    color: on ? color : '#64748b',
                    borderRadius: 12,
                    padding: '3px 10px',
                    fontSize: 11,
                    cursor: 'pointer',
                  }}
                >
                  {label}
                </button>
              );
            })}
          </span>
        )}

        <button
          type="button"
          onClick={handlePlotAndCutDispatch}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
            border: 'none',
            color: '#fff',
            borderRadius: '16px',
            padding: '6px 16px',
            fontSize: '12px',
            fontWeight: 600,
            cursor: 'pointer',
            boxShadow: '0 2px 8px rgba(16, 185, 129, 0.4)',
          }}
        >
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2">
            <polygon points="5 3 13 8 5 13 5 3" />
          </svg>
          Plot & Cut
        </button>
      </div>

      {/* Floating Status Toast */}
      {plotDispatchToast && (
        <div
          style={{
            position: 'absolute',
            bottom: 24,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 60,
            background: 'rgba(15, 23, 42, 0.95)',
            border: '1px solid rgba(16, 185, 129, 0.5)',
            borderRadius: '8px',
            padding: '10px 20px',
            color: '#fff',
            fontSize: '13px',
            boxShadow: '0 10px 25px rgba(0, 0, 0, 0.5)',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <span style={{ color: '#10b981', fontSize: '16px' }}>⚡</span>
          <span>{plotDispatchToast}</span>
        </div>
      )}

      {/* Canvas Rulers & Interactive Canvas */}
      <div style={{ flex: 1, position: 'relative', width: '100%', height: '100%' }}>
        <TextToolBar />
        <Rulers>
          <InteractiveCanvas showRegistrationMarks={showRegMarks} toolpathPreview={toolpathPreview} />
        </Rulers>
        <ContextMenu
          visible={contextMenu.visible}
          x={contextMenu.x}
          y={contextMenu.y}
          onClose={() => setContextMenu((current) => ({ ...current, visible: false }))}
        />
      </div>

      {/* Dialogs */}
      <ContourControlPanel isOpen={activeToolId === 'contour'} onClose={() => setTool('pick')} />
      <NestingOptimizerDialog visible={showNestingDialog} onClose={() => setShowNestingDialog(false)} />
      <RegistrationMarksDialog
        visible={showRegMarksDialog}
        onClose={() => setShowRegMarksDialog(false)}
        onNotify={notify}
      />
      {showDiagnostics && <DiagnosticsOverlay onClose={() => setShowDiagnostics(false)} />}
    </div>
  );
}
