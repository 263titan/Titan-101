import { useState, type ReactNode } from 'react';

interface DockerTab {
  id: string;
  label: string;
  description: string;
  icon: ReactNode;
}

interface RightDockerPanelProps {
  tabs: DockerTab[];
  defaultTab: string;
  collapsed: boolean;
  renderTab: (tabId: string) => ReactNode;
  onToggleCollapse: () => void;
}

export function RightDockerPanel({ tabs, defaultTab, collapsed, renderTab, onToggleCollapse }: RightDockerPanelProps) {
  const [activeTab, setActiveTab] = useState(defaultTab);
  const active = tabs.find((t) => t.id === activeTab) ?? tabs[0];

  if (!active) return null;

  return (
    <aside className={collapsed ? 'rp-panel rp-collapsed' : 'rp-panel'}>
      {!collapsed && (
        <section className="rp-content">
          <header className="rp-titlebar">
            <div className="rp-titlebar-info">
              <strong>{active.label}</strong>
              <span>{active.description}</span>
            </div>
          </header>
          <div className="rp-body" key={activeTab}>
            {renderTab(activeTab)}
          </div>
        </section>
      )}
      <nav className="rp-rail">
        <button
          className="rp-rail-toggle"
          onClick={onToggleCollapse}
          title={collapsed ? 'Expand panel' : 'Collapse panel'}
          type="button"
        >
          {collapsed ? <ChevronLeftIcon /> : <ChevronRightIcon />}
        </button>
        {tabs.map((tab) => (
          <button
            key={tab.id}
            className={activeTab === tab.id ? 'rp-tab active' : 'rp-tab'}
            onClick={() => {
              setActiveTab(tab.id);
              if (collapsed) onToggleCollapse();
            }}
            title={tab.description}
            type="button"
          >
            {tab.icon}
            <span>{tab.label}</span>
          </button>
        ))}
      </nav>
    </aside>
  );
}

/* ── Chevron icons for collapse toggle ──────────────────────────────────── */

function ChevronLeftIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10 4L6 8l4 4" />
    </svg>
  );
}

function ChevronRightIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 4l4 4-4 4" />
    </svg>
  );
}

/* ── Inline SVG Icons ──────────────────────────────────────────────────── */

export function QueueIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="7.5" cy="7.5" r="5.5" />
      <path d="M7.5 4.5v3l2 2" />
    </svg>
  );
}

export function PrinterIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 4V2.5a1 1 0 011-1h5a1 1 0 011 1V4" />
      <rect x="3" y="6" width="9" height="6" rx="1" />
      <path d="M4 9h7v3.5a1 1 0 01-1 1H5a1 1 0 01-1-1V9z" />
    </svg>
  );
}

export function ColorIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="7.5" cy="7.5" r="5" />
      <path d="M7.5 2.5A5 5 0 0112 9" />
      <path d="M3 9a5 5 0 019-2" />
    </svg>
  );
}

export function FolderIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2.5 3.5h4l1.5 1.5h4.5a1 1 0 011 1v5.5a1 1 0 01-1 1h-10a1 1 0 01-1-1V4.5a1 1 0 011-1z" />
    </svg>
  );
}

export function PathIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 11.5l3-8 3 8" />
      <path d="M5.5 9h4" />
    </svg>
  );
}

export function ArcIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2.5 11.5A6 6 0 0112.5 11.5" />
    </svg>
  );
}

export function DollarIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="7.5" cy="7.5" r="5" />
      <path d="M5.5 8.5a2 2 0 004 0 2 2 0 00-4 0" />
      <path d="M7.5 5v5" />
    </svg>
  );
}

export function TerminalIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="3" width="11" height="9" rx="1" />
      <path d="M5 6l2 1.5L5 9" />
    </svg>
  );
}

export function HealthIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 8h3l1.5-3 2 5 1.5-2H13" />
    </svg>
  );
}

export function InkIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M7.5 2s4.5 5 4.5 7.5a4.5 4.5 0 11-9 0C3 7 7.5 2 7.5 2z" />
      <path d="M5.5 9.5a2 2 0 002 2" />
    </svg>
  );
}

export function WrenchIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M13.5 5.5a3.5 3.5 0 01-4.6 3.3L4 13.7a1.2 1.2 0 01-1.7-1.7l4.9-4.9a3.5 3.5 0 014.6-3.9l-2 2 .7 2 2 .7 2-2a3.5 3.5 0 01-1 2.6z" />
    </svg>
  );
}
