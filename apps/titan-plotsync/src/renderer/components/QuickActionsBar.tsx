// ─────────────────────────────────────────────────────────────────────────────
// PlotSync — Production Quick Actions
// One-click design and contour-cut commands for the unified workspace.
// ─────────────────────────────────────────────────────────────────────────────

import React from 'react';

type QuickIconName = 'import' | 'select' | 'nodes' | 'weld' | 'hardware' | 'contour' | 'marks' | 'nest' | 'plot';

interface QuickActionsBarProps {
  activeToolId: string;
  onToolSelect: (toolId: string) => void;
  onImport: () => void;
  onContour: () => void;
  onRegistrationMarks: () => void;
  onNest: () => void;
  onPlotCut: () => void;
  onHardwareConnect: () => void;
}

interface QuickAction {
  id: string;
  label: string;
  icon: QuickIconName;
  title: string;
  onClick: () => void;
  active?: boolean;
  primary?: boolean;
}

export function QuickActionsBar({
  activeToolId,
  onToolSelect,
  onImport,
  onContour,
  onRegistrationMarks,
  onNest,
  onPlotCut,
  onHardwareConnect,
}: QuickActionsBarProps) {
  const actions: QuickAction[] = [
    { id: 'import', label: 'Import', icon: 'import', title: 'Import vector artwork (Ctrl+I)', onClick: onImport },
    { id: 'select', label: 'Select', icon: 'select', title: 'Select and move objects (V)', onClick: () => onToolSelect('pick'), active: activeToolId === 'pick' },
    { id: 'nodes', label: 'Edit Nodes', icon: 'nodes', title: 'Edit paths and nodes (F10)', onClick: () => onToolSelect('shape-edit'), active: activeToolId === 'shape-edit' },
    { id: 'weld', label: 'Weld', icon: 'weld', title: 'Activate the union paths tool', onClick: () => onToolSelect('boolean-union'), active: activeToolId === 'boolean-union' },
    { id: 'hardware', label: 'Cutter', icon: 'hardware', title: 'Connect a cutter (driver auto-discovery)', onClick: onHardwareConnect },
    { id: 'contour', label: 'Contour', icon: 'contour', title: 'Create a contour cutline', onClick: onContour },
    { id: 'marks', label: 'Reg Marks', icon: 'marks', title: 'Show or hide registration marks', onClick: onRegistrationMarks },
    { id: 'nest', label: 'Nest', icon: 'nest', title: 'Open True-Shape Nesting', onClick: onNest },
    { id: 'plot', label: 'Plot & Cut', icon: 'plot', title: 'Prepare a plot and contour-cut job', onClick: onPlotCut, primary: true },
  ];

  return (
    <nav className="ps-quick-actions" aria-label="PlotSync quick actions">
      <div className="ps-quick-actions-group" aria-label="Design actions">
        {actions.slice(0, 4).map((action) => <QuickActionButton key={action.id} action={action} />)}
      </div>
      <span className="ps-quick-actions-separator" aria-hidden="true" />
      <div className="ps-quick-actions-group" aria-label="Production actions">
        {actions.slice(4).map((action) => <QuickActionButton key={action.id} action={action} />)}
      </div>
    </nav>
  );
}

function QuickActionButton({ action }: { action: QuickAction }) {
  return (
    <button
      type="button"
      className={`ps-quick-action${action.active ? ' active' : ''}${action.primary ? ' primary' : ''}`}
      title={action.title}
      aria-pressed={action.active || undefined}
      onClick={action.onClick}
    >
      <span className="ps-quick-action-icon"><QuickActionIcon name={action.icon} /></span>
      <span className="ps-quick-action-label">{action.label}</span>
    </button>
  );
}

function QuickActionIcon({ name }: { name: QuickIconName }) {
  const common = { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };

  switch (name) {
    case 'import':
      return <svg {...common}><path d="M8 2v8M5 7l3 3 3-3M3 11v2h10v-2" /></svg>;
    case 'select':
      return <svg {...common}><path d="M3 2.3 12.7 8 8.8 9.1 7.3 13.3 3 2.3Z" /><path d="m9.6 10.2 2.4 2.5" /></svg>;
    case 'nodes':
      return <svg {...common}><path d="M2.5 12.5C5 5.5 8 12 13.5 3.5" /><circle cx="2.5" cy="12.5" r="1.2" /><circle cx="8" cy="8" r="1.2" /><circle cx="13.5" cy="3.5" r="1.2" /></svg>;
    case 'weld':
      return <svg {...common}><path d="M7.2 5.1 5.7 3.6a2.1 2.1 0 0 0-3 3l2.2 2.2a2.1 2.1 0 0 0 3 0l1-1" /><path d="m8.8 10.9 1.5 1.5a2.1 2.1 0 0 0 3-3l-2.2-2.2a2.1 2.1 0 0 0-3 0l-1 1" /><path d="m5.6 10.4 4.8-4.8" /></svg>;
    case 'hardware':
      return <svg {...common}><path d="M6 3v4M10 3v4" /><path d="M5 7h6l2.5 3.2a1.8 1.8 0 0 1 .35 1.06V13H2.15v-1.74A1.8 1.8 0 0 1 2.5 10.2L5 7Z" /><rect x="2" y="13" width="12" height="1.8" rx=".6" /><circle cx="11" cy="10" r=".8" fill="currentColor" /></svg>;
    case 'contour':
      return <svg {...common}><circle cx="8" cy="8" r="2.4" /><circle cx="8" cy="8" r="5.2" strokeDasharray="2 1.5" /><path d="M12.5 3.5 14 2" /></svg>;
    case 'marks':
      return <svg {...common}><circle cx="8" cy="8" r="2.1" /><circle cx="8" cy="8" r="5" /><path d="M8 1v2M8 13v2M1 8h2M13 8h2" /></svg>;
    case 'nest':
      return <svg {...common}><rect x="2" y="2" width="4.5" height="4.5" rx=".7" /><rect x="9.5" y="2" width="4.5" height="4.5" rx=".7" /><rect x="5.75" y="9.5" width="4.5" height="4.5" rx=".7" /><path d="M8 6.5v2M6.5 8h3" /></svg>;
    case 'plot':
      return <svg {...common}><path d="M2 4h12v7H2z" /><path d="M4 11v2h8v-2M5 7h6M11.5 2.5v3" /><circle cx="11.5" cy="9" r=".7" fill="currentColor" /></svg>;
  }
}
