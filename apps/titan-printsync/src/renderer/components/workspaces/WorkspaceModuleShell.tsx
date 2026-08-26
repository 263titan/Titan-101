/* eslint-disable no-console */
import { useState, type ReactNode, useEffect } from 'react';
import type { ModuleConfig, LayerDef, ToolDef } from '../../lib/module-config.js';
import { useWorkspaceStore } from '../../state/useWorkspaceStore.js';
import { InfinitePrintCanvas } from '../InfinitePrintCanvas.js';
import { CanvasOverlayRenderer } from '../CanvasOverlayRenderer.js';
import { SceneOverlay } from '../SceneOverlay.js';
import { HorizontalRuler, VerticalRuler, RulerCorner } from '../Rulers.js';

interface Props {
  config: ModuleConfig;
  onBack: () => void;
  children?: ReactNode;
}

export function WorkspaceModuleShell({ config, onBack, children }: Props) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { devices, startRipJob: _startRipJob, cancelRipJob: _cancelRipJob } = useWorkspaceStore();
  const activeCount = devices.filter((d) => d.status === 'printing').length;

  const [activeTool, setActiveTool] = useState('select');
  const [overlayIndex, setOverlayIndex] = useState(0);
  const [layerStates, setLayerStates] = useState<Record<string, boolean>>(
    Object.fromEntries(config.layers.map((l) => [l.id, l.defaultOn]))
  );
  const [toolValues, setToolValues] = useState<Record<string, number | boolean | string>>(
    Object.fromEntries(config.tools.map((t) => [t.id, t.defaultValue ?? (t.type === 'toggle' ? false : t.type === 'slider' ? (t.min ?? 0) : '')]))
  );
  const [rightTab, setRightTab] = useState(config.rightTabs[0]?.id ?? 'layers');
  const [rightCollapsed, setRightCollapsed] = useState(false);
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const [_ripProgress, setRipProgress] = useState<Record<string, { progress: number; stage: string }>>({});

  const toggleLayer = (id: string) => setLayerStates((prev) => ({ ...prev, [id]: !prev[id] }));
  const setToolValue = (id: string, val: number | boolean | string) => setToolValues((prev) => ({ ...prev, [id]: val }));
  const activeOverlay = config.overlays[overlayIndex] ?? config.overlays[0];

  // Listen for RIP progress updates from main process
  useEffect(() => {
    const handleRipProgress = (_data: { jobId, stage, progress, message }) => {
      setRipProgress(prev => ({
        ...prev,
        [jobId]: { progress, stage, message },
      }));
    };

    const handleRipComplete = (_data: { jobId, success, bytesOutput, duration, stages }) => {
      setRipProgress(prev => ({
        ...prev,
        [jobId]: { progress: 100, stage: 'complete', message: success ? 'Complete' : 'Failed' },
      }));
    };

    // Use the proper IPC API from preload script
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const unsubscribeProgress = (window as any).titanPrintsync?.pipeline?.onProgress?.(handleRipProgress);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const unsubscribeComplete = (window as any).titanPrintsync?.pipeline?.onComplete?.(handleRipComplete);

    return () => {
      unsubscribeProgress?.();
      unsubscribeComplete?.();
    };
  }, []);

  // Handle button clicks that should trigger real RIP functionality
  const handleToolButtonClick = async (toolId: string) => {
    if (toolId === 'gang-nest' || toolId === 'auto-panel') {
      // Call the real pipeline functions
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const result = await (window as any).titanPrintsync.print.startRip({
          width: activeOverlay.widthMm,
          height: activeOverlay.heightMm || activeOverlay.widthMm * 0.3,
          dpi: 1440,
          channels: 4,
          renderingIntent: 'relative',
          screeningMethod: 'am',
          frequencyLpi: 175,
        });
        console.log('RIP job started:', result);
      } catch (error) {
        console.error('Failed to start RIP job:', error);
      }
    }
  };

  if (!activeOverlay) return null;

  return (
    <div className="ps-workspace-layout">
      {/* 1. Workspace Left Toolbar (48px) */}
      <aside className="ps-workspace-left-toolbar">
        <button className="ps-left-tool" onClick={onBack} title="Back to Hub" type="button" style={{ marginBottom: 4 }}>
          <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 3L5 7l4 4" />
          </svg>
        </button>
        <div className="ps-left-tool-sep" />
        {config.leftTools.map((tool) => (
          <button
            key={tool.id}
            className={`ps-left-tool ${activeTool === tool.id ? 'active' : ''}`}
            onClick={() => setActiveTool(tool.id)}
            title={tool.label}
            type="button"
          >
            <ToolIcon icon={tool.icon} />
          </button>
        ))}
      </aside>

      {/* 3. Center Canvas Viewport */}
      <main className="ps-workspace-canvas-area">
        <header className="ps-workspace-header">
          <div className="ps-workspace-header-left">
            <span className="ps-workspace-header-module">{config.name}</span>
          </div>
          <div className="ps-workspace-header-right">
            <span className="ps-workspace-header-status">{activeCount}/{devices.length} printing</span>
          </div>
        </header>
        <div className="ps-canvas-with-rulers" style={{ width: '100%', height: '100%', flex: 1, minHeight: 0 }}>
          <RulerCorner />
          <HorizontalRuler />
          <VerticalRuler />
          <div className="ps-workspace-canvas-container" style={{ position: 'relative', overflow: 'hidden' }}>
            <InfinitePrintCanvas
              media={{ widthMm: activeOverlay.widthMm, heightMm: activeOverlay.heightMm > 0 ? activeOverlay.heightMm : activeOverlay.widthMm * 0.3 }}
            />
            <CanvasOverlayRenderer
              overlays={config.overlays}
              activeIndex={overlayIndex}
              onSelect={setOverlayIndex}
            />
            <SceneOverlay />
            {children}
          </div>
        </div>
      </main>

      {/* 4. Right Docker Panel (320px) */}
      <aside className={`ps-workspace-right-docker ${rightCollapsed ? 'collapsed' : ''}`}>
        {!rightCollapsed && (
          <div className="ps-right-docker-content">
            <header className="ps-right-docker-header">
              <span className="ps-right-docker-title">{config.name} Agenda</span>
            </header>

            {/* Right docker tab bar */}
            <nav className="ps-right-docker-tabs">
              {config.rightTabs.map((tab) => (
                <button
                  key={tab.id}
                  className={`ps-right-tab ${rightTab === tab.id ? 'active' : ''}`}
                  onClick={() => setRightTab(tab.id)}
                  title={tab.description}
                  type="button"
                >
                  <RightTabIcon icon={tab.icon} />
                  <span>{tab.label}</span>
                </button>
              ))}
            </nav>

            {/* Right docker body */}
            <div className="ps-right-docker-body" key={rightTab}>
              {rightTab === 'layers' && (
                <div className="ps-right-section">
                  <div className="ps-right-section-title">Layer Stack</div>
                  {config.layers.map((layer) => (
                    <LayerRow key={layer.id} layer={layer} active={layerStates[layer.id] ?? false} onToggle={() => toggleLayer(layer.id)} />
                  ))}
                </div>
              )}
              {rightTab !== 'layers' && (
                <RightDockerAgenda
                  module={config}
                  activeTab={rightTab}
                  toolValues={toolValues}
                  onToolChange={setToolValue}
                  onButtonClick={handleToolButtonClick}
                />
              )}
            </div>
          </div>
        )}

        <nav className="ps-right-docker-rail">
          <button className="ps-right-rail-toggle" onClick={() => setRightCollapsed((v) => !v)} type="button" title={rightCollapsed ? 'Expand' : 'Collapse'}>
            {rightCollapsed ? (
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M5 3l4 4-4 4" /></svg>
            ) : (
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M9 3L5 7l4 4" /></svg>
            )}
          </button>
          {config.rightTabs.map((tab) => (
            <button
              key={tab.id}
              className={`ps-right-rail-tab ${rightTab === tab.id ? 'active' : ''}`}
              onClick={() => { setRightTab(tab.id); if (rightCollapsed) setRightCollapsed(false); }}
              title={tab.label}
              type="button"
            >
              <RightTabIcon icon={tab.icon} />
            </button>
          ))}
        </nav>
      </aside>
    </div>
  );
}

/* ── Right Docker Agenda Content ──────────────────────────────────────── */

function RightDockerAgenda({ module, activeTab, toolValues, onToolChange, onButtonClick: _onButtonClick }: {
  module: ModuleConfig;
  activeTab: string;
  toolValues: Record<string, number | boolean | string>;
  onToolChange: (id: string, val: number | boolean | string) => void;
  onButtonClick: (toolId: string) => void;
}) {
  const tab = module.rightTabs.find((t) => t.id === activeTab);
  if (!tab) return null;

  const relevantTools = module.tools.filter((t) => {
    if (activeTab === 'properties') return true;
    if (activeTab === 'zheight') return t.id.includes('height') || t.id.includes('emboss');
    if (activeTab === 'curing') return t.id.includes('cure') || t.id.includes('uv') || t.id.includes('intensity') || t.id.includes('airflow');
    if (activeTab === 'white-ink' || activeTab === 'white-density') return t.id.includes('white') || t.id.includes('choke') || t.id.includes('spread') || t.id.includes('density');
    if (activeTab === 'gang-sheet') return t.id.includes('gang') || t.id.includes('nest');
    if (activeTab === 'dryer') return t.id.includes('dryer') || t.id.includes('powder') || t.id.includes('temp') || t.id.includes('press');
    if (activeTab === 'paneling') return t.id.includes('panel') || t.id.includes('seam') || t.id.includes('flip') || t.id.includes('grommet');
    if (activeTab === 'heaters') return t.id.includes('heater') || t.id.includes('pre-') || t.id.includes('print-') || t.id.includes('post-');
    if (activeTab === 'til') return t.id.includes('ink-limit');
    if (activeTab === 'anti-banding') return t.id.includes('anti-banding') || t.id.includes('interlace');
    if (activeTab === 'hem') return t.id.includes('hem') || t.id.includes('mesh');
    if (activeTab === 'shrinkage') return t.id.includes('shrink');
    if (activeTab === 'icc') return t.id.includes('icc');
    if (activeTab === 'heat-press') return t.id.includes('heat') || t.id.includes('press');
    if (activeTab === 'optimizer') return t.id.includes('optimizer') || t.id.includes('media');
    if (activeTab === 'double-sided') return t.id.includes('double') || t.id.includes('opos');
    if (activeTab === 'black-mode') return t.id.includes('black');
    if (activeTab === 'dithering') return t.id.includes('dither') || t.id.includes('dpi');
    if (activeTab === 'proofing') return t.id.includes('proof') || t.id.includes('border');
    if (activeTab === 'substrate') return t.id.includes('garment') || t.id.includes('mask') || t.id.includes('fabric');
    if (activeTab === 'pretreat') return t.id.includes('pretreat') || t.id.includes('fabric');
    return false;
  });

  if (relevantTools.length === 0) {
    return (
      <div className="ps-right-section">
        <div className="ps-right-section-title">{tab.description}</div>
        <div className="ps-right-empty">No controls for this section.</div>
      </div>
    );
  }

  return (
    <div className="ps-right-section">
      <div className="ps-right-section-title">{tab.description}</div>
      {relevantTools.map((tool) => (
        <ToolRow 
          key={tool.id} 
          tool={tool} 
          value={toolValues[tool.id] ?? ''} 
          onChange={(v) => onToolChange(tool.id, v)}
          onButtonClick={handleToolButtonClick}
        />
      ))}
    </div>
  );
}

/* ── Layer Row ──────────────────────────────────────────────────────────── */

function LayerRow({ layer, active, onToggle }: { layer: LayerDef; active: boolean; onToggle: () => void }) {
  return (
    <div className="ps-layer-row" style={{ opacity: active ? 1 : 0.45 }} onClick={onToggle}>
      <div className="ps-layer-visibility">
        {active ? (
          <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M1 8s3-5 7-5 7 5 7 5-3 5-7 5S1 8 1 8z" /><circle cx="8" cy="8" r="2" /></svg>
        ) : (
          <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M1 8s3-5 7-5 7 5 7 5-3 5-7 5S1 8 1 8z" opacity="0.3" /><path d="M2 14L14 2" /></svg>
        )}
      </div>
      <div className="ps-layer-swatch" style={{ background: layer.color }} />
      <div className="ps-layer-info">
        <div className="ps-layer-name">{layer.name}</div>
        <div className="ps-layer-desc">{layer.description}</div>
      </div>
    </div>
  );
}

/* ── Tool Row ───────────────────────────────────────────────────────────── */

function ToolRow({ tool, value, onChange, onButtonClick: _onButtonClick }: { 
  tool: ToolDef; 
  value: number | boolean | string; 
  onChange: (v: number | boolean | string) => void;
  onButtonClick?: (toolId: string) => void;
}) {
  if (tool.type === 'toggle') {
    return (
      <div className="ps-tool-row">
        <div className="ps-tool-label">{tool.label}</div>
        <button className={`ps-tool-toggle ${value ? 'active' : ''}`} onClick={() => onChange(!value)} type="button" title={tool.description}>
          <div className="ps-tool-toggle-thumb" />
        </button>
      </div>
    );
  }

  if (tool.type === 'slider') {
    const numVal = typeof value === 'number' ? value : (tool.defaultValue as number) ?? tool.min ?? 0;
    return (
      <div className="ps-tool-row">
        <div className="ps-tool-label">{tool.label}</div>
        <div className="ps-tool-slider-row">
          <input type="range" className="ps-tool-slider" min={tool.min} max={tool.max} step={tool.step} value={numVal} onChange={(e) => onChange(parseFloat(e.target.value))} title={tool.description} />
          <span className="ps-tool-value">{numVal}{tool.unit}</span>
        </div>
      </div>
    );
  }

  if (tool.type === 'select') {
    return (
      <div className="ps-tool-row">
        <div className="ps-tool-label">{tool.label}</div>
        <select className="ps-tool-select" value={value as string} onChange={(e) => onChange(e.target.value)} title={tool.description}>
          {tool.options?.map((opt) => (<option key={opt.value} value={opt.value}>{opt.label}</option>))}
        </select>
      </div>
    );
  }

  if (tool.type === 'button') {
    return (
      <div className="ps-tool-row">
        <button className="ps-tool-btn-action" type="button" title={tool.description} onClick={() => handleToolButtonClick(tool.id)}>
          {tool.label}
        </button>
      </div>
    );
  }

  return null;
}

/* ── Left Toolbar Tool Icons ──────────────────────────────────────────── */

function ToolIcon({ icon }: { icon: string }) {
  switch (icon) {
    case 'select': return <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M2 2l4 11 2-4.5L12.5 6z" /></svg>;
    case 'pan': return <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M7.5 1v13M1 7.5h13" /></svg>;
    case 'measure': return <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M2 13l11-11M4 11l-2 2M11 4l2-2" /></svg>;
    case 'pin': return <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="7.5" cy="5" r="2" /><path d="M7.5 7v6" /><path d="M5 13h5" /></svg>;
    case 'brush': return <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M11 2l2 2-7 7H4v-2z" /></svg>;
    case 'emboss': return <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="3" y="3" width="9" height="9" rx="1" /><path d="M3 6h9M6 3v9" /></svg>;
    case 'gang': return <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="2" y="2" width="5" height="5" rx="1" /><rect x="8" y="2" width="5" height="5" rx="1" /><rect x="2" y="8" width="5" height="5" rx="1" /><rect x="8" y="8" width="5" height="5" rx="1" /></svg>;
    case 'knockout': return <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="7.5" cy="7.5" r="5" /><path d="M4 11l7-7" /></svg>;
    case 'mirror': return <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M2 4h11M2 11h11M7.5 2v11" /></svg>;
    case 'panel': return <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="2" y="2" width="4.5" height="11" rx="1" /><rect x="8.5" y="2" width="4.5" height="11" rx="1" /></svg>;
    case 'grommet': return <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="7.5" cy="7.5" r="4" /><circle cx="7.5" cy="7.5" r="1.5" fill="currentColor" stroke="none" /></svg>;
    case 'crop': return <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M4 1v10h10M1 4h10v10" /></svg>;
    case 'platen': return <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="3" y="3" width="9" height="9" rx="1" /><circle cx="7.5" cy="7.5" r="2" /></svg>;
    case 'pretreat': return <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M7.5 2a4 4 0 014 4c0 2-4 6-4 6s-4-4-4-6a4 4 0 014-4z" /></svg>;
    case 'weld': return <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="2" y="5" width="11" height="5" rx="1" /><path d="M5 5v-2M10 5v-2M5 10v2M10 10v2" /></svg>;
    case 'shrink': return <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M3 3l9 9M12 3l-9 9" /><path d="M3 3h3M3 3v3M12 12h-3M12 12v-3" /></svg>;
    case 'barcode': return <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M3 3h1v9H3M5 3h1v9H5M7 3h.5v9H7M9 3h1v9H9M11 3h1v9h-1" /></svg>;
    case 'double': return <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="2" y="3" width="5" height="9" rx="1" /><rect x="8" y="3" width="5" height="9" rx="1" /></svg>;
    case 'proof': return <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M2 4h11M2 7h11M2 10h11" /><circle cx="4" cy="4" r="1" fill="currentColor" stroke="none" /><circle cx="8" cy="7" r="1" fill="currentColor" stroke="none" /><circle cx="6" cy="10" r="1" fill="currentColor" stroke="none" /></svg>;
    default: return <span>?</span>;
  }
}

/* ── Right Tab Icons ───────────────────────────────────────────────────── */

function RightTabIcon({ icon }: { icon: string }) {
  switch (icon) {
    case 'layers': return <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M7 2L2 5l5 3 5-3z" /><path d="M2 7l5 3 5-3M2 9l5 3 5-3" /></svg>;
    case 'white': return <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="7" cy="7" r="5" /><circle cx="7" cy="7" r="2" /></svg>;
    case 'gang': return <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="2" y="2" width="4" height="4" rx="0.5" /><rect x="8" y="2" width="4" height="4" rx="0.5" /><rect x="2" y="8" width="4" height="4" rx="0.5" /><rect x="8" y="8" width="4" height="4" rx="0.5" /></svg>;
    case 'dryer': return <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M4 2v10M7 4v8M10 2v10" /><path d="M3 5h2M6 7h2M9 4h2" /></svg>;
    case 'panel': return <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="2" y="2" width="4" height="10" rx="0.5" /><rect x="8" y="2" width="4" height="10" rx="0.5" /></svg>;
    case 'heater': return <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M5 2c0 2 2 2 2 4s-2 2-2 4" /><path d="M9 2c0 2-2 2-2 4s2 2 2 4" /></svg>;
    case 'properties': return <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="2" y="2" width="10" height="10" rx="1" /><path d="M5 5h4M5 7h3M5 9h2" /></svg>;
    case 'ink': return <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M4 2h6l1 4-4 6-4-6z" /></svg>;
    case 'banding': return <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M2 4h10M2 7h10M2 10h10" /></svg>;
    case 'hem': return <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="2" y="2" width="10" height="10" rx="1" /><path d="M2 5h10M2 9h10" /></svg>;
    case 'shrink': return <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M3 3l8 8M11 3l-8 8" /></svg>;
    case 'color': return <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="7" cy="7" r="5" /><path d="M7 2a5 5 0 015 5" /></svg>;
    case 'heat': return <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M5 2c0 2 2 2 2 4s-2 2-2 4" /><path d="M9 2c0 2-2 2-2 4s2 2 2 4" /></svg>;
    case 'primer': return <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="3" y="2" width="8" height="10" rx="1" /><path d="M5 5h4M5 7h4M5 9h4" /></svg>;
    case 'substrate': return <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="2" y="2" width="10" height="10" rx="1" /><circle cx="7" cy="7" r="3" /></svg>;
    case 'pretreat': return <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M7 2a4 4 0 014 4c0 2-4 6-4 6s-4-4-4-6a4 4 0 014-4z" /></svg>;
    case 'dither': return <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="4" cy="4" r="1" fill="currentColor" stroke="none" /><circle cx="10" cy="4" r="1" fill="currentColor" stroke="none" /><circle cx="7" cy="7" r="1" fill="currentColor" stroke="none" /><circle cx="4" cy="10" r="1" fill="currentColor" stroke="none" /><circle cx="10" cy="10" r="1" fill="currentColor" stroke="none" /></svg>;
    case 'proof': return <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M2 4h10M2 7h10M2 10h10" /><circle cx="4" cy="4" r="1" fill="currentColor" stroke="none" /><circle cx="8" cy="7" r="1" fill="currentColor" stroke="none" /></svg>;
    default: return <span>·</span>;
  }
}
