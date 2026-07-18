// ─────────────────────────────────────────────────────────────────────────────
// Titan Launcher — Shared types between main and renderer
// ─────────────────────────────────────────────────────────────────────────────
import type { TitanBridgeApi } from '../preload/index.js';

declare global {
  interface Window {
    titan: TitanBridgeApi;
  }
}

// ── App metadata ──────────────────────────────────────────────────────────────
export type AppId =
  | 'titan-plotsync'
  | 'titan-printsync'
  | 'titan-fontsync'
  | 'titan-production-manager'
  | 'titan-cloudsync'
  | 'titan-mobilesync';

export type AppStatus = 'installed' | 'update-available' | 'not-installed' | 'coming-soon';

export interface TitanApp {
  id:           AppId;
  name:         string;
  tagline:      string;
  icon:         string;       // emoji or SVG path
  status:       AppStatus;
  version?:     string;
  phase:        1 | 2 | 3 | 4 | 5;
  launchCommand?: string;
  docsUrl?:     string;
}

export const TITAN_APPS: TitanApp[] = [
  {
    id: 'titan-plotsync', name: 'PlotSync', phase: 2,
    tagline: 'Vector design & contour cutting',
    icon: '✂️', status: 'installed', version: '0.1.1',
    launchCommand: 'titan-plotsync',
  },
  {
    id: 'titan-printsync', name: 'PrintSync', phase: 2,
    tagline: 'Professional RIP & print management',
    icon: '🖨️', status: 'installed', version: '0.1.1',
    launchCommand: 'titan-printsync',
  },
  {
    id: 'titan-fontsync', name: 'FontSync', phase: 3,
    tagline: 'Font library management & cloud sync',
    icon: '🔤', status: 'installed', version: '0.1.0',
    launchCommand: 'titan-fontsync',
  },
  {
    id: 'titan-production-manager', name: 'Production Manager', phase: 5,
    tagline: 'Enterprise workflow & job tracking',
    icon: '📊', status: 'installed', version: '0.1.0',
    launchCommand: 'titan-production-manager',
  },
  {
    id: 'titan-cloudsync', name: 'CloudSync', phase: 3,
    tagline: 'Cloud sync & remote job submission',
    icon: '☁️', status: 'installed', version: '0.1.0',
    launchCommand: 'titan-cloudsync',
  },
  {
    id: 'titan-mobilesync', name: 'MobileSync', phase: 3,
    tagline: 'Monitor production from your phone',
    icon: '📱', status: 'coming-soon',
  },
];
