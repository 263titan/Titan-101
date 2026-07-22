import { useHubStore, type MainHubTab } from '../store/useHubStore.js';
import { WORKSPACES } from '../workspace-config.js';
import type { WorkspaceId } from '../workspace-config.js';
import { GetStartedPanel } from './hub/GetStartedPanel.js';
import { WorkspacePanel } from './hub/WorkspacePanel.js';
import { TutorialsPanel } from './hub/TutorialsPanel.js';
import { NewsPanel } from './hub/NewsPanel.js';
import { StorePanel } from './hub/StorePanel.js';

interface Props {
  version: string;
  onLaunchModule: (module: WorkspaceId) => void;
}

const TABS: { id: MainHubTab; label: string; icon: JSX.Element }[] = [
  {
    id: 'get-started',
    label: 'Get Started',
    icon: (
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" width="20" height="20">
        <path d="M3 10l7-7 7 7" />
        <path d="M10 3v14" />
      </svg>
    ),
  },
  {
    id: 'workspace',
    label: 'Workspace',
    icon: (
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" width="20" height="20">
        <rect x="2" y="2" width="7" height="7" rx="1.5" />
        <rect x="11" y="2" width="7" height="7" rx="1.5" />
        <rect x="2" y="11" width="7" height="7" rx="1.5" />
        <rect x="11" y="11" width="7" height="7" rx="1.5" />
      </svg>
    ),
  },
  {
    id: 'tutorials',
    label: 'Tutorials',
    icon: (
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" width="20" height="20">
        <circle cx="10" cy="10" r="8" />
        <path d="M8 7l5 3-5 3V7z" fill="currentColor" stroke="none" />
      </svg>
    ),
  },
  {
    id: 'news',
    label: 'News',
    icon: (
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" width="20" height="20">
        <rect x="3" y="3" width="14" height="14" rx="2" />
        <path d="M6 7h8M6 10h5M6 13h7" />
      </svg>
    ),
  },
  {
    id: 'store',
    label: 'Store',
    icon: (
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" width="20" height="20">
        <path d="M3 7l2-4h10l2 4" />
        <rect x="3" y="7" width="14" height="10" rx="1" />
        <path d="M3 10h14" />
      </svg>
    ),
  },
];

export function HubDashboard({ version, onLaunchModule }: Props) {
  const { activeTab, setActiveTab, returnToDashboard } = useHubStore();

  return (
    <div className="ps-hub">
      {/* Left docker panel */}
      <div className="ps-hub-docker">
        <div className="ps-hub-logo">
          <div className="ps-hub-logo-mark">PS</div>
          <div className="ps-hub-logo-text">
            <span className="ps-hub-logo-title">PrintSync</span>
            <span className="ps-hub-logo-sub">RIP</span>
          </div>
        </div>

        <nav className="ps-hub-nav">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              className={`ps-hub-nav-btn ${activeTab === tab.id ? 'active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
              type="button"
              title={tab.label}
            >
              <span className="ps-hub-nav-icon">{tab.icon}</span>
              <span className="ps-hub-nav-label">{tab.label}</span>
            </button>
          ))}
        </nav>

        <div className="ps-hub-docker-footer">
          <div className="ps-hub-version">{version}</div>
        </div>
      </div>

      {/* Main viewport */}
      <div className="ps-hub-viewport">
        {activeTab === 'get-started' && <GetStartedPanel onLaunchModule={onLaunchModule} />}
        {activeTab === 'workspace' && <WorkspacePanel onLaunchModule={onLaunchModule} />}
        {activeTab === 'tutorials' && <TutorialsPanel />}
        {activeTab === 'news' && <NewsPanel />}
        {activeTab === 'store' && <StorePanel />}
      </div>
    </div>
  );
}
