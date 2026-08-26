import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('titanFonts', {
  list: () => ipcRenderer.invoke('fonts:list'),
  parse: (absolutePath: string) => ipcRenderer.invoke('fonts:parse', absolutePath),
});

contextBridge.exposeInMainWorld('titanPlotsync', {
  app: {
    getVersion: () => ipcRenderer.invoke('app:version'),
    getPlatform: () => ipcRenderer.invoke('app:platform'),
  },
  window: {
    minimize: () => ipcRenderer.invoke('window:minimize'),
    maximize: () => ipcRenderer.invoke('window:maximize'),
    close: () => ipcRenderer.invoke('window:close'),
    isMaximized: () => ipcRenderer.invoke('window:isMaximized'),
    onMaximizeChanged: (cb: (maximized: boolean) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, maximized: boolean) => cb(maximized);
      ipcRenderer.on('window:maximize-changed', handler);
      return () => ipcRenderer.removeListener('window:maximize-changed', handler);
    },
  },
  fs: {
    readFile: (path: string) => ipcRenderer.invoke('fs:readFile', path),
    writeFile: (path: string, data: string) => ipcRenderer.invoke('fs:writeFile', path, data),
    openDialog: (options: Electron.OpenDialogOptions) => ipcRenderer.invoke('dialog:open', options),
    saveDialog: (options: Electron.SaveDialogOptions) => ipcRenderer.invoke('dialog:save', options),
  },
  artwork: {
    open: () => ipcRenderer.invoke('artwork:open'),
  },
  engine: {
    // Expose the native engine bridge for real Rust engine operations
    getEngineVersions: () => ipcRenderer.invoke('engine:getVersions'),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    nestShapes: (shapes: any[][], containerWidth: number, containerHeight: number, options?: { iterations?: number; angleStep?: number; spacing?: number }) =>
      ipcRenderer.invoke('engine:nestShapes', shapes, containerWidth, containerHeight, options),
    detectContour: (imageData: ImageData, threshold: number) => 
      ipcRenderer.invoke('engine:detectContour', imageData, threshold),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    optimizeCutPath: (path: any[], bladeWidth: number, overcut: number) =>
      ipcRenderer.invoke('engine:optimizeCutPath', path, bladeWidth, overcut),
    // Exact Rust geometry (async IPC — never blocks the renderer).
    booleanOperation: (subject: Array<{ x: number; y: number }>, clip: Array<{ x: number; y: number }>, operation: 'union' | 'subtract' | 'intersect' | 'xor') =>
      ipcRenderer.invoke('engine:booleanOperation', subject, clip, operation),
    offsetPolygon: (points: Array<{ x: number; y: number }>, distance: number, joinStyle: 'miter' | 'round' | 'bevel', tolerance: number) =>
      ipcRenderer.invoke('engine:offsetPolygon', points, distance, joinStyle, tolerance),
  },
  plotter: {
    verifyGcode: (gcode: string) => ipcRenderer.invoke('plotter:verifyGcode', gcode),
    verifyHpgl2: (hpgl: string) => ipcRenderer.invoke('plotter:verifyHpgl2', hpgl),
    verifyGpgl: (pgpl: string) => ipcRenderer.invoke('plotter:verifyGpgl', pgpl),
  },
  benchmark: {
    run: (operation: string, iterations: number) => ipcRenderer.invoke('benchmark:run', operation, iterations),
    getResults: () => ipcRenderer.invoke('benchmark:getResults'),
    clear: () => ipcRenderer.invoke('benchmark:clear'),
    nesting: (shapesCount: number, containerWidth: number, containerHeight: number) => 
      ipcRenderer.invoke('benchmark:nesting', shapesCount, containerWidth, containerHeight),
  },
  memory: {
    getBufferStats: () => ipcRenderer.invoke('memory:getBufferStats'),
    detectLeaks: () => ipcRenderer.invoke('memory:detectLeaks'),
    resetStats: () => ipcRenderer.invoke('memory:resetStats'),
  },
  devicesync: {
    startStream: () => ipcRenderer.invoke('devicesync:start-stream'),
    stopStream: () => ipcRenderer.invoke('devicesync:stop-stream'),
    listDevices: () => ipcRenderer.invoke('devicesync:list-devices'),
    getCutterProfile: (profileId: string) => ipcRenderer.invoke('devicesync:get-cutter-profile', profileId),
    onStreamUpdate: (cb: (device: unknown) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, device: unknown) => cb(device);
      ipcRenderer.on('devicesync:stream-update', handler);
      return () => ipcRenderer.removeListener('devicesync:stream-update', handler);
    },
    onStreamError: (cb: (error: { message: string; code?: number }) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, error: { message: string; code?: number }) => cb(error);
      ipcRenderer.on('devicesync:stream-error', handler);
      return () => ipcRenderer.removeListener('devicesync:stream-error', handler);
    },
  },
  hardware: {
    connect: (config: { type: string; port?: string; baudRate?: number; host?: string; portNumber?: number; timeout?: number }) => 
      ipcRenderer.invoke('hardware:connect', config),
    disconnect: () => ipcRenderer.invoke('hardware:disconnect'),
    getStatus: () => ipcRenderer.invoke('hardware:getStatus'),
    listPorts: () => ipcRenderer.invoke('hardware:listPorts'),
    listUsbPrintPorts: () => ipcRenderer.invoke('hardware:listUsbPrintPorts'),
    queueJob: (job: { id: string; data: string | Buffer; format: string; priority: number; retries: number; timestamp: number }) => 
      ipcRenderer.invoke('hardware:queueJob', job),
    cancelJob: (jobId: string) => ipcRenderer.invoke('hardware:cancelJob', jobId),
    getQueueStatus: () => ipcRenderer.invoke('hardware:getQueueStatus'),
    sendData: (data: string | Buffer) => ipcRenderer.invoke('hardware:sendData', data),
    sendHpgl2: (hpgl: string) => ipcRenderer.invoke('hardware:sendHpgl2', hpgl),
    sendGcode: (gcode: string) => ipcRenderer.invoke('hardware:sendGcode', gcode),
    sendGpgl: (gpgl: string) => ipcRenderer.invoke('hardware:sendGpgl', gpgl),
  },
});
