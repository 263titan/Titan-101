import { create } from 'zustand';
import type { WorkspaceId } from '../workspace-config.js';

export type MainHubTab = 'get-started' | 'workspace' | 'tutorials' | 'news' | 'store';

export type PrintModule = WorkspaceId;

interface HubState {
  activeTab: MainHubTab;
  activeModule: PrintModule | null;
  operatorName: string;

  setActiveTab: (tab: MainHubTab) => void;
  launchWorkspaceModule: (module: PrintModule) => void;
  returnToDashboard: () => void;
}

export const useHubStore = create<HubState>((set) => ({
  activeTab: 'get-started',
  activeModule: null,
  operatorName: 'Operator',

  setActiveTab: (tab) => set({ activeTab: tab }),

  launchWorkspaceModule: (module) =>
    set({
      activeTab: 'workspace',
      activeModule: module,
    }),

  returnToDashboard: () =>
    set({
      activeTab: 'get-started',
      activeModule: null,
    }),
}));
