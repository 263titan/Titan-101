// ─────────────────────────────────────────────────────────────────────────────
// Titan PrintSync — Preload (Context Bridge)
// Full bridge API for profiles, spot colors, compliance, hot folders, RIP pipeline.
// ─────────────────────────────────────────────────────────────────────────────
import { contextBridge, ipcRenderer } from 'electron';

export interface RipProgress {
  jobId: string;
  stage: 'preflight' | 'decode' | 'color' | 'screen' | 'spool' | 'complete' | 'error';
  progress: number;
  bytesProcessed: number;
  totalBytes: number;
  elapsed: number;
  message: string;
}

export interface RipResult {
  jobId: string;
  success: boolean;
  bytesOutput: number;
  duration: number;
  stages: { preflight: number; decode: number; color: number; screen: number; spool: number };
  error?: string;
}

export interface PrintSyncBridgeApi {
  app: {
    getVersion: () => Promise<{ version: string; name: string }>;
    getPlatform: () => Promise<string>;
  };
  window: {
    minimize: () => Promise<void>;
    maximize: () => Promise<void>;
    close: () => Promise<void>;
  };
  dialog: {
    open: (options: Electron.OpenDialogOptions) => Promise<Electron.OpenDialogReturnValue>;
    save: (options: Electron.SaveDialogOptions) => Promise<Electron.SaveDialogReturnValue>;
  };
  profile: {
    import: () => Promise<{ profiles: Array<Record<string, unknown>> }>;
    list: () => Promise<{ profiles: Array<Record<string, unknown>> }>;
    delete: (profileId: string) => Promise<{ success: boolean }>;
    setDefault: (opts: { profileId: string; purpose: string }) => Promise<{ success: boolean }>;
    assign: (assignment: { id: string; profileId: string; purpose: string; printerId?: string; workspace: string }) => Promise<{ success: boolean }>;
    getAssignments: () => Promise<{ assignments: Array<Record<string, unknown>> }>;
    removeAssignment: (id: string) => Promise<{ success: boolean }>;
    createDevicelink: (link: { linkId: string; name: string; sourceProfileId: string; destProfileId: string; renderingIntent: string; blackPointCompensation: boolean; createdAt: string }) => Promise<{ success: boolean; link: Record<string, unknown> }>;
    getDevicelinks: () => Promise<{ deviceLinks: Array<Record<string, unknown>> }>;
    removeDevicelink: (linkId: string) => Promise<{ success: boolean }>;
  };
  spotchannel: {
    getAll: () => Promise<{ channels: Array<Record<string, unknown>> }>;
    save: (channels: Array<Record<string, unknown>>) => Promise<{ success: boolean }>;
    update: (opts: { channelId: string; patch: Record<string, unknown> }) => Promise<{ success: boolean }>;
  };
  hotfolder: {
    add: (path: string, opts?: { substrateId?: string; autoRip?: boolean }) => Promise<{ success: boolean; message?: string }>;
    remove: (path: string) => Promise<{ success: boolean }>;
    list: () => Promise<{ folders: Array<Record<string, unknown>> }>;
    onFileAdded: (cb: (data: { folder: string; file: string; path: string }) => void) => () => void;
    onJobDetected: (cb: (data: { filePath: string; fileName: string; folderId: string; substrateId: string; fileSizeBytes: number; detectedAt: number }) => void) => () => void;
    onError: (cb: (data: { folderId: string; error: string }) => void) => () => void;
  };
  compliance: {
    export: (sessionData: unknown) => Promise<{ success: boolean; path?: string }>;
  };
  spectro: {
    detectDevices: () => Promise<{ devices: Array<Record<string, unknown>> }>;
    startSession: (config: { deviceId: string; substrate: string; inkSet: string; measurementMode: string }) => Promise<{ session: Record<string, unknown> }>;
    measurePatch: () => Promise<{ measurement: Record<string, unknown> | null; progress: number }>;
    quickCheck: (targets: Array<{ l: number; a: number; b: number }>, mode: string) => Promise<{ measurements: Array<Record<string, unknown>>; deltaE: Record<string, unknown> }>;
    getActiveSession: () => Promise<{ session: Record<string, unknown> | null }>;
    getIT8Target: () => Promise<{ patches: Array<Record<string, unknown>> }>;
    generateLut: (channel: string, measurements: number[]) => Promise<{ lut: Record<string, unknown> }>;
    onMeasurement: (cb: (data: unknown) => void) => () => void;
    onSessionComplete: (cb: (data: unknown) => void) => () => void;
  };
  color: {
    checkHardwareStatus: () => Promise<{ mode: string; source: string; confidenceScore: number; device?: Record<string, unknown>; virtualProfileId?: string; lastChecked: number }>;
    getEngineMode: () => Promise<{ mode: string }>;
    setEngineMode: (config: { mode: string }) => Promise<{ success: boolean }>;
    computeVirtual: (config: { printerModel: string; inkType: string; substrateType: string; headMileageMeters: number }) => Promise<{ result: Record<string, unknown> }>;
    applyVirtualCalibration: (config: { printerModel: string; inkType: string; substrateType: string; headMileageMeters: number }) => Promise<{ session: Record<string, unknown> }>;
    getCommunityProfiles: () => Promise<{ profiles: Array<Record<string, unknown>> }>;
    setCommunityProfiles: (config: { profiles: Array<Record<string, unknown>> }) => Promise<{ success: boolean; count: number }>;
  };
  colorvision: {
    computeDeltaE: (lab1: { l: number; a: number; b: number }, lab2: { l: number; a: number; b: number }) => Promise<{ deltaE2000: number; deltaE76: number; passesThreshold: boolean; label: string }>;
    spectralToLab: (bands: number[], illuminant?: string) => Promise<{ lab: { l: number; a: number; b: number } }>;
    estimateSpectral: (lab: { l: number; a: number; b: number } | null, cmykDensities: number[] | null, substrateId: string) => Promise<{ spectralReflectance: number[]; confidenceScore: number }>;
    checkMetamerism: (referenceSpectrum: number[], sampleSpectrum: number[], illuminants?: string[]) => Promise<{ illuminants: Array<{ illuminant: string; deltaE2000: number }>; passesThreshold: boolean }>;
    health: () => Promise<{ healthy: boolean; version: string }>;
    optimizeInkRecipe: (lab: { l: number; a: number; b: number }, substrateId: string) => Promise<{ success: boolean; recipe?: { c: number; m: number; y: number; k: number; o: number; g: number; v: number }; deltaE2000?: number; spectralRms?: number; metamericIndex?: number; iterations?: number; spectralReflectance?: number[]; confidenceScore?: number; error?: string }>;
  };
  inline: {
    getCameras: () => Promise<{ cameras: Array<Record<string, unknown>> }>;
    activateCamera: (config: { deviceId: string }) => Promise<{ success: boolean; camera: Record<string, unknown> | null }>;
    deactivateCamera: () => Promise<{ success: boolean }>;
    getActiveCamera: () => Promise<{ camera: Record<string, unknown> | null }>;
    applyCorrections: (corrections: { densityCorrections: [number, number, number, number]; dotGainCorrections: [number, number, number, number] }) => Promise<{ success: boolean; correctionId: string }>;
    getCorrections: () => Promise<{ correction: Record<string, unknown> | null }>;
    inferSpectral: (config: { rgbPixels: number[]; substrateReflectance: number; inkDensityTarget: number; illuminant: string }) => Promise<{ spectralReflectance: number[]; deltaE: number; isG7Compliant: boolean; confidence: number; lab: { l: number; a: number; b: number } }>;
  };
  nesting: {
    calculateNesting: (jobsJson: string, rollWidth: number, spacing: number) => Promise<{ placements: Array<Record<string, unknown>>; roll_width_mm: number; total_roll_length_mm: number; media_utilization_percent: number; job_count: number; optimization_time_ms: number; efficiency_score: number }>;
    calculateNestingWithRotation: (jobsJson: string, rollWidth: number, spacing: number) => Promise<{ placements: Array<Record<string, unknown>>; roll_width_mm: number; total_roll_length_mm: number; media_utilization_percent: number; job_count: number; optimization_time_ms: number; efficiency_score: number }>;
  };
  spooler: {
    listPrinters: () => Promise<Array<{ name: string; port: string; driver: string; status: number; isDefault: boolean }>>;
    spoolToPrinter: (printerName: string, data: number[], jobName: string) => Promise<{ success: boolean; bytesWritten: number }>;
    getStats: () => Promise<{ totalBytesSpooled: number; totalJobsSpooled: number; connectionErrors: number }>;
  };
  import: {
    parsePdf: (filePath: string) => Promise<{ page_count: number; total_objects: number; pages: Array<Record<string, unknown>> }>;
  };
  render: {
    startRender: (config: Record<string, unknown>) => Promise<{ jobId: string; accepted: boolean }>;
    abortRender: (jobId: string) => Promise<{ success: boolean }>;
    getRenderStatus: () => Promise<{ activeJobs: Array<{ jobId: string; status: string }>; count: number }>;
    onRenderStatus: (cb: (data: { jobId: string; status: string }) => void) => () => void;
    onRenderTileProgress: (cb: (data: { jobId: string; completed: number; total: number }) => void) => () => void;
    onRenderComplete: (cb: (data: Record<string, unknown>) => void) => () => void;
    onRenderError: (cb: (data: { jobId: string; error: string }) => void) => () => void;
  };
  pipeline: {
    start: (config: {
      filePath: string;
      width?: number;
      height?: number;
      dpi?: number;
      channels?: number;
      renderingIntent?: string;
      blackPointCompensation?: boolean;
      screeningMethod?: string;
      frequencyLpi?: number;
    }) => Promise<{ jobId: string; accepted: boolean }>;
    cancel: (jobId: string) => Promise<{ success: boolean; message?: string }>;
    status: () => Promise<{ activeJobs: string[]; count: number }>;
    onProgress: (cb: (progress: RipProgress) => void) => () => void;
    onComplete: (cb: (result: RipResult) => void) => () => void;
  };
  truepath: {
    optimize: (payload: {
      paths: Array<Array<{ x: number; y: number; command: string; angle: number }>>;
      bladeOffset: number;
      arcRadius: number;
      angleThreshold: number;
    }) => Promise<{
      success: boolean;
      summary?: {
        distanceMm: number;
        durationSec: number;
        nodesCount: number;
        pathCount: number;
        travelReductionPercent: number;
      };
      points?: Array<{ x: number; y: number; command: string; angle: number }>;
      error?: string;
    }>;
    computeDeceleration: (payload: {
      paths: Array<Array<{ x: number; y: number; command: string; angle: number }>>;
      maxFeedRate: number;
      maxLateralAccel: number;
    }) => Promise<{
      success: boolean;
      summary?: {
        distanceMm: number;
        durationSec: number;
        nodesCount: number;
        pathCount: number;
        travelReductionPercent: number;
      };
      error?: string;
    }>;
    interpolateArcs: (points: Array<{ x: number; y: number; command: string; angle: number }>, threshold: number, radius: number) => Promise<{
      success: boolean;
      summary?: { originalNodes: number; interpolatedNodes: number; deltaInjected: number };
      points?: Array<{ x: number; y: number; command: string; angle: number }>;
      error?: string;
    }>;
  };
  intel: {
    calculateInkCost: (payload: {
      jobId: string;
      matrix: Record<string, { small: number; medium: number; large: number }>;
      substrateId: string;
      costOverrides?: Record<string, number>;
    }) => Promise<{
      success: boolean;
      report?: {
        jobId: string;
        totalCalculatedCost: number;
        channels: Array<{
          channelName: string;
          totalPicoliters: number;
          totalMilliliters: number;
          totalLitres: number;
          calculatedCost: number;
          percentOfTotal: number;
          kmEfficiency: number;
          dotGainFactor: number;
        }>;
        confidenceScore: number;
        totalPicoliters: number;
        totalMilliliters: number;
        estimatedPrintTimeSeconds: number;
        dropDistribution: Record<string, { small: number; medium: number; large: number }>;
      };
      error?: string;
    }>;
    estimateChannel: (payload: {
      channelName: string;
      small: number;
      medium: number;
      large: number;
      substrateId: string;
    }) => Promise<{
      success: boolean;
      estimate?: { picoliters: number; millilitres: number; cost: number };
      error?: string;
    }>;
    getInkProfiles: () => Promise<{ profiles: Record<string, unknown> }>;
    getSubstrates: () => Promise<{ substrates: Array<Record<string, unknown>> }>;
  };
  auth: {
    google: {
      login: () => Promise<{ success: boolean; accessToken?: string; refreshToken?: string; email?: string; error?: string }>;
      logout: () => Promise<{ success: boolean }>;
      status: () => Promise<{ authenticated: boolean; email?: string; expiresAt?: number }>;
      getToken: () => Promise<{ success: boolean; accessToken: string; expiresAt: number }>;
    };
  };
  daemon: {
    submitFile: (filePath: string, metadata?: Record<string, string>) => Promise<{ success: boolean; id?: string; error?: string }>;
    cancelJob: (jobId: string) => Promise<{ success: boolean }>;
    getStats: () => Promise<{ activeJobs: number; queuedJobs: number; totalProcessed: number; totalFailed: number; allocatedMemoryBytes: number; maxMemoryBytes: number; memoryUtilizationPercent: number }>;
    getActiveJobs: () => Promise<Array<{ id: string; fileName: string; stage: string; vectorsCount: number; fileSizeBytes: number }>>;
    getHealth: () => Promise<{ uptime: number; memoryMB: number; timestamp: string }>;
    onTelemetryUpdate: (cb: (data: { status: string; payload: Record<string, unknown> }) => void) => () => void;
    onStageUpdate: (cb: (data: { jobId: string; stage: string; file: string }) => void) => () => void;
  };
}

const api: PrintSyncBridgeApi = {
  app: {
    getVersion: () => ipcRenderer.invoke('app:version'),
    getPlatform: () => ipcRenderer.invoke('app:platform'),
  },
  window: {
    minimize: () => ipcRenderer.invoke('window:minimize'),
    maximize: () => ipcRenderer.invoke('window:maximize'),
    close: () => ipcRenderer.invoke('window:close'),
  },
  dialog: {
    open: (options) => ipcRenderer.invoke('dialog:open', options),
    save: (options) => ipcRenderer.invoke('dialog:save', options),
  },
  profile: {
    import: () => ipcRenderer.invoke('profile:import'),
    list: () => ipcRenderer.invoke('profile:list'),
    delete: (profileId) => ipcRenderer.invoke('profile:delete', profileId),
    setDefault: (opts) => ipcRenderer.invoke('profile:set-default', opts),
    assign: (assignment) => ipcRenderer.invoke('profile:assign', assignment),
    getAssignments: () => ipcRenderer.invoke('profile:getAssignments'),
    removeAssignment: (id) => ipcRenderer.invoke('profile:removeAssignment', id),
    createDevicelink: (link) => ipcRenderer.invoke('profile:createDevicelink', link),
    getDevicelinks: () => ipcRenderer.invoke('profile:getDevicelinks'),
    removeDevicelink: (linkId) => ipcRenderer.invoke('profile:removeDevicelink', linkId),
  },
  spotchannel: {
    getAll: () => ipcRenderer.invoke('spotchannel:getAll'),
    save: (channels) => ipcRenderer.invoke('spotchannel:save', channels),
    update: (opts) => ipcRenderer.invoke('spotchannel:update', opts),
  },
  hotfolder: {
    add: (path: string, opts?: { substrateId?: string; autoRip?: boolean }) =>
      ipcRenderer.invoke('hotfolder:add', path, opts),
    remove: (path: string) => ipcRenderer.invoke('hotfolder:remove', path),
    list: () => ipcRenderer.invoke('hotfolder:list'),
    onFileAdded: (cb: (data: { folder: string; file: string; path: string }) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, data: { folder: string; file: string; path: string }) => cb(data);
      ipcRenderer.on('hotfolder:file-added', listener);
      return () => { ipcRenderer.removeListener('hotfolder:file-added', listener); };
    },
    onJobDetected: (cb: (data: { filePath: string; fileName: string; folderId: string; substrateId: string; fileSizeBytes: number; detectedAt: number }) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, data: { filePath: string; fileName: string; folderId: string; substrateId: string; fileSizeBytes: number; detectedAt: number }) => cb(data);
      ipcRenderer.on('hotfolder:job-detected', listener);
      return () => { ipcRenderer.removeListener('hotfolder:job-detected', listener); };
    },
    onError: (cb: (data: { folderId: string; error: string }) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, data: { folderId: string; error: string }) => cb(data);
      ipcRenderer.on('hotfolder:error', listener);
      return () => { ipcRenderer.removeListener('hotfolder:error', listener); };
    },
  },
  compliance: {
    export: (sessionData) => ipcRenderer.invoke('compliance:export', sessionData),
  },
  spectro: {
    detectDevices: () => ipcRenderer.invoke('spectro:detect'),
    startSession: (config) => ipcRenderer.invoke('spectro:startSession', config),
    measurePatch: () => ipcRenderer.invoke('spectro:measurePatch'),
    quickCheck: (targets, mode) => ipcRenderer.invoke('spectro:quickCheck', targets, mode),
    getActiveSession: () => ipcRenderer.invoke('spectro:getSession'),
    getIT8Target: () => ipcRenderer.invoke('spectro:getIT8Target'),
    generateLut: (channel, measurements) => ipcRenderer.invoke('spectro:generateLut', channel, measurements),
    onMeasurement: (cb) => {
      const listener = (_e: Electron.IpcRendererEvent, data: unknown) => cb(data);
      ipcRenderer.on('spectro:measurement', listener);
      return () => { ipcRenderer.removeListener('spectro:measurement', listener); };
    },
    onSessionComplete: (cb) => {
      const listener = (_e: Electron.IpcRendererEvent, data: unknown) => cb(data);
      ipcRenderer.on('spectro:sessionComplete', listener);
      return () => { ipcRenderer.removeListener('spectro:sessionComplete', listener); };
    },
  },
  color: {
    checkHardwareStatus: () => ipcRenderer.invoke('color:check-hardware-status'),
    getEngineMode: () => ipcRenderer.invoke('color:get-engine-mode'),
    setEngineMode: (config) => ipcRenderer.invoke('color:set-engine-mode', config),
    computeVirtual: (config) => ipcRenderer.invoke('color:compute-virtual', config),
    applyVirtualCalibration: (config) => ipcRenderer.invoke('color:apply-virtual-calibration', config),
    getCommunityProfiles: () => ipcRenderer.invoke('color:community-profiles'),
    setCommunityProfiles: (config) => ipcRenderer.invoke('color:set-community-profiles', config),
  },
  colorvision: {
    computeDeltaE: (lab1, lab2) => ipcRenderer.invoke('colorvision:delta-e', { lab1, lab2 }),
    spectralToLab: (bands, illuminant) => ipcRenderer.invoke('colorvision:spectral-to-lab', { bands, illuminant }),
    estimateSpectral: (lab, cmykDensities, substrateId) => ipcRenderer.invoke('colorvision:estimate-spectral', { lab, cmykDensities, substrateId }),
    checkMetamerism: (referenceSpectrum, sampleSpectrum, illuminants) => ipcRenderer.invoke('colorvision:metamerism', { referenceSpectrum, sampleSpectrum, illuminants }),
    health: () => ipcRenderer.invoke('colorvision:health'),
    optimizeInkRecipe: (lab: { l: number; a: number; b: number }, substrateId: string) =>
      ipcRenderer.invoke('colorvision:optimize-ink-recipe', { lab, substrateId }),
  },
  inline: {
    getCameras: () => ipcRenderer.invoke('inline:get-cameras'),
    activateCamera: (config: { deviceId: string }) => ipcRenderer.invoke('inline:activate-camera', config),
    deactivateCamera: () => ipcRenderer.invoke('inline:deactivate-camera'),
    getActiveCamera: () => ipcRenderer.invoke('inline:get-active-camera'),
    applyCorrections: (corrections: { densityCorrections: [number, number, number, number]; dotGainCorrections: [number, number, number, number] }) => ipcRenderer.invoke('inline:apply-corrections', corrections),
    getCorrections: () => ipcRenderer.invoke('inline:get-corrections'),
    inferSpectral: (config: { rgbPixels: number[]; substrateReflectance: number; inkDensityTarget: number; illuminant: string }) => ipcRenderer.invoke('inline:infer-spectral', config),
  },
  nesting: {
    calculateNesting: (jobsJson: string, rollWidth: number, spacing: number) => ipcRenderer.invoke('nesting:calculate', { jobsJson, rollWidth, spacing }),
    calculateNestingWithRotation: (jobsJson: string, rollWidth: number, spacing: number) => ipcRenderer.invoke('nesting:calculate-with-rotation', { jobsJson, rollWidth, spacing }),
  },
  spooler: {
    listPrinters: () => ipcRenderer.invoke('spooler:list-printers'),
    spoolToPrinter: (printerName: string, data: number[], jobName: string) => ipcRenderer.invoke('spooler:spool', { printerName, data, jobName }),
    getStats: () => ipcRenderer.invoke('spooler:stats'),
  },
  import: {
    parsePdf: (filePath: string) => ipcRenderer.invoke('import:parse-pdf', { filePath }),
  },
  render: {
    startRender: (config: Record<string, unknown>) => ipcRenderer.invoke('render:start', { config }),
    abortRender: (jobId: string) => ipcRenderer.invoke('render:abort', { jobId }),
    getRenderStatus: () => ipcRenderer.invoke('render:status'),
    onRenderStatus: (cb: (data: { jobId: string; status: string }) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, data: unknown) => cb(data as { jobId: string; status: string });
      ipcRenderer.on('render:status', listener);
      return () => { ipcRenderer.removeListener('render:status', listener); };
    },
    onRenderTileProgress: (cb: (data: { jobId: string; completed: number; total: number }) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, data: unknown) => cb(data as { jobId: string; completed: number; total: number });
      ipcRenderer.on('render:tile-progress', listener);
      return () => { ipcRenderer.removeListener('render:tile-progress', listener); };
    },
    onRenderComplete: (cb: (data: Record<string, unknown>) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, data: unknown) => cb(data as Record<string, unknown>);
      ipcRenderer.on('render:complete', listener);
      return () => { ipcRenderer.removeListener('render:complete', listener); };
    },
    onRenderError: (cb: (data: { jobId: string; error: string }) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, data: unknown) => cb(data as { jobId: string; error: string });
      ipcRenderer.on('render:error', listener);
      return () => { ipcRenderer.removeListener('render:error', listener); };
    },
  },
  pipeline: {
    start: (config) => ipcRenderer.invoke('rip:start', config),
    cancel: (jobId) => ipcRenderer.invoke('rip:cancel', jobId),
    status: () => ipcRenderer.invoke('rip:status'),
    onProgress: (cb) => {
      const listener = (_e: Electron.IpcRendererEvent, progress: RipProgress) => cb(progress);
      ipcRenderer.on('rip:progress', listener);
      return () => { ipcRenderer.removeListener('rip:progress', listener); };
    },
    onComplete: (cb) => {
      const listener = (_e: Electron.IpcRendererEvent, result: RipResult) => cb(result);
      ipcRenderer.on('rip:complete', listener);
      return () => { ipcRenderer.removeListener('rip:complete', listener); };
    },
  },
  truepath: {
    optimize: (payload) => ipcRenderer.invoke('truepath:optimize', payload),
    computeDeceleration: (payload) => ipcRenderer.invoke('truepath:computeDeceleration', payload),
    interpolateArcs: (points, threshold, radius) =>
      ipcRenderer.invoke('truepath:interpolate-arcs', { points, threshold, radius }),
  },
  intel: {
    calculateInkCost: (payload) => ipcRenderer.invoke('intel:calculate-ink-cost', payload),
    estimateChannel: (payload) => ipcRenderer.invoke('intel:estimate-channel', payload),
    getInkProfiles: () => ipcRenderer.invoke('intel:get-ink-profiles'),
    getSubstrates: () => ipcRenderer.invoke('intel:get-substrates'),
  },
  auth: {
    google: {
      login: () => ipcRenderer.invoke('auth:google:login'),
      logout: () => ipcRenderer.invoke('auth:google:logout'),
      status: () => ipcRenderer.invoke('auth:google:status'),
      getToken: () => ipcRenderer.invoke('auth:google:get-token'),
    },
  },
  daemon: {
    submitFile: (filePath: string, metadata?: Record<string, string>) =>
      ipcRenderer.invoke('daemon:submit-file', filePath, metadata),
    cancelJob: (jobId: string) => ipcRenderer.invoke('daemon:cancel-job', jobId),
    getStats: () => ipcRenderer.invoke('daemon:get-stats'),
    getActiveJobs: () => ipcRenderer.invoke('daemon:get-active-jobs'),
    getHealth: () => ipcRenderer.invoke('daemon:get-health'),
    onTelemetryUpdate: (cb: (data: { status: string; payload: Record<string, unknown> }) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, data: unknown) => cb(data as { status: string; payload: Record<string, unknown> });
      ipcRenderer.on('daemon:telemetry-update', listener);
      return () => { ipcRenderer.removeListener('daemon:telemetry-update', listener); };
    },
    onStageUpdate: (cb: (data: { jobId: string; stage: string; file: string }) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, data: unknown) => cb(data as { jobId: string; stage: string; file: string });
      ipcRenderer.on('daemon:stage-update', listener);
      return () => { ipcRenderer.removeListener('daemon:stage-update', listener); };
    },
  },
};

contextBridge.exposeInMainWorld('titanPrintsync', api);
