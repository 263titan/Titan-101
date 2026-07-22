import type { ReactNode } from 'react';
import { useState, useCallback } from 'react';

interface WorkspaceShellProps {
  title: string;
  navContent?: ReactNode;
  toolbarContent?: ReactNode;
  leftDocker?: ReactNode;
  rightDocker?: ReactNode;
  bottomDocker?: ReactNode;
  rightDockerCollapsed?: boolean;
  propertiesBarContent?: ReactNode;
  workspaceBarContent?: ReactNode;
  statusBarContent?: ReactNode;
  hideToolbarBack?: boolean;
  children: ReactNode;
  onBack: () => void;
}

const MENU_ITEMS = ['File', 'Edit', 'View', 'Workspace', 'Tools', 'Window', 'Help'] as const;

export function WorkspaceShell({
  title,
  navContent,
  toolbarContent,
  leftDocker,
  rightDocker,
  bottomDocker,
  rightDockerCollapsed,
  propertiesBarContent,
  workspaceBarContent,
  statusBarContent,
  hideToolbarBack,
  children,
  onBack,
}: WorkspaceShellProps) {
  const [openMenu, setOpenMenu] = useState<string | null>(null);

  const hasLeft = !!leftDocker;
  const hasRight = !!rightDocker;
  const hasBottom = !!bottomDocker;
  const hasProps = !!propertiesBarContent;
  const hasWs = !!workspaceBarContent;

  const hasExtraRows = hasProps || hasWs;

  const shellClass = [
    'ps-shell',
    hasExtraRows ? 'has-extra-rows' : '',
    hasBottom ? 'has-bottom-row' : '',
  ].filter(Boolean).join(' ');

  const mainClass = [
    'ps-main-grid',
    hasLeft ? 'has-left-docker' : '',
    hasRight ? 'has-right-docker' : '',
    (hasRight && rightDockerCollapsed) ? 'right-docker-collapsed' : '',
  ].filter(Boolean).join(' ');

  return (
    <div className={shellClass}>
      <div className="ps-aurora" />

      {/* Title Bar */}
      <header className="ps-titlebar">
        <span className="ps-titlebar-brand">TITAN {title}</span>
        <div className="ps-titlebar-menus">
          <div
            className="ps-menu-bar"
            onMouseLeave={() => setOpenMenu(null)}
          >
            {MENU_ITEMS.map((item) => (
              <div key={item} className="ps-menu-item-wrap">
                <button
                  className={`ps-menu-trigger ${openMenu === item ? 'open' : ''}`}
                  onClick={() => setOpenMenu(openMenu === item ? null : item)}
                  type="button"
                >
                  {item}
                </button>
                {openMenu === item && (
                  <div className="ps-menu-dropdown">
                    <button className="ps-menu-entry disabled" type="button">
                      <span>No actions available</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
        <div className="ps-titlebar-drag" />
        <div className="ps-titlebar-controls">
          <button className="ps-wc-btn" onClick={() => window.titanPrintsync.window.minimize()} type="button">
            <MinimizeIcon />
          </button>
          <button className="ps-wc-btn" onClick={() => window.titanPrintsync.window.maximize()} type="button">
            <MaximizeIcon />
          </button>
          <button className="ps-wc-btn ps-wc-close" onClick={() => window.titanPrintsync.window.close()} type="button">
            <CloseIcon />
          </button>
        </div>
      </header>

      {/* Toolbar */}
      <section className="ps-toolbar">
        {!hideToolbarBack && (
          <>
            <button className="ps-nav-back" onClick={onBack} type="button" title="Back to workspace selection">
              <BackIcon />
            </button>
            <div className="ps-toolbar-sep" />
          </>
        )}
        {toolbarContent}
      </section>

      {/* Properties strip */}
      {propertiesBarContent && (
        <section className="ps-props-bar">
          {propertiesBarContent}
        </section>
      )}

      {/* Workspace strip */}
      {workspaceBarContent && (
        <section className="ps-ws-bar">
          {workspaceBarContent}
        </section>
      )}

      {/* Main content grid (nav + canvas + dockers) */}
      <div className={mainClass}>
        <nav className="ps-nav-rail">
          {navContent}
        </nav>

        {leftDocker && (
          <aside className="ps-left-docker">
            {leftDocker}
          </aside>
        )}

        <main className="ps-canvas-area">
          {children}
        </main>

        {rightDocker && (
          <aside className="ps-right-docker">
            {rightDocker}
          </aside>
        )}
      </div>

      {/* Bottom Docker */}
      {bottomDocker && (
        <aside className="ps-bottom-docker">
          {bottomDocker}
        </aside>
      )}

      {/* Status Bar */}
      <footer className="ps-statusbar">
        {statusBarContent}
      </footer>
    </div>
  );
}

/* ── Inline SVG icons ────────────────────────────────────────────────────── */

function MinimizeIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d="M2 10h8" />
    </svg>
  );
}

function MaximizeIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5">
      <rect x="2" y="2" width="8" height="8" rx="1" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d="M3 3l6 6M9 3l-6 6" />
    </svg>
  );
}

function BackIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 3L5 7l4 4" />
    </svg>
  );
}
