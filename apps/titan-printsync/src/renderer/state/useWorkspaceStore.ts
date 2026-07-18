import { create } from 'zustand';
import type {
  WorkspacePanel,
  ProductionJobMetadata,
  DeviceState,
  SubstrateProfile,
  TelemetryEntry,
} from '@titan/ui';

interface WorkspaceState {
  panels: WorkspacePanel[];
  activeJob: ProductionJobMetadata | null;
  jobQueue: ProductionJobMetadata[];
  devices: DeviceState[];
  substrates: SubstrateProfile[];
  selectedSubstrateId: string;
  telemetryLog: TelemetryEntry[];
  engineStatus: string;
  togglePanel: (panelId: string) => void;
  setActiveJob: (job: ProductionJobMetadata | null) => void;
  addJob: (job: ProductionJobMetadata) => void;
  removeJob: (jobId: string) => void;
  setSubstrate: (id: string) => void;
  pushTelemetry: (entry: TelemetryEntry) => void;
  setEngineStatus: (status: string) => void;
}

const DEFAULT_PANELS: WorkspacePanel[] = [
  { id: 'media-pools', title: 'Media Pools & Queues', isPinned: true, isVisible: true, defaultPosition: 'LEFT', currentWidth: 256 },
  { id: 'properties-manager', title: 'Properties Manager', isPinned: true, isVisible: true, defaultPosition: 'RIGHT', currentWidth: 288 },
  { id: 'color-management', title: 'Color Telemetry', isPinned: false, isVisible: true, defaultPosition: 'BOTTOM', currentHeight: 128 },
];

const DEFAULT_DEVICES: DeviceState[] = [
  { id: 'ej640', name: 'Roland SolJet EJ-640', status: 'printing', queueDepth: 4, ip: '192.168.1.100' },
  { id: 'jv300', name: 'Mimaki JV300-160 Plus', status: 'idle', queueDepth: 0, ip: '192.168.1.101' },
  { id: 'latex700w', name: 'HP Latex 700W', status: 'idle', queueDepth: 0, ip: '192.168.1.102' },
];

const DEFAULT_SUBSTRATES: SubstrateProfile[] = [
  { id: 'premium-cast-gloss-vinyl', name: 'Premium Cast Gloss Vinyl', lutActive: true, mode: '1D LUT Profile Active' },
  { id: 'heavy-textile-canvas', name: 'Heavy Textile Canvas Matte', lutActive: true, mode: 'Multibit Mode Target' },
  { id: 'backlit-polyester', name: 'Backlit High-Density Polyester Film', lutActive: false },
];

export const useWorkspaceStore = create<WorkspaceState>((set) => ({
  panels: DEFAULT_PANELS,
  activeJob: null,
  jobQueue: [],
  devices: DEFAULT_DEVICES,
  substrates: DEFAULT_SUBSTRATES,
  selectedSubstrateId: 'premium-cast-gloss-vinyl',
  telemetryLog: [],
  engineStatus: 'VULKAN_GPU_ACTIVE',
  togglePanel: (panelId) =>
    set((state) => ({
      panels: state.panels.map((p) =>
        p.id === panelId ? { ...p, isVisible: !p.isVisible } : p,
      ),
    })),
  setActiveJob: (job) => set({ activeJob: job }),
  addJob: (job) =>
    set((state) => ({ jobQueue: [...state.jobQueue, job] })),
  removeJob: (jobId) =>
    set((state) => ({
      jobQueue: state.jobQueue.filter((j) => j.jobId !== jobId),
      activeJob: state.activeJob?.jobId === jobId ? null : state.activeJob,
    })),
  setSubstrate: (id) => set({ selectedSubstrateId: id }),
  pushTelemetry: (entry) =>
    set((state) => ({
      telemetryLog: [...state.telemetryLog.slice(-200), entry],
    })),
  setEngineStatus: (status) => set({ engineStatus: status }),
}));
