import React, { useState, useCallback } from 'react';
import './PrintSyncShell.css';
import { MenuBar, getDefaultTitanMenus } from './MenuBar.js';
import { ContextualRibbon, RibbonSection, RibbonAction } from './ContextualRibbon.js';
import { LeftToolbar, getPrintSyncToolGroups } from './LeftToolbar.js';
import { RightDocker, DockerTab, ColorDocker, PropertiesInspector } from './RightDocker.js';
import {
  BottomPanel,
  SpoolerQueue,
  DeviceLog,
  HardwareDiagnostics,
  EngineTelemetry,
} from './BottomPanel.js';
import { DefaultStatusBar } from './StatusBar.js';

// ─────────────────────────────────────────────────────────────────────────────
// PrintSync Shell - Complete UI Shell for PrintSync Hub
// Integrates all global UI components for 8 specialized RIP workspaces
// ─────────────────────────────────────────────────────────────────────────────

export type PrintSyncWorkspace =
  | 'dtf'
  | 'uv-flatbed'
  | 'eco-solvent'
  | 'sublimation'
  | 'latex'
  | 'aqueous'
  | 'hard-solvent'
  | 'dtg';

export interface PrintSyncShellProps {
  workspace: PrintSyncWorkspace;
  children: React.ReactNode;
  className?: string;
  onWorkspaceChange?: (workspace: PrintSyncWorkspace) => void;
  onMenuAction?: (menuId: string, itemId: string) => void;
  onToolSelect?: (toolId: string) => void;
}

export function PrintSyncShell({
  workspace,
  children,
  className = '',
  onWorkspaceChange,
  onMenuAction,
  onToolSelect,
}: PrintSyncShellProps) {
  const [activeToolId, setActiveToolId] = useState('select');
  const [activeDockerTab, setActiveDockerTab] = useState('color');

  const handleToolSelect = useCallback(
    (toolId: string) => {
      setActiveToolId(toolId);
      if (onToolSelect) onToolSelect(toolId);
    },
    [onToolSelect],
  );

  const handleDockerTabChange = useCallback((tabId: string) => {
    setActiveDockerTab(tabId);
  }, []);

  // Get workspace-specific tool groups
  const toolGroups = getPrintSyncToolGroups();

  // Get workspace-specific ribbon sections
  const ribbonSections = getWorkspaceRibbonSections(workspace);

  // Get workspace-specific docker tabs
  const dockerTabs = getWorkspaceDockerTabs(workspace);

  // Get workspace-specific ribbon actions
  const ribbonActions = getWorkspaceRibbonActions(workspace);

  const workspaceName = getWorkspaceDisplayName(workspace);

  return (
    <div className={`titan-printsync-shell ${className}`}>
      {/* Global Menu Bar */}
      <MenuBar menus={getDefaultTitanMenus()} onMenuAction={onMenuAction} />

      {/* Contextual Ribbon */}
      <ContextualRibbon sections={ribbonSections} actions={ribbonActions} />

      {/* Main Content Area */}
      <div className="titan-printsync-main">
        {/* Left Toolbar */}
        <LeftToolbar
          groups={toolGroups}
          activeToolId={activeToolId}
          onToolSelect={handleToolSelect}
          orientation="vertical"
        />

        {/* Canvas Area */}
        <div className="titan-printsync-canvas">
          <div className="titan-printsync-workspace-badge">{workspaceName}</div>
          {children}
        </div>

        {/* Right Docker */}
        <RightDocker
          tabs={dockerTabs}
          defaultTab={activeDockerTab}
          onTabChange={handleDockerTabChange}
        />
      </div>

      {/* Bottom Panel */}
      <BottomPanel>
        <SpoolerQueue jobs={[]} />
      </BottomPanel>

      {/* Status Bar */}
      <DefaultStatusBar
        cursorX={0}
        cursorY={0}
        selectionCount={0}
        iccProfile="US Web Coated (SWOP) v2"
        iccCertified={true}
        bufferUsed={1024}
        bufferTotal={4096}
        cacheHitRate={92.3}
        licenseStatus="active"
        licenseTier="Professional"
        zoom={1}
        activeTool="Select"
        toolShortcut="V"
        toolEngine="titan-rip"
      />
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Workspace-Specific Configurations
// ─────────────────────────────────────────────────────────────────────────────

function getWorkspaceDisplayName(workspace: PrintSyncWorkspace): string {
  const names: Record<PrintSyncWorkspace, string> = {
    dtf: 'DTF (Direct-to-Film)',
    'uv-flatbed': 'UV Flatbed',
    'eco-solvent': 'Eco-Solvent',
    sublimation: 'Sublimation',
    latex: 'Latex',
    aqueous: 'Aqueous',
    'hard-solvent': 'Hard Solvent',
    dtg: 'DTG (Direct-to-Garment)',
  };
  return names[workspace];
}

function getWorkspaceRibbonSections(workspace: PrintSyncWorkspace): RibbonSection[] {
  const baseSections: RibbonSection[] = [
    {
      id: 'transform',
      title: 'Transform',
      content: (
        <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
          <span style={{ fontSize: '12px', color: '#888' }}>Transform controls</span>
        </div>
      ),
    },
  ];

  const workspaceSections: Record<PrintSyncWorkspace, RibbonSection[]> = {
    dtf: [
      ...baseSections,
      {
        id: 'underbase',
        title: 'Underbase',
        content: (
          <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
            <span style={{ fontSize: '12px', color: '#888' }}>Choke: 2px</span>
            <span style={{ fontSize: '12px', color: '#888' }}>Mode: Solid</span>
          </div>
        ),
      },
      {
        id: 'powder',
        title: 'Powder',
        content: (
          <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
            <span style={{ fontSize: '12px', color: '#888' }}>Shake: Auto</span>
            <span style={{ fontSize: '12px', color: '#888' }}>Cure: 15s</span>
          </div>
        ),
      },
    ],
    'uv-flatbed': [
      ...baseSections,
      {
        id: 'emboss',
        title: 'Emboss',
        content: (
          <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
            <span style={{ fontSize: '12px', color: '#888' }}>Depth: 0.5mm</span>
            <span style={{ fontSize: '12px', color: '#888' }}>Resolution: 1440dpi</span>
          </div>
        ),
      },
      {
        id: 'varnish',
        title: 'Varnish',
        content: (
          <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
            <span style={{ fontSize: '12px', color: '#888' }}>Gloss: High</span>
            <span style={{ fontSize: '12px', color: '#888' }}>Passes: 2</span>
          </div>
        ),
      },
    ],
    'eco-solvent': [
      ...baseSections,
      {
        id: 'heaters',
        title: 'Heaters',
        content: (
          <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
            <span style={{ fontSize: '12px', color: '#888' }}>Pre: 45°C</span>
            <span style={{ fontSize: '12px', color: '#888' }}>Print: 50°C</span>
            <span style={{ fontSize: '12px', color: '#888' }}>Post: 55°C</span>
          </div>
        ),
      },
      {
        id: 'tiling',
        title: 'Tiling',
        content: (
          <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
            <span style={{ fontSize: '12px', color: '#888' }}>Overlap: 10mm</span>
            <span style={{ fontSize: '12px', color: '#888' }}>Bleed: 5mm</span>
          </div>
        ),
      },
    ],
    sublimation: [
      ...baseSections,
      {
        id: 'transfer',
        title: 'Transfer',
        content: (
          <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
            <span style={{ fontSize: '12px', color: '#888' }}>Temp: 200°C</span>
            <span style={{ fontSize: '12px', color: '#888' }}>Time: 60s</span>
          </div>
        ),
      },
      {
        id: 'shrinkage',
        title: 'Shrinkage',
        content: (
          <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
            <span style={{ fontSize: '12px', color: '#888' }}>X: 2%</span>
            <span style={{ fontSize: '12px', color: '#888' }}>Y: 2%</span>
          </div>
        ),
      },
    ],
    latex: [
      ...baseSections,
      {
        id: 'curing',
        title: 'Curing',
        content: (
          <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
            <span style={{ fontSize: '12px', color: '#888' }}>Temp: 100°C</span>
            <span style={{ fontSize: '12px', color: '#888' }}>Zone: 3-pass</span>
          </div>
        ),
      },
      {
        id: 'optimizer',
        title: 'Optimizer',
        content: (
          <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
            <span style={{ fontSize: '12px', color: '#888' }}>Volume: 80%</span>
            <span style={{ fontSize: '12px', color: '#888' }}>Scratch: On</span>
          </div>
        ),
      },
    ],
    aqueous: [
      ...baseSections,
      {
        id: 'paper',
        title: 'Paper',
        content: (
          <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
            <span style={{ fontSize: '12px', color: '#888' }}>Type: Fine Art</span>
            <span style={{ fontSize: '12px', color: '#888' }}>Texture: Canvas</span>
          </div>
        ),
      },
      {
        id: 'black',
        title: 'Black Ink',
        content: (
          <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
            <span style={{ fontSize: '12px', color: '#888' }}>Mode: Photo Black</span>
            <span style={{ fontSize: '12px', color: '#888' }}>Bronze: On</span>
          </div>
        ),
      },
    ],
    'hard-solvent': [
      ...baseSections,
      {
        id: 'safety',
        title: 'Safety',
        content: (
          <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
            <span style={{ fontSize: '12px', color: '#888' }}>Vent: Auto</span>
            <span style={{ fontSize: '12px', color: '#888' }}>Outgas: 30m</span>
          </div>
        ),
      },
      {
        id: 'bleed',
        title: 'Bleed',
        content: (
          <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
            <span style={{ fontSize: '12px', color: '#888' }}>Limit: 300%</span>
            <span style={{ fontSize: '12px', color: '#888' }}>Drop: Large</span>
          </div>
        ),
      },
    ],
    dtg: [
      ...baseSections,
      {
        id: 'garment',
        title: 'Garment',
        content: (
          <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
            <span style={{ fontSize: '12px', color: '#888' }}>Color: Dark</span>
            <span style={{ fontSize: '12px', color: '#888' }}>Platen: Standard</span>
          </div>
        ),
      },
      {
        id: 'pretreat',
        title: 'Pretreat',
        content: (
          <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
            <span style={{ fontSize: '12px', color: '#888' }}>Density: 25g/sqft</span>
            <span style={{ fontSize: '12px', color: '#888' }}>Underbase: 2x</span>
          </div>
        ),
      },
    ],
  };

  return workspaceSections[workspace];
}

function getWorkspaceDockerTabs(workspace: PrintSyncWorkspace): DockerTab[] {
  const baseTabs: DockerTab[] = [
    {
      id: 'color',
      label: 'Color',
      content: (
        <ColorDocker
          mediaProfile="cmyk"
          renderingIntent="relative"
          inkLimits={{ c: 100, m: 100, y: 100, k: 100, total: 350 }}
          softProofEnabled={true}
          gamutWarningEnabled={false}
          onProfileChange={() => {}}
          onIntentChange={() => {}}
          onInkLimitChange={() => {}}
          onSoftProofToggle={() => {}}
          onGamutWarningToggle={() => {}}
        />
      ),
    },
    {
      id: 'properties',
      label: 'Properties',
      content: <PropertiesInspector object={undefined} onChange={() => {}} />,
    },
  ];

  const workspaceTabs: Record<PrintSyncWorkspace, DockerTab[]> = {
    dtf: [
      ...baseTabs,
      {
        id: 'white-ink',
        label: 'White Ink',
        content: <div style={{ padding: '12px', color: '#888' }}>White ink controls</div>,
      },
    ],
    'uv-flatbed': [
      ...baseTabs,
      {
        id: 'layers',
        label: 'Layers',
        content: <div style={{ padding: '12px', color: '#888' }}>UV layer stack</div>,
      },
    ],
    'eco-solvent': [
      ...baseTabs,
      {
        id: 'media',
        label: 'Media',
        content: <div style={{ padding: '12px', color: '#888' }}>Media presets</div>,
      },
    ],
    sublimation: [
      ...baseTabs,
      {
        id: 'paper',
        label: 'Paper',
        content: <div style={{ padding: '12px', color: '#888' }}>Transfer paper profiles</div>,
      },
    ],
    latex: [
      ...baseTabs,
      {
        id: 'curing',
        label: 'Curing',
        content: <div style={{ padding: '12px', color: '#888' }}>Thermal curing controls</div>,
      },
    ],
    aqueous: [
      ...baseTabs,
      {
        id: 'profile',
        label: 'Profile',
        content: <div style={{ padding: '12px', color: '#888' }}>Fine art profiles</div>,
      },
    ],
    'hard-solvent': [
      ...baseTabs,
      {
        id: 'safety',
        label: 'Safety',
        content: <div style={{ padding: '12px', color: '#888' }}>Safety limits</div>,
      },
    ],
    dtg: [
      ...baseTabs,
      {
        id: 'garment',
        label: 'Garment',
        content: <div style={{ padding: '12px', color: '#888' }}>Garment settings</div>,
      },
    ],
  };

  return workspaceTabs[workspace];
}

function getWorkspaceRibbonActions(workspace: PrintSyncWorkspace): RibbonAction[] {
  const baseActions: RibbonAction[] = [
    {
      id: 'undo',
      label: 'Undo',
      onClick: () => console.log('Undo'),
    },
    {
      id: 'redo',
      label: 'Redo',
      onClick: () => console.log('Redo'),
    },
  ];

  const workspaceActions: Record<PrintSyncWorkspace, RibbonAction[]> = {
    dtf: [
      ...baseActions,
      {
        id: 'mirror',
        label: 'Mirror',
        onClick: () => console.log('Mirror'),
      },
      {
        id: 'process',
        label: 'Process',
        primary: true,
        onClick: () => console.log('Process'),
      },
    ],
    'uv-flatbed': [
      ...baseActions,
      {
        id: 'emboss',
        label: 'Emboss',
        onClick: () => console.log('Emboss'),
      },
      {
        id: 'print',
        label: 'Print',
        primary: true,
        onClick: () => console.log('Print'),
      },
    ],
    'eco-solvent': [
      ...baseActions,
      {
        id: 'tile',
        label: 'Tile',
        onClick: () => console.log('Tile'),
      },
      {
        id: 'print',
        label: 'Print',
        primary: true,
        onClick: () => console.log('Print'),
      },
    ],
    sublimation: [
      ...baseActions,
      {
        id: 'flip',
        label: 'Flip',
        onClick: () => console.log('Flip'),
      },
      {
        id: 'transfer',
        label: 'Transfer',
        primary: true,
        onClick: () => console.log('Transfer'),
      },
    ],
    latex: [
      ...baseActions,
      {
        id: 'double-sided',
        label: 'Double-Sided',
        onClick: () => console.log('Double-Sided'),
      },
      {
        id: 'print',
        label: 'Print',
        primary: true,
        onClick: () => console.log('Print'),
      },
    ],
    aqueous: [
      ...baseActions,
      {
        id: 'profile',
        label: 'Profile',
        onClick: () => console.log('Profile'),
      },
      {
        id: 'print',
        label: 'Print',
        primary: true,
        onClick: () => console.log('Print'),
      },
    ],
    'hard-solvent': [
      ...baseActions,
      {
        id: 'vent',
        label: 'Vent',
        onClick: () => console.log('Vent'),
      },
      {
        id: 'print',
        label: 'Print',
        primary: true,
        onClick: () => console.log('Print'),
      },
    ],
    dtg: [
      ...baseActions,
      {
        id: 'pretreat',
        label: 'Pretreat',
        onClick: () => console.log('Pretreat'),
      },
      {
        id: 'print',
        label: 'Print',
        primary: true,
        onClick: () => console.log('Print'),
      },
    ],
  };

  return workspaceActions[workspace];
}
