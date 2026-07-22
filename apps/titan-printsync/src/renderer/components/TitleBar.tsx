import { useState, useRef, useEffect, type ReactNode } from 'react';

interface MenuItem {
  label: string;
  action?: () => void;
  separator?: boolean;
  disabled?: boolean;
}

interface MenuGroup {
  label: string;
  items: MenuItem[];
}

interface Props {
  menus: MenuGroup[];
  children?: ReactNode;
}

export function TitleBar({ menus, children }: Props) {
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    if (openMenu) document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [openMenu]);

  return (
    <div className="ps-titlebar-custom">
      {/* App icon / brand */}
      <div className="ps-titlebar-brand">
        <div className="ps-titlebar-logo">
          <span className="ps-titlebar-logo-mark">T</span>
        </div>
        <span className="ps-titlebar-app-name">PrintSync</span>
      </div>

      {/* Menu bar */}
      <div className="ps-titlebar-menus" ref={menuRef}>
        {menus.map((group) => (
          <div key={group.label} className="ps-titlebar-menu-item">
            <button
              className={`ps-titlebar-menu-trigger ${openMenu === group.label ? 'open' : ''}`}
              onClick={() => setOpenMenu(openMenu === group.label ? null : group.label)}
              onMouseEnter={() => openMenu && setOpenMenu(group.label)}
              type="button"
            >
              {group.label}
            </button>
            {openMenu === group.label && (
              <div className="ps-titlebar-dropdown">
                {group.items.map((item, i) =>
                  item.separator ? (
                    <div key={i} className="ps-titlebar-dropdown-sep" />
                  ) : (
                    <button
                      key={i}
                      className={`ps-titlebar-dropdown-item ${item.disabled ? 'disabled' : ''}`}
                      onClick={() => { item.action?.(); setOpenMenu(null); }}
                      disabled={item.disabled}
                      type="button"
                    >
                      {item.label}
                    </button>
                  )
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Center content (workspace name, status, etc.) */}
      <div className="ps-titlebar-center">
        {children}
      </div>

      {/* Spacer */}
      <div className="ps-titlebar-spacer" />

      {/* Window controls */}
      <div className="ps-titlebar-controls">
        <button className="ps-titlebar-ctrl" onClick={() => window.titanPrintsync?.window.minimize()} type="button" title="Minimize">
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.2"><path d="M2 6h8" /></svg>
        </button>
        <button className="ps-titlebar-ctrl" onClick={() => window.titanPrintsync?.window.maximize()} type="button" title="Maximize">
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.2"><rect x="2.5" y="2.5" width="7" height="7" rx="0.8" /></svg>
        </button>
        <button className="ps-titlebar-ctrl ps-titlebar-ctrl-close" onClick={() => window.titanPrintsync?.window.close()} type="button" title="Close">
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.2"><path d="M3 3l6 6M9 3l-6 6" /></svg>
        </button>
      </div>
    </div>
  );
}

/* ── Default menu configurations ──────────────────────────────────────── */

export function getDefaultMenus(onBack: () => void): MenuGroup[] {
  return [
    {
      label: 'File',
      items: [
        { label: 'New Project', action: () => {} },
        { label: 'Open Artwork…', action: () => {} },
        { separator: true, label: '' },
        { label: 'Save Project', action: () => {}, disabled: true },
        { label: 'Save As…', action: () => {}, disabled: true },
        { separator: true, label: '' },
        { label: 'Import from Hot Folder…', action: () => {} },
        { separator: true, label: '' },
        { label: 'Exit', action: () => window.titanPrintsync?.window.close() },
      ],
    },
    {
      label: 'Edit',
      items: [
        { label: 'Undo', action: () => {}, disabled: true },
        { label: 'Redo', action: () => {}, disabled: true },
        { separator: true, label: '' },
        { label: 'Preferences…', action: () => {} },
      ],
    },
    {
      label: 'View',
      items: [
        { label: 'Zoom In', action: () => {} },
        { label: 'Zoom Out', action: () => {} },
        { label: 'Fit to View', action: () => {} },
        { separator: true, label: '' },
        { label: 'Show Grid', action: () => {} },
        { label: 'Show Rulers', action: () => {} },
        { separator: true, label: '' },
        { label: 'Toggle Fullscreen', action: () => {} },
      ],
    },
    {
      label: 'Workspace',
      items: [
        { label: 'Back to Hub', action: onBack },
        { separator: true, label: '' },
        { label: 'UV Flatbed', action: () => {} },
        { label: 'DTF', action: () => {} },
        { label: 'Eco-Solvent', action: () => {} },
        { label: 'Sublimation', action: () => {} },
        { label: 'Latex', action: () => {} },
        { label: 'Aqueous', action: () => {} },
        { label: 'Hard Solvent', action: () => {} },
        { label: 'DTG', action: () => {} },
      ],
    },
    {
      label: 'Tools',
      items: [
        { label: 'Auto-Nest', action: () => {} },
        { label: 'Gang Sheet Pack', action: () => {} },
        { separator: true, label: '' },
        { label: 'Color Management', action: () => {} },
        { label: 'Linearization', action: () => {} },
        { separator: true, label: '' },
        { label: 'Calibration Wizard', action: () => {} },
      ],
    },
    {
      label: 'Window',
      items: [
        { label: 'Minimize', action: () => window.titanPrintsync?.window.minimize() },
        { label: 'Maximize', action: () => window.titanPrintsync?.window.maximize() },
        { separator: true, label: '' },
        { label: 'Close', action: () => window.titanPrintsync?.window.close() },
      ],
    },
    {
      label: 'Help',
      items: [
        { label: 'Documentation', action: () => {} },
        { label: 'Keyboard Shortcuts', action: () => {} },
        { separator: true, label: '' },
        { label: 'Check for Updates…', action: () => {} },
        { separator: true, label: '' },
        { label: 'About Titan PrintSync', action: () => {} },
      ],
    },
  ];
}
