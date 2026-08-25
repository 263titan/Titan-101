// ─────────────────────────────────────────────────────────────────────────────
// PlotSync — Document and Production Workspace Chrome
// ─────────────────────────────────────────────────────────────────────────────

import React from 'react';
import { useCanvasStore } from '../store/canvas-store.js';

const SWATCHES = [
  '#111827', '#ffffff', '#e11d48', '#f97316', '#facc15', '#22c55e',
  '#06b6d4', '#2563eb', '#7c3aed', '#db2777', '#854d0e', '#64748b',
];

const PX_PER_MM = 96 / 25.4;

export function DocumentTabsBar() {
  const shapes = useCanvasStore((state) => state.shapes);
  const documents = useCanvasStore((state) => state.documents);
  const activeDocumentId = useCanvasStore((state) => state.activeDocumentId);
  const documentName = useCanvasStore((state) => state.documentName);
  const setDocumentName = useCanvasStore((state) => state.setDocumentName);
  const newDocument = useCanvasStore((state) => state.newDocument);
  const switchDocument = useCanvasStore((state) => state.switchDocument);
  const closeDocument = useCanvasStore((state) => state.closeDocument);
  const [isRenaming, setIsRenaming] = React.useState(false);
  const [draftName, setDraftName] = React.useState(documentName);
  const tabRefs = React.useRef(new Map<string, HTMLDivElement>());

  React.useEffect(() => {
    if (!isRenaming) setDraftName(documentName);
  }, [documentName, isRenaming]);

  React.useEffect(() => {
    const tab = tabRefs.current.get(activeDocumentId);
    tab?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
  }, [activeDocumentId, documents.length]);

  const openNewDocument = () => {
    newDocument();
    setIsRenaming(false);
  };

  const beginRename = () => {
    setDraftName(documentName);
    setIsRenaming(true);
  };

  const commitRename = () => {
    setDocumentName(draftName);
    setIsRenaming(false);
  };

  const cancelRename = () => {
    setDraftName(documentName);
    setIsRenaming(false);
  };

  const openDocument = (id: string) => {
    if (id === activeDocumentId) return;
    setIsRenaming(false);
    switchDocument(id);
  };

  const closeTab = (event: React.MouseEvent, id: string) => {
    event.stopPropagation();
    if (documents.length <= 1) return;
    const document = documents.find((item) => item.id === id);
    const hasArtwork = id === activeDocumentId ? shapes.length > 0 : Boolean(document?.shapes.length);
    if (hasArtwork && !window.confirm(`Close ${document?.name ?? 'document'}? Unsaved artwork will be removed.`)) return;
    setIsRenaming(false);
    closeDocument(id);
  };

  return (
    <nav className="ps-document-tabs" aria-label="Open documents">
      <button type="button" className="ps-document-home" title="PlotSync workspace">
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="m2.5 7 5.5-4.5L13.5 7v6h-3.4V9.3H5.9V13H2.5z" /></svg>
      </button>
      <div className="ps-document-tab-list" role="tablist" aria-label="Open document workspaces">
        {documents.map((document) => {
          const active = document.id === activeDocumentId;
          const hasArtwork = active ? shapes.length > 0 : document.shapes.length > 0;
          return (
            <div
              key={document.id}
              ref={(element) => {
                if (element) tabRefs.current.set(document.id, element);
                else tabRefs.current.delete(document.id);
              }}
              className={`ps-document-tab${active ? ' active' : ''}`}
              title={active ? 'Double-click to rename' : `Switch to ${document.name}`}
              role="tab"
              aria-selected={active}
              tabIndex={active ? 0 : -1}
              onClick={() => openDocument(document.id)}
              onDoubleClick={active ? beginRename : undefined}
              onKeyDown={(event) => {
                if (active && (event.key === 'F2' || event.key === 'Enter')) beginRename();
                if (event.key === 'Enter' && !active) openDocument(document.id);
              }}
            >
              <span className="ps-document-tab-dot" />
              {active && isRenaming ? (
                <input
                  className="ps-document-tab-rename"
                  value={draftName}
                  autoFocus
                  aria-label="Document name"
                  onChange={(event) => setDraftName(event.target.value)}
                  onBlur={commitRename}
                  onKeyDown={(event) => {
                    event.stopPropagation();
                    if (event.key === 'Enter') commitRename();
                    if (event.key === 'Escape') cancelRename();
                  }}
                />
              ) : (
                <span className="ps-document-tab-label">{document.name}</span>
              )}
              {hasArtwork && <span className="ps-document-tab-unsaved">•</span>}
              {documents.length > 1 && (
                <button
                  type="button"
                  className="ps-document-tab-close"
                  title={`Close ${document.name}`}
                  aria-label={`Close ${document.name}`}
                  onClick={(event) => closeTab(event, document.id)}
                >
                  ×
                </button>
              )}
            </div>
          );
        })}
      </div>
      <button type="button" className="ps-document-new" onClick={openNewDocument} title="New document workspace" aria-label="New document workspace">+</button>
      <div className="ps-document-tabs-spacer" />
      <span className="ps-document-mode"><span /> Vector Design &amp; Cut</span>
    </nav>
  );
}

export function WorkspaceFooter() {
  const selectedIds = useCanvasStore((state) => state.selectedIds);
  const setFillColor = useCanvasStore((state) => state.setFillColor);
  const updateSelectedShapes = useCanvasStore((state) => state.updateSelectedShapes);
  const documentUnit = useCanvasStore((state) => state.documentUnit);
  const artboardW = useCanvasStore((state) => state.artboardW);
  const artboardH = useCanvasStore((state) => state.artboardH);
  const [cutterStatus, setCutterStatus] = React.useState<{ connected: boolean; address: string } | null>(null);

  React.useEffect(() => {
    const hardware = window.titanPlotsync?.hardware;
    if (!hardware) return;
    let active = true;
    const refresh = async () => {
      const result = await hardware.getStatus();
      if (active && result.success && result.status) setCutterStatus({ connected: result.status.connected, address: result.status.address });
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 2500);
    return () => { active = false; window.clearInterval(timer); };
  }, []);

  const setSwatch = (color: string) => {
    setFillColor(color);
    if (selectedIds.length > 0) updateSelectedShapes({ fill: color });
  };
  const unit = documentUnit === 'millimeters' ? 'mm' : 'in';
  const scale = documentUnit === 'millimeters' ? PX_PER_MM : 96;
  const pageSize = `${(artboardW / scale).toFixed(1)} × ${(artboardH / scale).toFixed(1)} ${unit}`;

  return (
    <div className="ps-workspace-footer">
      <div className="ps-swatch-palette" aria-label="Document color palette">
        <button type="button" className="ps-swatch-none" title="No fill" onClick={() => setSwatch('transparent')}><span /></button>
        {SWATCHES.map((color) => (
          <button
            key={color}
            type="button"
            className="ps-footer-swatch"
            style={{ backgroundColor: color }}
            title={`Set fill to ${color}`}
            onClick={() => setSwatch(color)}
          />
        ))}
      </div>
      <div className="ps-workspace-footer-spacer" />
      <span className="ps-footer-meta">{pageSize}</span>
      <span className="ps-footer-divider" />
      <span className={`ps-footer-device${cutterStatus?.connected ? ' connected' : ''}`}><i /> {cutterStatus?.connected ? cutterStatus.address : 'TITAN CUTTER'} <b>{cutterStatus?.connected ? 'CONNECTED' : 'DISCONNECTED'}</b></span>
    </div>
  );
}

export function ProductionStatusBar() {
  const selectedIds = useCanvasStore((state) => state.selectedIds);
  const shapes = useCanvasStore((state) => state.shapes);
  const cursorX = useCanvasStore((state) => state.cursorX);
  const cursorY = useCanvasStore((state) => state.cursorY);
  const documentUnit = useCanvasStore((state) => state.documentUnit);
  const zoom = useCanvasStore((state) => state.zoom);
  const setZoom = useCanvasStore((state) => state.setZoom);
  const [engineLabel, setEngineLabel] = React.useState('ENGINE CHECKING');
  const selectedShape = selectedIds.length === 1 ? shapes.find((shape) => shape.id === selectedIds[0]) : undefined;
  const scale = documentUnit === 'millimeters' ? PX_PER_MM : 96;
  const unit = documentUnit === 'millimeters' ? 'mm' : 'in';
  const selection = selectedIds.length === 0
    ? 'No selection'
    : selectedIds.length === 1
      ? `${selectedShape?.type ?? 'Object'} selected`
      : `${selectedIds.length} objects selected`;

  React.useEffect(() => {
    const engine = window.titanPlotsync?.engine;
    if (!engine) {
      setEngineLabel('ENGINE UNAVAILABLE');
      return;
    }
    let active = true;
    void engine.getEngineVersions().then((result) => {
      if (!active) return;
      const versions = result.success ? Object.entries(result.versions ?? {}) : [];
      const version = versions.find(([name]) => name !== 'bridge')?.[1] ?? versions[0]?.[1];
      setEngineLabel(version ? `ENGINE ${version}` : 'ENGINE FALLBACK');
    }).catch(() => { if (active) setEngineLabel('ENGINE FALLBACK'); });
    return () => { active = false; };
  }, []);

  return (
    <div className="ps-production-status" aria-label="Workspace status">
      <span className="ps-status-hint">{selectedIds.length ? 'Drag to move · Shift-click to add · Ctrl+D to duplicate' : 'Select, import, or draw artwork to begin'}</span>
      <span className="ps-production-status-spacer" />
      <span className="ps-status-selection">{selection}</span>
      <span className="ps-status-divider" />
      <span className="ps-status-coordinates">X {formatCoordinate(cursorX / scale)} · Y {formatCoordinate(cursorY / scale)} {unit}</span>
      <span className="ps-status-divider" />
      <span className="ps-status-profile" title="Native engine bridge status">{engineLabel} · {documentUnit}</span>
      <button type="button" className="ps-status-zoom" onClick={() => setZoom(1)} title="Reset zoom to 100%">{Math.round(zoom * 100)}%</button>
    </div>
  );
}

function formatCoordinate(value: number): string {
  return Number(value.toFixed(2)).toString();
}
