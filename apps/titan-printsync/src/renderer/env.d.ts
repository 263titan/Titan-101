import type { PrintSyncBridgeApi } from '../preload/index.js';

declare global {
  interface Window {
    titanPrintsync: PrintSyncBridgeApi;
  }
}

export {};
