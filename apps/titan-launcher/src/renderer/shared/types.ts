// ─────────────────────────────────────────────────────────────────────────────
// Titan Launcher — Shared Renderer Types
// ─────────────────────────────────────────────────────────────────────────────

export interface TitanApp {
  id:            string;
  name:          string;
  tagline:       string;
  icon:          string;
  phase:         number;
  status:        'installed' | 'update-available' | 'coming-soon';
  version?:      string;
  launchCommand?: string;
  category:      'production' | 'utility' | 'mobile';
  workspaces?:   string[];
}

export const TITAN_APPS: TitanApp[] = [
  {
    id: 'titan-plotsync',
    name: 'PlotSync',
    tagline: 'Design, cut & engrave workspace',
    icon: '✂️',
    phase: 2,
    status: 'installed',
    version: '0.1.0',
    launchCommand: 'titan-plotsync',
    category: 'production',
    workspaces: ['Cut', 'Engrave', 'Design'],
  },
  {
    id: 'titan-printsync',
    name: 'PrintSync',
    tagline: 'Print, RIP & production workspace',
    icon: '🖨️',
    phase: 2,
    status: 'installed',
    version: '0.1.0',
    launchCommand: 'titan-printsync',
    category: 'production',
    workspaces: ['RIP', 'DTF', 'Sign'],
  },
  {
    id: 'titan-fontsync',
    name: 'FontSync',
    tagline: 'Font management & cloud sync',
    icon: '🔤',
    phase: 3,
    status: 'installed',
    version: '0.1.0',
    launchCommand: 'titan-fontsync',
    category: 'utility',
  },
  {
    id: 'titan-production-manager',
    name: 'Production Manager',
    tagline: 'Job lifecycle & analytics',
    icon: '📊',
    phase: 5,
    status: 'installed',
    version: '0.1.0',
    launchCommand: 'titan-production-manager',
    category: 'utility',
  },
  {
    id: 'titan-webportal',
    name: 'Web Portal',
    tagline: 'Browser-based supervisor view',
    icon: '🌐',
    phase: 3,
    status: 'installed',
    version: '0.1.0',
    category: 'utility',
  },
  {
    id: 'titan-mobilesync',
    name: 'MobileSync',
    tagline: 'Mobile device & printer sync',
    icon: '📱',
    phase: 3,
    status: 'installed',
    version: '0.1.0',
    launchCommand: 'titan-mobilesync',
    category: 'mobile',
  },
];
