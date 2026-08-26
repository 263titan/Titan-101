/* eslint-disable no-console */
import { useState, useEffect, useCallback } from 'react';
import { PrintSyncShell } from '@titan/ui';
import { HubDashboard } from './components/HubDashboard.js';
import { WorkspaceView } from './components/WorkspaceView.js';
import { useWorkspaceStore } from './state/useWorkspaceStore.js';
import type { WorkspaceId } from './workspace-config.js';
import { WORKSPACES } from './workspace-config.js';
import { useHubStore } from './store/useHubStore.js';

const ALL_WORKSPACE_IDS = WORKSPACES.map((w) => w.id);

export function App() {
  const [visited, setVisited] = useState<Set<WorkspaceId>>(new Set());
  const [version, setVersion] = useState('v0.1.0');
  const initialize = useWorkspaceStore((s) => s.initialize);
  const activeModule = useHubStore((s) => s.activeModule);
  const setActiveMode = useWorkspaceStore((s) => s.setActiveMode);
  const returnToDashboard = useHubStore((s) => s.returnToDashboard);
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const _activeModuleConfig = WORKSPACES.find((w) => w.id === activeModule);

  useEffect(() => {
    window.titanPrintsync?.app
      .getVersion()
      .then((v) => setVersion(`v${v.version}`))
      .catch(() => {});
    initialize();
  }, [initialize]);

  const handleLaunchModule = useCallback(
    (ws: WorkspaceId) => {
      setVisited((prev) => {
        const next = new Set(prev);
        next.add(ws);
        return next;
      });
      setActiveMode(ws);
      useHubStore.getState().launchWorkspaceModule(ws);
    },
    [setActiveMode],
  );

  const handleBack = useCallback(() => {
    returnToDashboard();
  }, [returnToDashboard]);

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const _showDashboard = activeModule === null;

  if (activeModule) {
    return (
      <PrintSyncShell
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        workspace={activeModule as any}
        onToolSelect={(toolId) => console.log('Tool selected:', toolId)}
      >
        {/* Each visited workspace stays mounted */}
        {ALL_WORKSPACE_IDS.map((ws) => {
          const isActive = activeModule === ws;
          const isVisited = visited.has(ws);
          if (!isVisited) return null;
          return (
            <div
              key={ws}
              style={{
                position: 'absolute',
                inset: 0,
                zIndex: isActive ? 5 : 0,
                visibility: isActive ? 'visible' : 'hidden',
                pointerEvents: isActive ? 'auto' : 'none',
              }}
            >
              <WorkspaceView workspace={ws} onBack={handleBack} />
            </div>
          );
        })}
      </PrintSyncShell>
    );
  }

  return <HubDashboard version={version} onLaunchModule={handleLaunchModule} />;
}
