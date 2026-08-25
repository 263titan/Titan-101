import { create } from 'zustand';
import type { Workspace } from '../App.js';

export type HubTab = 'get-started' | 'workspace';

interface HubState {
  activeTab: HubTab;
  activeWorkspace: Workspace | null;
  operatorName: string;

  setActiveTab: (tab: HubTab) => void;
  launchWorkspace: (workspace: Workspace) => void;
  returnToDashboard: () => void;
}

export const useHubStore = create<HubState>((set) => ({
  activeTab: 'get-started',
  activeWorkspace: null,
  operatorName: 'Designer',

  setActiveTab: (tab) => set({ activeTab: tab }),

  launchWorkspace: (workspace) =>
    set({
      activeTab: 'workspace',
      activeWorkspace: workspace,
    }),

  returnToDashboard: () =>
    set({
      activeTab: 'get-started',
      activeWorkspace: null,
    }),
}));
