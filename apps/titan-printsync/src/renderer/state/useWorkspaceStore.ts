import { create } from 'zustand';
import type { WorkspaceId } from '../workspace-config.js';
import type {
  WorkspacePanel,
  ProductionJobMetadata,
  DeviceState,
  SubstrateProfile,
  TelemetryEntry,
} from '@titan/ui';

// ── Per-workspace session (isolated per mode) ──────────────────────────

export interface WorkspaceSession {
  artwork: unknown | null;
  jobQueue: ProductionJobMetadata[];
  activeJob: ProductionJobMetadata | null;
  rightDockerCollapsed: boolean;
}

function createDefaultSession(): WorkspaceSession {
  return {
    artwork: null,
    jobQueue: [],
    activeJob: null,
    rightDockerCollapsed: false,
  };
}

// ── Global state (shared across all modes) ─────────────────────────────

interface WorkspaceState {
  initialized: boolean;
  activeMode: WorkspaceId;

  // Per-mode sessions
  sessions: Record<WorkspaceId, WorkspaceSession>;

  // Convenience: active session shortcuts
  activeJob: ProductionJobMetadata | null;
  jobQueue: ProductionJobMetadata[];

  // Shared across modes
  panels: WorkspacePanel[];
  devices: DeviceState[];
  substrates: SubstrateProfile[];
  selectedSubstrateId: string;
  telemetryLog: TelemetryEntry[];
  engineStatus: string;

  // Mode switching
  setActiveMode: (mode: WorkspaceId) => void;

  // Per-mode session mutators (write to activeMode's session)
  setArtwork: (artwork: unknown | null) => void;
  addJob: (job: ProductionJobMetadata) => void;
  removeJob: (jobId: string) => void;
  setActiveJob: (job: ProductionJobMetadata | null) => void;
  setRightDockerCollapsed: (collapsed: boolean) => void;

  // Global mutators
  togglePanel: (panelId: string) => void;
  setSubstrate: (id: string) => void;
  pushTelemetry: (entry: TelemetryEntry) => void;
  setEngineStatus: (status: string) => void;
  initialize: () => Promise<void>;
}

const DEFAULT_PANELS: WorkspacePanel[] = [
  { id: 'media-pools', title: 'Media Pools & Queues', isPinned: true, isVisible: true, defaultPosition: 'LEFT', currentWidth: 256 },
  { id: 'properties-manager', title: 'Properties Manager', isPinned: true, isVisible: true, defaultPosition: 'RIGHT', currentWidth: 288 },
  { id: 'color-management', title: 'Color Telemetry', isPinned: false, isVisible: true, defaultPosition: 'BOTTOM', currentHeight: 128 },
  { id: 'spooler-queue', title: 'Job Spooler Queue', isPinned: true, isVisible: true, defaultPosition: 'BOTTOM', currentHeight: 220 },
];

const FALLBACK_DEVICES: DeviceState[] = [
  { id: 'ej640', name: 'Roland SolJet EJ-640', status: 'printing', queueDepth: 4, ip: '192.168.1.100' },
  { id: 'jv300', name: 'Mimaki JV300-160 Plus', status: 'idle', queueDepth: 0, ip: '192.168.1.101' },
  { id: 'latex700w', name: 'HP Latex 700W', status: 'idle', queueDepth: 0, ip: '192.168.1.102' },
];

const FALLBACK_SUBSTRATES: SubstrateProfile[] = [
  { id: 'premium-cast-gloss-vinyl', name: 'Premium Cast Gloss Vinyl', lutActive: true, mode: '1D LUT Profile Active' },
  { id: 'heavy-textile-canvas', name: 'Heavy Textile Canvas Matte', lutActive: true, mode: 'Multibit Mode Target' },
  { id: 'backlit-polyester', name: 'Backlit High-Density Polyester Film', lutActive: false },
];

function emptySessions(): Record<WorkspaceId, WorkspaceSession> {
  return {
    rip: createDefaultSession(),
    'uv-flatbed': createDefaultSession(),
    dtf: createDefaultSession(),
    'eco-solvent': createDefaultSession(),
    sublimation: createDefaultSession(),
    latex: createDefaultSession(),
    aqueous: createDefaultSession(),
    'hard-solvent': createDefaultSession(),
    dtg: createDefaultSession(),
  };
}

export const useWorkspaceStore = create<WorkspaceState>((set, _get) => ({
  initialized: false,
  activeMode: 'uv-flatbed',
  sessions: emptySessions(),

  activeJob: null,
  jobQueue: [],

  panels: DEFAULT_PANELS,
  devices: [],
  substrates: [],
  selectedSubstrateId: '',
  telemetryLog: [],
  engineStatus: 'INITIALIZING',

  // ── Mode switching ─────────────────────────────────────────────────
  setActiveMode: (mode) => set((state) => {
    const session = state.sessions[mode];
    return {
      activeMode: mode,
      activeJob: session?.activeJob ?? null,
      jobQueue: session?.jobQueue ?? [],
    };
  }),

  // ── Per-mode session mutators (auto-route to activeMode) ──────────
  setArtwork: (artwork) =>
    set((state) => ({
      sessions: {
        ...state.sessions,
        [state.activeMode]: { ...state.sessions[state.activeMode], artwork },
      },
    })),

  addJob: (job) =>
    set((state) => {
      const updated = [...state.sessions[state.activeMode].jobQueue, job];
      return {
        sessions: {
          ...state.sessions,
          [state.activeMode]: {
            ...state.sessions[state.activeMode],
            jobQueue: updated,
          },
        },
        jobQueue: updated,
      };
    }),

  removeJob: (jobId) =>
    set((state) => {
      const session = state.sessions[state.activeMode];
      const newQueue = session.jobQueue.filter((j) => j.jobId !== jobId);
      const newActive = session.activeJob?.jobId === jobId ? null : session.activeJob;
      return {
        sessions: {
          ...state.sessions,
          [state.activeMode]: {
            ...session,
            jobQueue: newQueue,
            activeJob: newActive,
          },
        },
        jobQueue: newQueue,
        activeJob: newActive,
      };
    }),

  setActiveJob: (job) =>
    set((state) => ({
      sessions: {
        ...state.sessions,
        [state.activeMode]: { ...state.sessions[state.activeMode], activeJob: job },
      },
      activeJob: job,
    })),

  setRightDockerCollapsed: (collapsed) =>
    set((state) => ({
      sessions: {
        ...state.sessions,
        [state.activeMode]: { ...state.sessions[state.activeMode], rightDockerCollapsed: collapsed },
      },
    })),

  // ── Global mutators ───────────────────────────────────────────────
  togglePanel: (panelId) =>
    set((state) => ({
      panels: state.panels.map((p) =>
        p.id === panelId ? { ...p, isVisible: !p.isVisible } : p,
      ),
    })),

  setSubstrate: (id) => set({ selectedSubstrateId: id }),

  pushTelemetry: (entry) =>
    set((state) => ({
      telemetryLog: [...state.telemetryLog.slice(-200), entry],
    })),

  setEngineStatus: (status) => set({ engineStatus: status }),

  initialize: async () => {
    let devices: DeviceState[] = FALLBACK_DEVICES;
    let substrates: SubstrateProfile[] = FALLBACK_SUBSTRATES;

    try {
      const printerList = await window.titanPrintsync.spooler.listPrinters();
      if (Array.isArray(printerList) && printerList.length > 0) {
        devices = printerList.map((p: { name: string; port: string; status: number }) => ({
          id: p.port,
          name: p.name,
          status: p.status === 0 ? 'idle' : 'printing',
          queueDepth: 0,
          ip: p.port,
        }));
      }
    } catch {
      /* use fallback */
    }

    try {
      const subResult = await window.titanPrintsync.intel.getSubstrates();
      if (subResult?.substrates && subResult.substrates.length > 0) {
        substrates = (subResult.substrates as Array<{ id: string; name?: string }>).map((s) => ({
          id: s.id,
          name: s.name ?? s.id,
          lutActive: false,
        }));
      }
    } catch {
      /* use fallback */
    }

    set({
      initialized: true,
      devices,
      substrates,
      selectedSubstrateId: substrates.length > 0 ? substrates[0]!.id : '',
      engineStatus: 'VULKAN_GPU_ACTIVE',
      activeJob: null,
      jobQueue: [],
    });
  },
}));

// ── Convenience selector: get current session's data ───────────────────

export function useCurrentSession(): WorkspaceSession & { activeMode: WorkspaceId } {
  const activeMode = useWorkspaceStore((s) => s.activeMode);
  const session = useWorkspaceStore((s) => s.sessions[s.activeMode]);
  return { ...session, activeMode };
}
