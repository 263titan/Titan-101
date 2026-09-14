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

export type VsdtLadderMode = 'fine' | 'balanced' | 'high_speed';
export type ScreeningMode = 'poisson_disk' | 'stochastic_v4' | 'error_diffusion';

export interface PrepressState {
  underwhiteChokeMicrons: number;
  totalInkLimitPercent: number;
  vsdtLadderMode: VsdtLadderMode;
  screeningMode: ScreeningMode;
  gpuAcceleration: boolean;
  outOfGamutWarning: boolean;
}

export interface EngineUpdateResult {
  applied: boolean;
  tier: 'native' | 'fallback' | 'queued';
  screeningKind?: string;
  chokeMicrons?: number;
  vsdtLadderPL?: number[];
  message?: string;
}

export interface PrintSyncBridgeApi {
  app: {
    getVersion: () => Promise<{ version: string; name: string }>;
  };
  engine: {
    updateEngineParams: (params: PrepressState) => Promise<EngineUpdateResult>;
    getEngineParams: () => Promise<PrepressState>;
  };
  window: {
    minimize: () => Promise<void>;
    maximize: () => Promise<void>;
    close: () => Promise<void>;
  };
  print: {
    startRip: (config: {
      width: number;
      height: number;
      dpi: number;
      channels: number;
      renderingIntent: string;
      screeningMethod: string;
      frequencyLpi: number;
      deviceModel?: string;
    }) => Promise<{ jobId: string; accepted: boolean }>;
    cancelRip: (jobId: string) => Promise<{ success: boolean; message?: string }>;
  };
  ingest: {
    selectFile: () => Promise<string | null>;
    probe: (filePath: string) => Promise<{ success: boolean; header?: { widthPx: number; heightPx: number; physicalWidthMm: number; physicalHeightMm: number; dpi: number; channels: number }; error?: string }>;
    thumbnail: (opts: { filePath: string; maxDim: number }) => Promise<{ success: boolean; width?: number; height?: number; rgba?: Uint8Array; error?: string }>;
    tile: (opts: { filePath: string; tileX: number; tileY: number; tileSize: number; scale: number }) => Promise<{ success: boolean; tileX?: number; tileY?: number; width?: number; height?: number; rgba?: Uint8Array; error?: string }>;
  };
  profile: {
    assign: (assignment: { id: string; profileId: string; purpose: string; printerId?: string; workspace: string }) => Promise<{ success: boolean }>;
    removeAssignment: (id: string) => Promise<{ success: boolean }>;
    createDevicelink: (link: { linkId: string; name: string; sourceProfileId: string; destProfileId: string; renderingIntent: string; blackPointCompensation: boolean; createdAt: string }) => Promise<{ success: boolean; link: Record<string, unknown> }>;
    removeDevicelink: (linkId: string) => Promise<{ success: boolean }>;
  };
  hotfolder: {
    add: (path: string, opts?: { substrateId?: string; autoRip?: boolean }) => Promise<{ success: boolean; message?: string }>;
    remove: (path: string) => Promise<{ success: boolean }>;
    list: () => Promise<{ folders: Array<Record<string, unknown>> }>;
    onJobDetected: (cb: (data: { filePath: string; fileName: string; folderId: string; substrateId: string; fileSizeBytes: number; detectedAt: number }) => void) => () => void;
    onError: (cb: (data: { folderId: string; error: string }) => void) => () => void;
  };
  spectro: {
    detectDevices: () => Promise<{ devices: Array<Record<string, unknown>> }>;
    startSession: (config: { deviceId: string; substrate: string; inkSet: string; measurementMode: string }) => Promise<{ session: Record<string, unknown> }>;
    measurePatch: () => Promise<{ measurement: Record<string, unknown> | null; progress: number }>;
    quickCheck: (targets: Array<{ l: number; a: number; b: number }>, mode: string) => Promise<{ measurements: Array<Record<string, unknown>>; deltaE: Record<string, unknown> }>;
    getIT8Target: () => Promise<{ patches: Array<Record<string, unknown>> }>;
    generateLut: (channel: string, measurements: number[]) => Promise<{ lut: Record<string, unknown> }>;
    onMeasurement: (cb: (data: { measurement: unknown; current: number; total: number }) => void) => () => void;
    onSessionComplete: (cb: (data: { linearizationLuts?: Record<string, number[]>; deltaEResult?: unknown; status: string }) => void) => () => void;
  };
  colorvision: {
    computeDeltaE: (lab1: { l: number; a: number; b: number }, lab2: { l: number; a: number; b: number }, formula?: number) => Promise<{ deltaE: number; formula: number; perceptualDifference: string }>;
    validateICC: (profileData: string) => Promise<{ valid: boolean; colorSpace: string; renderingIntent: string; profileType: string; warnings: string[] }>;
    mapToGamut: (lab: { l: number; a: number; b: number }, intent?: number) => Promise<{ mapped: { l: number; a: number; b: number }; inGamut: boolean; distance: number }>;
    findNearestSpotColor: (lab: { l: number; a: number; b: number }, library?: number) => Promise<{ name: string; lab: { l: number; a: number; b: number }; deltaE: number }>;
    verifyG7: (measurements: Array<{ density: number; lab: { l: number; a: number; b: number } }>) => Promise<{ pass: boolean; npdc: Array<{ input: number; output: number }>; maxDeltaE: number }>;
    convertColor: (from: { type: string; values: number[] }, toType: string, intent?: string) => Promise<{ values: number[]; colorSpace: string }>;
    inferSpectralFromRgb: (rgbPixels: number[], substrateReflectance?: number, inkDensityTarget?: number, illuminant?: string) => Promise<{ spectralReflectance: number[]; deltaE: number; isG7Compliant: boolean; metamerismIndex: number; confidence: number; lab: { l: number; a: number; b: number } | null }>;
    computeInlineCorrections: (frameAnalyses: Array<{ targetAnalyses: Array<{ channel: string; deltaE: number; density: number }> }>) => Promise<{ densityCorrections: number[]; dotGainCorrections: number[]; deltaEShift: number; needsCorrection: boolean; confidence: number }>;
  };
  spooler: {
    listPrinters: () => Promise<Array<{ name: string; port: string; driver: string; status: number; isDefault: boolean }>>;
    spoolToPrinter: (printerName: string, data: number[], jobName: string) => Promise<{ success: boolean; bytesWritten: number }>;
    getStats: () => Promise<{ totalBytesSpooled: number; totalJobsSpooled: number; connectionErrors: number }>;
    connect: (connection: { host: string; port: number; protocol: string }) => Promise<{ success: boolean; error?: string }>;
    disconnect: () => Promise<{ success: boolean }>;
    sendFrame: (data: number[]) => Promise<{ success: boolean; bytesSent: number; error?: string }>;
    sendDataFrame: (opts: { channelId: number; resolutionDpi: number; passNumber: number; rasterBits: number[] }) => Promise<{ success: boolean; frameBytes: number; error?: string }>;
    sendJobStart: (opts: { resolutionDpi: number; totalPasses: number; widthNozzles: number }) => Promise<{ success: boolean; frameBytes: number; error?: string }>;
    sendJobEnd: () => Promise<{ success: boolean; frameBytes: number; error?: string }>;
    queryStatus: () => Promise<{ status: { inkLevels: number[]; headTempC: number; mediaPositionMm: number; flags: { ready: boolean; printing: boolean; error: boolean } } | null }>;
  };
  interlace: {
    splitChannel: (opts: {
      packedDots: number[];
      width: number;
      height: number;
      passCount: number;
      nozzleCount: number;
      featherMode: string;
      featherPercentage: number;
    }) => Promise<{ success: boolean; passBuffers: number[][]; passCount: number; error?: string }>;
    splitCmyk: (opts: {
      cBuffer: number[];
      mBuffer: number[];
      yBuffer: number[];
      kBuffer: number[];
      width: number;
      height: number;
      passCount: number;
      nozzleCount: number;
      featherMode: string;
      featherPercentage: number;
    }) => Promise<{
      success: boolean;
      passBuffers?: number[][][];
      stats?: { totalDots: number; dotsPerPass: number[]; conservationOk: boolean };
      error?: string;
    }>;
    nozzleWeights: (opts: {
      passCount: number;
      nozzleCount: number;
      featherMode: string;
      featherPercentage: number;
    }) => Promise<{ success: boolean; weights: number[]; error?: string }>;
  };
  lut: {
    get: () => Promise<{ luts: Record<string, number[]> }>;
    set: (opts: { channel: string; lut: number[] }) => Promise<{ success: boolean }>;
  };
  memory: {
    getBufferStats: () => Promise<{ success: boolean; stats?: Record<string, unknown>; error?: string }>;
    detectLeaks: () => Promise<{ success: boolean; leakInfo?: Record<string, unknown>; error?: string }>;
    resetStats: () => Promise<{ success: boolean; error?: string }>;
  };
  tpp: {
    load: (filePath: string) => Promise<{ success: boolean; profile?: Record<string, unknown>; error?: string }>;
    save: (opts: {
      filePath: string;
      manifestJson: string;
      inkLimitsJson: string;
      dropWeightsJson: string;
      linearizationLutBuffer: number[];
      iccProfileBuffer: number[];
    }) => Promise<{ success: boolean; error?: string }>;
    probe: (filePath: string) => Promise<{ success: boolean; manifest?: Record<string, unknown>; error?: string }>;
    createIdentity: (opts: {
      filePath: string;
      mediaName: string;
      inkType: string;
      resolutionX: number;
      resolutionY: number;
      passMode: number;
      channelNames: string[];
    }) => Promise<{ success: boolean; error?: string }>;
  };
  route: {
    routeChannels: (opts: {
      logicalBuffers: Record<string, number[]>;
      heads: Array<{ head_index: number; model_name: string; total_rows: number; nozzles_per_row: number }>;
      rules: Array<{ source: Record<string, unknown>; target: { head_index: number; row_index: number }; enabled: boolean; invert_bits: boolean }>;
      widthPixels: number;
      heightScanlines: number;
    }) => Promise<{ success: boolean; rowBuffers?: number[][]; rowCount?: number; error?: string }>;
    getProfile: (profileName: string) => Promise<{ heads: Array<Record<string, unknown>>; rules: Array<Record<string, unknown>> }>;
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
    getSubstrates: () => Promise<{ substrates: Array<Record<string, unknown>> }>;
  };
  auth: {
    google: {
      getToken: () => Promise<{ success: boolean; accessToken: string }>;
    };
  };
  daemon: {
    submitFile: (filePath: string, metadata?: Record<string, string>) => Promise<{ success: boolean; id?: string; error?: string }>;
    getStats: () => Promise<{ activeJobs: number; queuedJobs: number; totalProcessed: number; totalFailed: number; allocatedMemoryBytes: number; maxMemoryBytes: number; memoryUtilizationPercent: number }>;
    onTelemetryUpdate: (cb: (data: { status: string; payload: Record<string, unknown> }) => void) => () => void;
    onStageUpdate: (cb: (data: { jobId: string; stage: string; file: string }) => void) => () => void;
    listDevices: () => Promise<{ devices: Array<Record<string, unknown>>; error?: string }>;
    getDeviceStatus: (deviceId: string) => Promise<{ status: Record<string, unknown>; error?: string }>;
    sendJobToDevice: (deviceId: string, jobId: string, data: Uint8Array) => Promise<{ success: boolean; jobId?: string; error?: string }>;
    cancelDeviceJob: (deviceId: string, jobId: string) => Promise<{ success: boolean }>;
    discoverDevices: () => Promise<{ devices: Array<Record<string, unknown>>; error?: string }>;
    onDeviceList: (cb: (data: { devices: Array<Record<string, unknown>> }) => void) => () => void;
    onDeviceStatus: (cb: (data: { deviceId: string; status: Record<string, unknown> }) => void) => () => void;
    onDeviceJob: (cb: (data: { deviceId: string; jobId: string; status: string }) => void) => () => void;
    onDeviceCancel: (cb: (data: { deviceId: string; jobId: string }) => void) => () => void;
    daemonPing: () => Promise<{ pong: boolean; timestamp?: string; error?: string }>;
    getDaemonStatus: () => Promise<{ status: Record<string, unknown> | null; error?: string }>;
    subscribeDaemonTelemetry: () => Promise<{ subscribed: boolean; error?: string }>;
    unsubscribeDaemonTelemetry: () => Promise<{ subscribed: boolean }>;
    onDaemonTelemetryEvent: (cb: (data: { event?: Record<string, unknown>; error?: string }) => void) => () => void;
    subscribeDeviceHealth: () => Promise<{ subscribed: boolean; error?: string }>;
    unsubscribeDeviceHealth: () => Promise<{ subscribed: boolean }>;
    onDeviceHealthEvent: (cb: (data: { event?: Record<string, unknown>; error?: string }) => void) => () => void;
    onDeviceRulForecast: (cb: (data: { event?: Record<string, unknown>; error?: string }) => void) => () => void;
    getDeviceHealthHistory: (opts: { deviceId?: string; sinceMs?: number; limit?: number }) => Promise<{
      deviceId: string;
      sinceMs: number;
      observations: Array<Record<string, unknown>>;
      rulForecasts: Array<Record<string, unknown>>;
      nozzleHistory: Array<Record<string, unknown>>;
      error?: string;
    }>;
    getDeviceAlerts: (opts: { deviceId?: string; sinceMs?: number; limit?: number }) => Promise<{
      alerts: Array<{ deviceId: string; severity: string; category: string; code: string; message: string; payload: unknown; occurredAt: number; acknowledgedAt?: number | null }>;
      error?: string;
    }>;
    onDeviceAlert: (cb: (data: { event?: Record<string, unknown>; error?: string }) => void) => () => void;
    onDeviceNozzleHealth: (cb: (data: { event?: Record<string, unknown>; error?: string }) => void) => () => void;
    getConsumables: (deviceId?: string) => Promise<{
      deviceId: string;
      consumables: Array<Record<string, unknown>>;
      forecasts: Array<Record<string, unknown>>;
      error?: string;
    }>;
    onConsumableState: (cb: (data: { event?: Record<string, unknown>; error?: string }) => void) => () => void;
    getMaintenance: (deviceId?: string) => Promise<{
      deviceId: string;
      tasks: Array<Record<string, unknown>>;
      history: Array<Record<string, unknown>>;
      error?: string;
    }>;
    onMaintenanceRecommendation: (cb: (data: { event?: Record<string, unknown>; error?: string }) => void) => () => void;
    recordMaintenanceComplete: (opts: { deviceId: string; component?: string; taskType: string; title: string; intervalHours?: number; note?: string }) => Promise<{ success: boolean; taskId?: number; nextDueAt?: number; error?: string }>;
  };
}

const api: PrintSyncBridgeApi = {
  app: {
    getVersion: () => ipcRenderer.invoke('app:version'),
  },
  engine: {
    updateEngineParams: (params) => ipcRenderer.invoke('engine:update-params', params),
    getEngineParams: () => ipcRenderer.invoke('engine:get-params'),
  },
  window: {
    minimize: () => ipcRenderer.invoke('window:minimize'),
    maximize: () => ipcRenderer.invoke('window:maximize'),
    close: () => ipcRenderer.invoke('window:close'),
  },
  print: {
    startRip: (config) => ipcRenderer.invoke('rip:start', config),
    cancelRip: (jobId) => ipcRenderer.invoke('rip:cancel', jobId),
  },
  ingest: {
    selectFile: () => ipcRenderer.invoke('ingest:select-file'),
    probe: (filePath) => ipcRenderer.invoke('ingest:probe', filePath),
    thumbnail: (opts) => ipcRenderer.invoke('ingest:thumbnail', opts),
    tile: (opts) => ipcRenderer.invoke('ingest:tile', opts),
  },
  profile: {
    assign: (assignment) => ipcRenderer.invoke('profile:assign', assignment),
    removeAssignment: (id) => ipcRenderer.invoke('profile:removeAssignment', id),
    createDevicelink: (link) => ipcRenderer.invoke('profile:createDevicelink', link),
    removeDevicelink: (linkId) => ipcRenderer.invoke('profile:removeDevicelink', linkId),
  },
  hotfolder: {
    add: (path: string, opts?: { substrateId?: string; autoRip?: boolean }) =>
      ipcRenderer.invoke('hotfolder:add', path, opts),
    remove: (path: string) => ipcRenderer.invoke('hotfolder:remove', path),
    list: () => ipcRenderer.invoke('hotfolder:list'),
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
  spectro: {
    detectDevices: () => ipcRenderer.invoke('spectro:detect'),
    startSession: (config) => ipcRenderer.invoke('spectro:startSession', config),
    measurePatch: () => ipcRenderer.invoke('spectro:measurePatch'),
    quickCheck: (targets, mode) => ipcRenderer.invoke('spectro:quickCheck', targets, mode),
    getIT8Target: () => ipcRenderer.invoke('spectro:getIT8Target'),
    generateLut: (channel, measurements) => ipcRenderer.invoke('spectro:generateLut', channel, measurements),
    onMeasurement: (cb) => {
      const listener = (_e: Electron.IpcRendererEvent, data: { measurement: unknown; current: number; total: number }) => cb(data);
      ipcRenderer.on('spectro:measurement', listener);
      return () => { ipcRenderer.removeListener('spectro:measurement', listener); };
    },
    onSessionComplete: (cb) => {
      const listener = (_e: Electron.IpcRendererEvent, data: { linearizationLuts?: Record<string, number[]>; deltaEResult?: unknown; status: string }) => cb(data);
      ipcRenderer.on('spectro:sessionComplete', listener);
      return () => { ipcRenderer.removeListener('spectro:sessionComplete', listener); };
    },
  },
  colorvision: {
    computeDeltaE: (lab1, lab2, formula) => ipcRenderer.invoke('colorvision:compute-delta-e', { lab1, lab2, formula }),
    validateICC: (profileData) => ipcRenderer.invoke('colorvision:validate-icc', { profileData }),
    mapToGamut: (lab, intent) => ipcRenderer.invoke('colorvision:map-to-gamut', { lab, intent }),
    findNearestSpotColor: (lab, library) => ipcRenderer.invoke('colorvision:find-nearest-spot-color', { lab, library }),
    verifyG7: (measurements) => ipcRenderer.invoke('colorvision:verify-g7', { measurements }),
    convertColor: (from, toType, intent) => ipcRenderer.invoke('colorvision:convert-color', { from, toType, intent }),
    inferSpectralFromRgb: (rgbPixels, substrateReflectance, inkDensityTarget, illuminant) => ipcRenderer.invoke('colorvision:infer-spectral-from-rgb', { rgbPixels, substrateReflectance, inkDensityTarget, illuminant }),
    computeInlineCorrections: (frameAnalyses) => ipcRenderer.invoke('colorvision:compute-inline-corrections', { frameAnalyses }),
  },
  spooler: {
    listPrinters: () => ipcRenderer.invoke('spooler:list-printers'),
    spoolToPrinter: (printerName: string, data: number[], jobName: string) => ipcRenderer.invoke('spooler:spool', { printerName, data, jobName }),
    getStats: () => ipcRenderer.invoke('spooler:stats'),
    connect: (connection: { host: string; port: number; protocol: string }) => ipcRenderer.invoke('spooler:connect', connection),
    disconnect: () => ipcRenderer.invoke('spooler:disconnect'),
    sendFrame: (data: number[]) => ipcRenderer.invoke('spooler:send-frame', data),
    sendDataFrame: (opts: { channelId: number; resolutionDpi: number; passNumber: number; rasterBits: number[] }) => ipcRenderer.invoke('spooler:send-data-frame', opts),
    sendJobStart: (opts: { resolutionDpi: number; totalPasses: number; widthNozzles: number }) => ipcRenderer.invoke('spooler:send-job-start', opts),
    sendJobEnd: () => ipcRenderer.invoke('spooler:send-job-end'),
    queryStatus: () => ipcRenderer.invoke('spooler:query-status'),
  },
  interlace: {
    splitChannel: (opts) => ipcRenderer.invoke('interlace:split-channel', opts),
    splitCmyk: (opts) => ipcRenderer.invoke('interlace:split-cmyk', opts),
    nozzleWeights: (opts) => ipcRenderer.invoke('interlace:nozzle-weights', opts),
  },
  tpp: {
    load: (filePath: string) => ipcRenderer.invoke('tpp:load', filePath),
    save: (opts) => ipcRenderer.invoke('tpp:save', opts),
    probe: (filePath: string) => ipcRenderer.invoke('tpp:probe', filePath),
    createIdentity: (opts) => ipcRenderer.invoke('tpp:create-identity', opts),
  },
  route: {
    routeChannels: (opts) => ipcRenderer.invoke('route:channels', opts),
    getProfile: (profileName: string) => ipcRenderer.invoke('route:get-profile', profileName),
  },
  lut: {
    get: () => ipcRenderer.invoke('lut:get'),
    set: (opts: { channel: string; lut: number[] }) => ipcRenderer.invoke('lut:set', opts),
  },
  memory: {
    getBufferStats: () => ipcRenderer.invoke('memory:getBufferStats'),
    detectLeaks: () => ipcRenderer.invoke('memory:detectLeaks'),
    resetStats: () => ipcRenderer.invoke('memory:resetStats'),
  },
  pipeline: {
    start: (config) => ipcRenderer.invoke('rip:start', config),
    cancel: (jobId) => ipcRenderer.invoke('rip:cancel', jobId),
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
    interpolateArcs: (points, threshold, radius) =>
      ipcRenderer.invoke('truepath:interpolate-arcs', { points, threshold, radius }),
  },
  intel: {
    calculateInkCost: (payload) => ipcRenderer.invoke('intel:calculate-ink-cost', payload),
    getSubstrates: () => ipcRenderer.invoke('intel:get-substrates'),
  },
  auth: {
    google: {
      getToken: () => ipcRenderer.invoke('auth:google:get-token'),
    },
  },
  daemon: {
    submitFile: (filePath: string, metadata?: Record<string, string>) =>
      ipcRenderer.invoke('daemon:submit-file', filePath, metadata),
    getStats: () => ipcRenderer.invoke('daemon:get-stats'),
    onTelemetryUpdate: (cb: (data: { status: string; payload: Record<string, unknown> }) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, data: { status: string; payload: Record<string, unknown> }) => cb(data);
      ipcRenderer.on('daemon:telemetry-update', listener);
      return () => { ipcRenderer.removeListener('daemon:telemetry-update', listener); };
    },
    onStageUpdate: (cb: (data: { jobId: string; stage: string; file: string }) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, data: { jobId: string; stage: string; file: string }) => cb(data);
      ipcRenderer.on('daemon:stage-update', listener);
      return () => { ipcRenderer.removeListener('daemon:stage-update', listener); };
    },
    listDevices: () => ipcRenderer.invoke('daemon:list-devices'),
    getDeviceStatus: (deviceId: string) => ipcRenderer.invoke('daemon:get-device-status', deviceId),
    sendJobToDevice: (deviceId: string, jobId: string, data: Uint8Array) =>
      ipcRenderer.invoke('daemon:send-job-to-device', deviceId, jobId, data),
    cancelDeviceJob: (deviceId: string, jobId: string) =>
      ipcRenderer.invoke('daemon:cancel-device-job', deviceId, jobId),
    discoverDevices: () => ipcRenderer.invoke('daemon:discover-devices'),
    onDeviceList: (cb: (data: { devices: Array<Record<string, unknown>> }) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, data: { devices: Array<Record<string, unknown>> }) => cb(data);
      ipcRenderer.on('daemon:device-list', listener);
      return () => { ipcRenderer.removeListener('daemon:device-list', listener); };
    },
    onDeviceStatus: (cb: (data: { deviceId: string; status: Record<string, unknown> }) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, data: { deviceId: string; status: Record<string, unknown> }) => cb(data);
      ipcRenderer.on('daemon:device-status', listener);
      return () => { ipcRenderer.removeListener('daemon:device-status', listener); };
    },
    onDeviceJob: (cb: (data: { deviceId: string; jobId: string; status: string }) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, data: { deviceId: string; jobId: string; status: string }) => cb(data);
      ipcRenderer.on('daemon:device-job', listener);
      return () => { ipcRenderer.removeListener('daemon:device-job', listener); };
    },
    onDeviceCancel: (cb: (data: { deviceId: string; jobId: string }) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, data: { deviceId: string; jobId: string }) => cb(data);
      ipcRenderer.on('daemon:device-cancel', listener);
      return () => { ipcRenderer.removeListener('daemon:device-cancel', listener); };
    },
    daemonPing: () => ipcRenderer.invoke('daemon:daemon-ping'),
    getDaemonStatus: () => ipcRenderer.invoke('daemon:daemon-status'),
    subscribeDaemonTelemetry: () => ipcRenderer.invoke('daemon:daemon-subscribe'),
    unsubscribeDaemonTelemetry: () => ipcRenderer.invoke('daemon:daemon-unsubscribe'),
    onDaemonTelemetryEvent: (cb: (data: { event?: Record<string, unknown>; error?: string }) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, data: { event?: Record<string, unknown>; error?: string }) => cb(data);
      ipcRenderer.on('daemon:telemetry-event', listener);
      return () => { ipcRenderer.removeListener('daemon:telemetry-event', listener); };
    },
    subscribeDeviceHealth: () => ipcRenderer.invoke('daemon:device-health-subscribe'),
    unsubscribeDeviceHealth: () => ipcRenderer.invoke('daemon:device-health-unsubscribe'),
    onDeviceHealthEvent: (cb: (data: { event?: Record<string, unknown>; error?: string }) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, data: { event?: Record<string, unknown>; error?: string }) => cb(data);
      ipcRenderer.on('daemon:device-health-event', listener);
      return () => { ipcRenderer.removeListener('daemon:device-health-event', listener); };
    },
    onDeviceRulForecast: (cb: (data: { event?: Record<string, unknown>; error?: string }) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, data: { event?: Record<string, unknown>; error?: string }) => cb(data);
      ipcRenderer.on('daemon:device-rul-forecast', listener);
      return () => { ipcRenderer.removeListener('daemon:device-rul-forecast', listener); };
    },
    getDeviceHealthHistory: (opts) => ipcRenderer.invoke('daemon:get-device-health-history', opts),
    getDeviceAlerts: (opts) => ipcRenderer.invoke('daemon:get-device-alerts', opts),
    onDeviceAlert: (cb: (data: { event?: Record<string, unknown>; error?: string }) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, data: { event?: Record<string, unknown>; error?: string }) => cb(data);
      ipcRenderer.on('daemon:device-alert', listener);
      return () => { ipcRenderer.removeListener('daemon:device-alert', listener); };
    },
    onDeviceNozzleHealth: (cb: (data: { event?: Record<string, unknown>; error?: string }) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, data: { event?: Record<string, unknown>; error?: string }) => cb(data);
      ipcRenderer.on('daemon:device-nozzle-health', listener);
      return () => { ipcRenderer.removeListener('daemon:device-nozzle-health', listener); };
    },
    getConsumables: (deviceId) => ipcRenderer.invoke('daemon:get-consumables', deviceId),
    onConsumableState: (cb: (data: { event?: Record<string, unknown>; error?: string }) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, data: { event?: Record<string, unknown>; error?: string }) => cb(data);
      ipcRenderer.on('daemon:consumable-state', listener);
      return () => { ipcRenderer.removeListener('daemon:consumable-state', listener); };
    },
    getMaintenance: (deviceId) => ipcRenderer.invoke('daemon:get-maintenance', deviceId),
    onMaintenanceRecommendation: (cb: (data: { event?: Record<string, unknown>; error?: string }) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, data: { event?: Record<string, unknown>; error?: string }) => cb(data);
      ipcRenderer.on('daemon:maintenance-recommendation', listener);
      return () => { ipcRenderer.removeListener('daemon:maintenance-recommendation', listener); };
    },
    recordMaintenanceComplete: (opts) => ipcRenderer.invoke('daemon:record-maintenance-complete', opts),
  },
};

contextBridge.exposeInMainWorld('titanPrintsync', api);
