// ─────────────────────────────────────────────────────────────────────────────
// PlotSync Design Studio — Custom Title Bar
// Frameless window title bar with embedded menus + window controls.
// ─────────────────────────────────────────────────────────────────────────────

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { MenuBar } from './MenuBar.js';

const api = window.titanPlotsync;

interface TitleBarProps {
  title?: string;
}

export function TitleBar({ title = 'Titan Design' }: TitleBarProps) {
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    api?.window.isMaximized().then(setIsMaximized);
    const unsub = api?.window.onMaximizeChanged(setIsMaximized);
    return () => { unsub?.(); };
  }, []);

  const handleMinimize = useCallback(() => { api?.window.minimize(); }, []);
  const handleMaximize = useCallback(() => { api?.window.maximize(); }, []);
  const handleClose = useCallback(() => { api?.window.close(); }, []);

  const isMac = navigator.platform === 'MacIntel';

  return (
    <div className="ps-titlebar">
      {/* macOS traffic light spacer */}
      {isMac && <div className="ps-titlebar-mac-spacer" />}

      {/* Menu bar — left side, draggable */}
      <div className="ps-titlebar-menus">
        <MenuBar />
      </div>

      {/* Center spacer — draggable area */}
      <div className="ps-titlebar-drag" />

      {/* Window title */}
      <div className="ps-titlebar-title">{title}</div>

      {/* Center spacer — draggable area */}
      <div className="ps-titlebar-drag" />

      {/* Window controls — right side */}
      {!isMac && (
        <div className="ps-titlebar-controls">
          <button className="ps-wc-btn" onClick={handleMinimize} title="Minimize">
            <svg width="10" height="1" viewBox="0 0 10 1" fill="currentColor"><rect width="10" height="1" /></svg>
          </button>
          <button className="ps-wc-btn" onClick={handleMaximize} title={isMaximized ? 'Restore' : 'Maximize'}>
            {isMaximized ? (
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1">
                <rect x="2.5" y="0" width="7.5" height="7.5" rx="0.5" />
                <rect x="0" y="2.5" width="7.5" height="7.5" rx="0.5" fill="var(--ps-bg-toolbar)" />
                <rect x="0" y="2.5" width="7.5" height="7.5" rx="0.5" />
              </svg>
            ) : (
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1">
                <rect x="0.5" y="0.5" width="9" height="9" rx="0.5" />
              </svg>
            )}
          </button>
          <button className="ps-wc-btn ps-wc-close" onClick={handleClose} title="Close">
            <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round">
              <path d="M1 1l8 8M9 1l-8 8" />
            </svg>
          </button>
        </div>
      )}
    </div>
  );
}
