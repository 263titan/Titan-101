import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Hexagon, X, CheckCircle2, AlertTriangle,
  Info, XCircle, Home, History, Cloud, Settings,
  Monitor, Cpu, ExternalLink, HelpCircle, BookOpen,
  MessageSquare, RefreshCw, Layers,
} from 'lucide-react';
import { useLauncherStore } from '../store/launcher-store.js';
import { ScreeningPanel } from './ScreeningPanel.js';

// ─────────────────────────────────────────────────────────────────────────────
// DashboardScreen — Command Center layout
// ─────────────────────────────────────────────────────────────────────────────

type NavItem = 'home' | 'recent' | 'cloud' | 'settings' | 'screening';

const NAV_ICONS: Record<NavItem, typeof Home> = {
  home: Home,
  recent: History,
  cloud: Cloud,
  settings: Settings,
  screening: Layers,
};

const NAV_LABELS: Record<NavItem, string> = {
  home: 'Home',
  recent: 'Recent',
  cloud: 'Cloud',
  settings: 'Settings',
  screening: 'Resolution',
};

const PRODUCT_CONFIG: Record<string, { color: string; badge: string }> = {
  'titan-plotsync':          { color: '#00AD80', badge: 'Ready' },
  'titan-printsync':         { color: '#d1892b', badge: 'Ready' },
  'titan-fontsync':          { color: '#8b5cf6', badge: 'Ready' },
  'titan-production-manager': { color: '#3586a7', badge: 'Ready' },
  'titan-webportal':         { color: '#3586a7', badge: 'Ready' },
  'titan-mobilesync':         { color: '#e44b8a', badge: 'Ready' },
};

const VERSION = 'v0.1.1';

export function DashboardScreen() {
  const {
    auth, logout, systemInfo, loadSystemInfo,
    apps, selectApp, launchApp,
    launchingAppId, runningApps,
    notifications, dismissNotification,
  } = useLauncherStore();

  const [activeNav, setActiveNav] = useState<NavItem>('home');
  const [clock, setClock] = useState('');
  const [showAbout, setShowAbout] = useState(false);
  const [showHelpMenu, setShowHelpMenu] = useState(false);

  useEffect(() => { void loadSystemInfo(); }, [loadSystemInfo]);

  useEffect(() => {
    const tick = () => {
      const now = new Date();
      setClock(now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    };
    tick();
    const ci = setInterval(tick, 30_000);
    return () => clearInterval(ci);
  }, []);

  return (
    <div className="titan-command-center">
      <div className="titan-aurora" />

      {/* ── Nav Rail ──────────────────────────────────────────────────── */}
      <nav className="titan-nav-rail">
        <div className="titan-nav-brand">
          <div className="titan-nav-brand-icon">
            <Hexagon size={18} style={{ color: '#92d7bd', position: 'relative', zIndex: 1 }} strokeWidth={2} />
          </div>
        </div>

        <div className="titan-nav-items">
          {(Object.keys(NAV_ICONS) as NavItem[]).map((key) => {
            const Icon = NAV_ICONS[key];
            const isActive = activeNav === key;
            return (
              <button
                key={key}
                className={`titan-nav-item ${isActive ? 'active' : ''}`}
                onClick={() => setActiveNav(key)}
                type="button"
              >
                <Icon size={18} />
                <span className="titan-nav-label">{NAV_LABELS[key]}</span>
                {isActive && <span className="titan-nav-dot" />}
              </button>
            );
          })}
        </div>

        <div className="titan-nav-footer">
          <span className="titan-nav-clock">{clock}</span>
        </div>
      </nav>

      {/* ── Command Stage ─────────────────────────────────────────────── */}
      {activeNav === 'screening' ? (
        <ScreeningPanel onBack={() => setActiveNav('home')} />
      ) : (
      <div className="titan-command-stage">
        {/* Header */}
        <header className="titan-command-header drag">
          <div className="titan-command-brand no-drag">
            <div className="titan-command-brand-icon">
              <Hexagon size={16} style={{ color: '#92d7bd' }} strokeWidth={2} />
            </div>
            <div className="titan-command-brand-text">
              <strong>Titan Suite</strong>
              <span>Production Intelligence Platform</span>
            </div>
          </div>
          <div className="titan-header-decor" />
          <div className="titan-header-meta no-drag">
            {systemInfo?.devMode && (
              <div className="flex items-center gap-1.5 px-2 py-1 rounded-md" style={{ background: 'rgba(228, 79, 47, 0.15)', border: '1px solid rgba(228, 79, 47, 0.3)' }}>
                <span className="w-1.5 h-1.5 rounded-full" style={{ background: '#e44f2f', animation: 'dev-mode-pulse 2s infinite' }} />
                <span className="text-[10px] font-semibold" style={{ color: '#e44f2f' }}>DEV MODE</span>
              </div>
            )}
            <span className="titan-header-online">
              <span className="titan-live-dot" />
              All Systems Online
            </span>
            <div className="w-px h-4" style={{ background: 'var(--titan-border)' }} />
            <span className="text-[11px]" style={{ color: 'var(--titan-text-dim)' }}>
              {auth.userName}
            </span>
            <div className="relative">
              <button
                onClick={() => setShowHelpMenu(!showHelpMenu)}
                className="flex items-center gap-1.5 text-[11px] px-2 py-1 rounded-md transition-all duration-200"
                style={{ color: 'var(--titan-text-dim)' }}
                onMouseEnter={(e) => { e.currentTarget.style.color = 'var(--titan-text)'; e.currentTarget.style.background = 'rgba(26,36,42,0.5)'; }}
                onMouseLeave={(e) => { e.currentTarget.style.color = 'var(--titan-text-dim)'; e.currentTarget.style.background = 'transparent'; }}
              >
                <HelpCircle size={13} />
                Help
              </button>
              <AnimatePresence>
                {showHelpMenu && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setShowHelpMenu(false)} />
                    <motion.div
                      className="absolute right-0 top-full mt-1 z-50 w-48 py-1 rounded-xl overflow-hidden"
                      style={{
                        background: 'rgba(14, 22, 26, 0.95)',
                        backdropFilter: 'blur(20px)',
                        border: '1px solid var(--titan-border)',
                        boxShadow: '0 16px 48px rgba(0, 0, 0, 0.5)',
                      }}
                      initial={{ opacity: 0, y: -4, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -4, scale: 0.97 }}
                      transition={{ duration: 0.15 }}
                    >
                      <HelpMenuItem
                        icon={<Info size={13} />}
                        label="About Titan"
                        onClick={() => { setShowHelpMenu(false); setShowAbout(true); }}
                      />
                      <HelpMenuItem
                        icon={<BookOpen size={13} />}
                        label="Documentation"
                        onClick={() => { setShowHelpMenu(false); void window.titan.system.openExternal('https://docs.titan-suite.com'); }}
                      />
                      <HelpMenuItem
                        icon={<MessageSquare size={13} />}
                        label="Support"
                        onClick={() => { setShowHelpMenu(false); void window.titan.system.openExternal('https://titan-suite.com/support'); }}
                      />
                      <div className="h-px my-1" style={{ background: 'var(--titan-border)' }} />
                      <HelpMenuItem
                        icon={<RefreshCw size={13} />}
                        label="Check for Updates"
                        onClick={() => setShowHelpMenu(false)}
                      />
                      <div className="h-px my-1" style={{ background: 'var(--titan-border)' }} />
                      <HelpMenuItem
                        icon={<X size={13} />}
                        label="Sign Out"
                        onClick={() => { setShowHelpMenu(false); void logout(); }}
                      />
                    </motion.div>
                  </>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        {/* Main — Product Grid */}
        <div className="titan-product-grid" style={{ overflowY: 'auto' }}>
          {apps.map(app => {
            const cfg = PRODUCT_CONFIG[app.id] ?? { color: '#9dafb5', badge: app.status };
            const accent40 = cfg.color + '40';
            const isLaunching = launchingAppId === app.id;
            const isRunning  = runningApps.has(app.id);
            return (
              <button
                key={app.id}
                className={`titan-product-card${isLaunching ? ' titan-card-launching' : ''}`}
                style={{ '--card-accent': cfg.color } as React.CSSProperties}
                disabled={isLaunching}
                onClick={() => {
                  if (app.status === 'installed') {
                    void launchApp(app.id);
                  } else {
                    selectApp(app.id);
                  }
                }}
                type="button"
              >
                <div className="titan-card-glow" />
                <span className="titan-card-accent" />

                {/* Loading bar */}
                {isLaunching && (
                  <div className="titan-card-loading-bar">
                    <div className="titan-card-loading-bar-fill" style={{ background: cfg.color }} />
                  </div>
                )}

                <div className="titan-card-preview">
                  <ProductPreview appId={app.id} accent={cfg.color} />
                </div>
                <div className="titan-card-body">
                  <div className="titan-card-title-row">
                    <strong className="titan-card-title">{app.name}</strong>
                    <span
                      className="titan-card-badge"
                      style={{ borderColor: accent40, color: cfg.color }}
                    >
                      {isLaunching ? 'Starting…' : isRunning ? 'Running' : app.status === 'installed' ? 'Ready' : cfg.badge}
                    </span>
                  </div>
                  <span className="titan-card-desc">{app.tagline}</span>
                </div>
                <div className="titan-card-arrow">
                  <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                    <path d="M3 11L11 3M11 3H5M11 3V9" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </div>
              </button>
            );
          })}
        </div>

        {/* Footer */}
        <footer className="titan-command-footer">
          <div className="titan-footer-group">
            <span className="titan-pulse-dot green" />
            <span className="titan-footer-stat">3 Machines</span>
          </div>
          <span className="titan-footer-divider" />
          <div className="titan-footer-group">
            <span className="titan-pulse-dot amber" />
            <span className="titan-footer-stat">1 Active Job</span>
          </div>
          <span className="titan-footer-divider" />
          <div className="titan-footer-group">
            <span className="titan-pulse-dot green" />
            <span className="titan-footer-stat">Online</span>
          </div>
          <span className="titan-footer-divider" />
          <span className="titan-footer-version">Titan Suite {VERSION}</span>
        </footer>
      </div>
      )}

      {/* ── Notifications ─────────────────────────────────────────────── */}
      <NotificationStack notifications={notifications} onDismiss={dismissNotification} />

      {/* ── About Modal ───────────────────────────────────────────────── */}
      <AnimatePresence>
        {showAbout && systemInfo && (
          <AboutModal
            info={systemInfo}
            userName={auth.userName}
            userEmail={auth.userEmail}
            onClose={() => setShowAbout(false)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// SVG Product Previews
// ─────────────────────────────────────────────────────────────────────────────

function ProductPreview({ appId, accent }: { appId: string; accent: string }) {
  switch (appId) {
    case 'titan-plotsync':          return <PlotSyncPreview accent={accent} />;
    case 'titan-printsync':         return <PrintSyncPreview accent={accent} />;
    case 'titan-fontsync':          return <FontSyncPreview accent={accent} />;
    case 'titan-production-manager': return <ProductionManagerPreview accent={accent} />;
    case 'titan-webportal':         return <WebPortalPreview accent={accent} />;
    case 'titan-mobilesync':         return <MobileSyncPreview accent={accent} />;
    default:                        return <DefaultPreview accent={accent} />;
  }
}

function PlotSyncPreview({ accent }: { accent: string }) {
  return (
    <svg viewBox="0 0 260 120" fill="none" className="tprod-svg">
      <rect x="15" y="12" width="230" height="96" rx="6" stroke={accent} strokeOpacity="0.15" strokeWidth="1" />
      <path d="M30 52 L55 82 L80 38 L105 92 L130 42 L155 88 L180 35 L205 78 L230 48" stroke={accent} strokeOpacity="0.55" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" fill="none" className="tprod-trace" />
      <path d="M40 68 L65 28 L90 72 L115 30 L140 64 L165 24 L190 58 L215 40" stroke={accent} strokeOpacity="0.18" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" fill="none" className="tprod-trace" style={{ animationDelay: '0.6s' }} />
      <circle cx="30" cy="52" r="2.5" fill={accent} opacity="0.4" className="tprod-node" />
      <circle cx="105" cy="92" r="2.5" fill={accent} opacity="0.4" className="tprod-node" style={{ animationDelay: '0.3s' }} />
      <circle cx="180" cy="35" r="2.5" fill={accent} opacity="0.4" className="tprod-node" style={{ animationDelay: '0.6s' }} />
      <rect x="20" y="16" width="7" height="7" rx="1.5" stroke={accent} strokeOpacity="0.3" strokeWidth="1" />
      <rect x="233" y="16" width="7" height="7" rx="1.5" stroke={accent} strokeOpacity="0.3" strokeWidth="1" />
      <rect x="20" y="97" width="7" height="7" rx="1.5" stroke={accent} strokeOpacity="0.3" strokeWidth="1" />
      <rect x="233" y="97" width="7" height="7" rx="1.5" stroke={accent} strokeOpacity="0.3" strokeWidth="1" />
    </svg>
  );
}

function PrintSyncPreview({ accent }: { accent: string }) {
  return (
    <svg viewBox="0 0 260 120" fill="none" className="tprod-svg">
      <rect x="20" y="16" width="220" height="88" rx="4" fill={accent} fillOpacity="0.04" stroke={accent} strokeOpacity="0.15" strokeWidth="1" />
      <rect x="36" y="30" width="188" height="14" rx="3" fill={accent} fillOpacity="0.1" />
      <rect x="36" y="50" width="148" height="14" rx="3" fill={accent} fillOpacity="0.06" />
      <rect x="36" y="70" width="108" height="14" rx="3" fill={accent} fillOpacity="0.04" />
      <rect x="196" y="50" width="28" height="14" rx="3" fill={accent} fillOpacity="0.12" className="tprod-float" />
      <rect x="184" y="70" width="40" height="20" rx="4" fill={accent} fillOpacity="0.1" className="tprod-float" style={{ animationDelay: '0.4s' }} />
      <circle cx="230" cy="96" r="8" fill={accent} fillOpacity="0.06" className="tprod-pulse" />
      <circle cx="230" cy="96" r="14" fill={accent} fillOpacity="0.03" className="tprod-pulse" style={{ animationDelay: '0.3s' }} />
    </svg>
  );
}

function FontSyncPreview({ accent }: { accent: string }) {
  return (
    <svg viewBox="0 0 260 120" fill="none" className="tprod-svg">
      <rect x="30" y="15" width="200" height="90" rx="6" fill={accent} fillOpacity="0.03" stroke={accent} strokeOpacity="0.12" strokeWidth="1" />
      <text x="50" y="55" fontSize="28" fontWeight="700" fill={accent} fillOpacity="0.2" fontFamily="serif">Aa</text>
      <text x="110" y="55" fontSize="28" fontWeight="700" fill={accent} fillOpacity="0.12" fontFamily="serif">Bb</text>
      <text x="170" y="55" fontSize="28" fontWeight="700" fill={accent} fillOpacity="0.08" fontFamily="serif">Cc</text>
      <rect x="40" y="72" width="60" height="6" rx="2" fill={accent} fillOpacity="0.08" className="tprod-float" />
      <rect x="110" y="72" width="50" height="6" rx="2" fill={accent} fillOpacity="0.06" className="tprod-float" style={{ animationDelay: '0.3s' }} />
      <rect x="170" y="72" width="40" height="6" rx="2" fill={accent} fillOpacity="0.04" className="tprod-float" style={{ animationDelay: '0.6s' }} />
      <circle cx="200" cy="95" r="8" fill={accent} fillOpacity="0.05" className="tprod-pulse" />
      <circle cx="200" cy="95" r="14" fill={accent} fillOpacity="0.025" className="tprod-pulse" style={{ animationDelay: '0.4s' }} />
    </svg>
  );
}

function ProductionManagerPreview({ accent }: { accent: string }) {
  return (
    <svg viewBox="0 0 260 120" fill="none" className="tprod-svg">
      <circle cx="60" cy="60" r="18" fill={accent} fillOpacity="0.06" stroke={accent} strokeOpacity="0.2" strokeWidth="1" />
      <circle cx="130" cy="35" r="16" fill={accent} fillOpacity="0.05" stroke={accent} strokeOpacity="0.18" strokeWidth="1" />
      <circle cx="200" cy="60" r="18" fill={accent} fillOpacity="0.06" stroke={accent} strokeOpacity="0.2" strokeWidth="1" />
      <circle cx="130" cy="90" r="14" fill={accent} fillOpacity="0.04" stroke={accent} strokeOpacity="0.15" strokeWidth="1" />
      <line x1="78" y1="54" x2="114" y2="40" stroke={accent} strokeOpacity="0.3" strokeWidth="1" strokeLinecap="round" className="tprod-trace" />
      <line x1="146" y1="35" x2="182" y2="54" stroke={accent} strokeOpacity="0.3" strokeWidth="1" strokeLinecap="round" className="tprod-trace" style={{ animationDelay: '0.3s' }} />
      <line x1="130" y1="51" x2="130" y2="76" stroke={accent} strokeOpacity="0.2" strokeWidth="1" strokeLinecap="round" className="tprod-trace" style={{ animationDelay: '0.6s' }} />
      <circle cx="60" cy="60" r="3" fill={accent} opacity="0.3" className="tprod-node" />
      <circle cx="130" cy="35" r="3" fill={accent} opacity="0.3" className="tprod-node" style={{ animationDelay: '0.3s' }} />
      <circle cx="200" cy="60" r="3" fill={accent} opacity="0.3" className="tprod-node" style={{ animationDelay: '0.6s' }} />
      <circle cx="130" cy="90" r="3" fill={accent} opacity="0.3" className="tprod-node" style={{ animationDelay: '0.9s' }} />
    </svg>
  );
}

function WebPortalPreview({ accent }: { accent: string }) {
  return (
    <svg viewBox="0 0 260 120" fill="none" className="tprod-svg">
      <rect x="35" y="14" width="190" height="92" rx="6" fill={accent} fillOpacity="0.03" stroke={accent} strokeOpacity="0.12" strokeWidth="1" />
      <rect x="35" y="14" width="190" height="16" rx="6" fill={accent} fillOpacity="0.06" />
      <circle cx="47" cy="22" r="2.5" fill={accent} fillOpacity="0.2" />
      <circle cx="55" cy="22" r="2.5" fill={accent} fillOpacity="0.15" />
      <circle cx="63" cy="22" r="2.5" fill={accent} fillOpacity="0.1" />
      <rect x="45" y="40" width="80" height="6" rx="2" fill={accent} fillOpacity="0.08" className="tprod-float" />
      <rect x="45" y="52" width="170" height="3" rx="1.5" fill={accent} fillOpacity="0.04" />
      <rect x="45" y="60" width="140" height="3" rx="1.5" fill={accent} fillOpacity="0.03" />
      <rect x="45" y="72" width="55" height="22" rx="4" fill={accent} fillOpacity="0.06" stroke={accent} strokeOpacity="0.08" strokeWidth="0.5" className="tprod-float" style={{ animationDelay: '0.3s' }} />
      <rect x="110" y="72" width="55" height="22" rx="4" fill={accent} fillOpacity="0.04" className="tprod-float" style={{ animationDelay: '0.5s' }} />
      <rect x="175" y="72" width="55" height="22" rx="4" fill={accent} fillOpacity="0.04" className="tprod-float" style={{ animationDelay: '0.7s' }} />
    </svg>
  );
}

function MobileSyncPreview({ accent }: { accent: string }) {
  return (
    <svg viewBox="0 0 260 120" fill="none" className="tprod-svg">
      {/* Phone */}
      <rect x="90" y="10" width="52" height="100" rx="8" fill={accent} fillOpacity="0.04" stroke={accent} strokeOpacity="0.18" strokeWidth="1" />
      <rect x="96" y="18" width="40" height="72" rx="2" fill={accent} fillOpacity="0.06" />
      <circle cx="116" cy="100" r="3" fill={accent} fillOpacity="0.12" />
      {/* Signal arcs left */}
      <path d="M78 60 Q68 50 58 60" stroke={accent} strokeOpacity="0.25" strokeWidth="1.2" fill="none" className="tprod-float" />
      <path d="M82 60 Q72 45 62 60" stroke={accent} strokeOpacity="0.15" strokeWidth="1" fill="none" className="tprod-float" style={{ animationDelay: '0.2s' }} />
      <path d="M86 60 Q76 40 66 60" stroke={accent} strokeOpacity="0.08" strokeWidth="0.8" fill="none" className="tprod-float" style={{ animationDelay: '0.4s' }} />
      {/* Signal arcs right */}
      <path d="M154 60 Q164 50 174 60" stroke={accent} strokeOpacity="0.25" strokeWidth="1.2" fill="none" className="tprod-float" style={{ animationDelay: '0.1s' }} />
      <path d="M150 60 Q160 45 170 60" stroke={accent} strokeOpacity="0.15" strokeWidth="1" fill="none" className="tprod-float" style={{ animationDelay: '0.3s' }} />
      <path d="M146 60 Q156 40 166 60" stroke={accent} strokeOpacity="0.08" strokeWidth="0.8" fill="none" className="tprod-float" style={{ animationDelay: '0.5s' }} />
      {/* Sync dots */}
      <circle cx="42" cy="60" r="3.5" fill={accent} fillOpacity="0.15" className="tprod-pulse" />
      <circle cx="42" cy="60" r="7" fill={accent} fillOpacity="0.06" className="tprod-pulse" style={{ animationDelay: '0.2s' }} />
      <circle cx="190" cy="60" r="3.5" fill={accent} fillOpacity="0.15" className="tprod-pulse" style={{ animationDelay: '0.3s' }} />
      <circle cx="190" cy="60" r="7" fill={accent} fillOpacity="0.06" className="tprod-pulse" style={{ animationDelay: '0.5s' }} />
      {/* Printer silhouette bottom-right */}
      <rect x="180" y="85" width="36" height="20" rx="3" fill={accent} fillOpacity="0.06" stroke={accent} strokeOpacity="0.1" strokeWidth="0.7" />
      <rect x="184" y="82" width="28" height="5" rx="2" fill={accent} fillOpacity="0.08" />
      <rect x="190" y="105" width="16" height="2" rx="1" fill={accent} fillOpacity="0.1" />
      {/* Data stream line */}
      <line x1="60" y1="60" x2="90" y2="60" stroke={accent} strokeOpacity="0.12" strokeWidth="0.8" strokeDasharray="3 3" className="tprod-trace" />
      <line x1="142" y1="60" x2="180" y2="60" stroke={accent} strokeOpacity="0.12" strokeWidth="0.8" strokeDasharray="3 3" className="tprod-trace" style={{ animationDelay: '0.4s' }} />
    </svg>
  );
}

function DefaultPreview({ accent }: { accent: string }) {
  return (
    <svg viewBox="0 0 260 120" fill="none" className="tprod-svg">
      <rect x="40" y="15" width="180" height="90" rx="6" fill={accent} fillOpacity="0.03" stroke={accent} strokeOpacity="0.1" strokeWidth="1" />
      <rect x="55" y="30" width="70" height="8" rx="3" fill={accent} fillOpacity="0.1" className="tprod-float" />
      <rect x="55" y="45" width="150" height="3" rx="1.5" fill={accent} fillOpacity="0.05" />
      <rect x="55" y="53" width="120" height="3" rx="1.5" fill={accent} fillOpacity="0.04" />
      <rect x="55" y="65" width="60" height="28" rx="4" fill={accent} fillOpacity="0.05" stroke={accent} strokeOpacity="0.08" strokeWidth="0.5" />
      <rect x="125" y="65" width="60" height="28" rx="4" fill={accent} fillOpacity="0.04" className="tprod-float" style={{ animationDelay: '0.3s' }} />
      <circle cx="200" cy="80" r="6" fill={accent} fillOpacity="0.05" className="tprod-pulse" />
      <circle cx="200" cy="80" r="12" fill={accent} fillOpacity="0.025" className="tprod-pulse" style={{ animationDelay: '0.3s' }} />
    </svg>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Sub-components
// ─────────────────────────────────────────────────────────────────────────────

function HelpMenuItem({ icon, label, onClick }: {
  icon: React.ReactNode; label: string; onClick: () => void;
}) {
  return (
    <button
      className="w-full text-left flex items-center gap-2.5 px-3 py-1.5 text-[12px] transition-colors duration-150"
      style={{ color: 'var(--titan-text-muted)' }}
      onClick={onClick}
      onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(26,36,42,0.5)'; e.currentTarget.style.color = 'var(--titan-text)'; }}
      onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--titan-text-muted)'; }}
    >
      <span className="flex-shrink-0 opacity-60">{icon}</span>
      {label}
    </button>
  );
}

function AboutModal({ info, userName, userEmail, onClose }: {
  info: { version: string; platform: string; arch: string; nodeVersion: string; electronVersion: string };
  userName?: string; userEmail?: string; onClose: () => void;
}) {
  return (
    <motion.div
      className="fixed inset-0 z-50 flex items-center justify-center"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.15 }}
    >
      <div
        className="absolute inset-0"
        style={{ background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)' }}
        onClick={onClose}
      />

      <motion.div
        className="relative w-full max-w-sm mx-4 rounded-2xl overflow-hidden"
        style={{
          background: 'rgba(14, 22, 26, 0.95)',
          backdropFilter: 'blur(20px)',
          border: '1px solid var(--titan-border)',
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.6)',
        }}
        initial={{ opacity: 0, scale: 0.95, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 8 }}
        transition={{ duration: 0.2 }}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4">
          <div className="flex items-center gap-3">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center"
              style={{
                background: 'rgba(31,138,109,0.1)',
                border: '1px solid rgba(31,138,109,0.2)',
              }}
            >
              <Hexagon size={18} style={{ color: '#92d7bd' }} strokeWidth={1.5} />
            </div>
            <div>
              <h2 className="text-[14px] font-bold" style={{ color: 'var(--titan-text)' }}>
                Titan Production Suite
              </h2>
              <p className="text-[11px]" style={{ color: 'var(--titan-text-dim)' }}>
                Version {info.version}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-lg flex items-center justify-center transition-colors"
            style={{ color: 'var(--titan-text-dim)' }}
            onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(26,36,42,0.5)'; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
          >
            <X size={14} />
          </button>
        </div>

        <div className="h-px mx-5" style={{ background: 'var(--titan-border)' }} />

        {/* System info */}
        <div className="px-5 py-4">
          <p className="text-[10px] font-semibold uppercase tracking-widest mb-3" style={{ color: 'var(--titan-text-dim)' }}>
            System Information
          </p>
          <div className="flex flex-col gap-2">
            {[
              { icon: <Monitor size={12} />, label: 'Platform', value: info.platform },
              { icon: <Cpu size={12} />, label: 'Architecture', value: info.arch },
              { icon: <Info size={12} />, label: 'Node.js', value: info.nodeVersion },
              { icon: <Info size={12} />, label: 'Electron', value: info.electronVersion },
            ].map(({ icon, label, value }) => (
              <div key={label} className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-[11px]" style={{ color: 'var(--titan-text-muted)' }}>
                  {icon} {label}
                </span>
                <span className="text-[11px] font-medium" style={{ color: 'var(--titan-text)' }}>{value}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="h-px mx-5" style={{ background: 'var(--titan-border)' }} />

        {/* Account */}
        <div className="px-5 py-4">
          <p className="text-[10px] font-semibold uppercase tracking-widest mb-3" style={{ color: 'var(--titan-text-dim)' }}>
            Account
          </p>
          <div className="flex flex-col gap-2">
            {userName && (
              <div className="flex justify-between">
                <span className="text-[11px]" style={{ color: 'var(--titan-text-muted)' }}>Name</span>
                <span className="text-[11px] font-medium" style={{ color: 'var(--titan-text)' }}>{userName}</span>
              </div>
            )}
            {userEmail && (
              <div className="flex justify-between">
                <span className="text-[11px]" style={{ color: 'var(--titan-text-muted)' }}>Email</span>
                <span className="text-[11px] font-medium" style={{ color: 'var(--titan-text)' }}>{userEmail}</span>
              </div>
            )}
            <div className="flex justify-between items-center">
              <span className="text-[11px]" style={{ color: 'var(--titan-text-muted)' }}>License</span>
              <span
                className="text-[10px] font-medium px-2 py-0.5 rounded-md"
                style={{ color: 'var(--titan-emerald)', background: 'var(--titan-emerald-subtle)' }}
              >
                Developer
              </span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 flex items-center justify-between" style={{ background: 'rgba(255,255,255,0.02)' }}>
          <span className="text-[10px]" style={{ color: 'var(--titan-text-dim)' }}>
            © 2024 Titan Production Suite
          </span>
          <button
            className="flex items-center gap-1 text-[10px] hover:underline"
            style={{ color: 'var(--titan-emerald)' }}
            onClick={() => void window.titan.system.openExternal('https://titan-suite.com')}
          >
            titan-suite.com <ExternalLink size={9} />
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

function NotificationStack({ notifications, onDismiss }: {
  notifications: Array<{ id: string; message: string; type: string }>;
  onDismiss: (id: string) => void;
}) {
  if (notifications.length === 0) return null;

  const typeConfig: Record<string, { icon: React.ReactNode; color: string; border: string }> = {
    success: { icon: <CheckCircle2 size={13} />, color: '#00AD80', border: 'rgba(0,173,128,0.3)' },
    error:   { icon: <XCircle size={13} />, color: '#e44f2f', border: 'rgba(228,79,47,0.3)' },
    warning: { icon: <AlertTriangle size={13} />, color: '#d1892b', border: 'rgba(209,137,43,0.3)' },
    info:    { icon: <Info size={13} />, color: '#3586a7', border: 'rgba(53,134,167,0.3)' },
  };

  return (
    <div className="fixed bottom-12 right-4 z-50 flex flex-col gap-2 max-w-xs w-full pointer-events-none">
      {notifications.map(n => {
        const config = typeConfig[n.type] ?? typeConfig['info']!;
        return (
          <motion.div
            key={n.id}
            className="pointer-events-auto flex items-start gap-2.5 p-3 rounded-xl"
            style={{
              background: 'rgba(14, 22, 26, 0.9)',
              backdropFilter: 'blur(16px)',
              borderLeft: `3px solid ${config.color}`,
              border: `1px solid ${config.border}`,
              borderLeftWidth: '3px',
              borderLeftColor: config.color,
              boxShadow: '0 8px 24px rgba(0, 0, 0, 0.4)',
            }}
            initial={{ opacity: 0, x: 16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 16 }}
            transition={{ duration: 0.2 }}
          >
            <span style={{ color: config.color }}>{config.icon}</span>
            <p className="flex-1 text-[11px]" style={{ color: 'var(--titan-text)' }}>
              {n.message}
            </p>
            <button
              onClick={() => onDismiss(n.id)}
              className="flex-shrink-0"
              style={{ color: 'var(--titan-text-dim)' }}
            >
              <X size={12} />
            </button>
          </motion.div>
        );
      })}
    </div>
  );
}
