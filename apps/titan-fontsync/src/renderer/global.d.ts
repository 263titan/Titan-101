import type { FontSyncBridgeApi } from '../preload/index';
import type { FontInfo, FontReference, MissingFontReport, SubstituteMatch } from '@titan/common';

declare global {
  interface Window {
    fontsync: FontSyncBridgeApi;
    titan: {
      fonts: {
        scan: () => Promise<FontInfo[]>;
        activate: (path: string) => Promise<void>;
        deactivate: (id: string) => Promise<void>;
        findMissing: (paths: string[]) => Promise<MissingFontReport>;
        suggestSubstitutes: (family: string) => Promise<SubstituteMatch[]>;
      };
    };
  }
}

export {};
