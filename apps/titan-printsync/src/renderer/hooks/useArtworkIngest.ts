import { useRef, useCallback } from 'react';

export interface ArtworkHeader {
  widthPx: number;
  heightPx: number;
  physicalWidthMm: number;
  physicalHeightMm: number;
  dpi: number;
  channels: number;
}

export interface IngestResult {
  filePath: string;
  header: ArtworkHeader;
  /** LOD 0 overview thumbnail — RGBA8, dimensions in thumbWidth/thumbHeight */
  thumbRgba: Uint8Array;
  thumbWidth: number;
  thumbHeight: number;
}

export interface TileProgress {
  loaded: number;
  total: number;
  loadedBytes: number;
  totalBytes: number;
}

export function useArtworkIngest() {
  const abortRef = useRef(false);

  const selectAndIngest = useCallback(async (): Promise<IngestResult | null> => {
    abortRef.current = false;

    // Step 0: Open custom modal artwork picker (dir-persistent, structured filters)
    const filePath = await window.titanPrintsync.ingest.selectFile();
    if (!filePath) return null;

    // Step 1: Probe header (<5ms via sharp fallback)
    const probe = await window.titanPrintsync.ingest.probe(filePath);
    if (abortRef.current) return null;
    if (!probe.success || !probe.header) {
      console.error('[ingest] probe failed:', probe.error);
      return null;
    }

    // Step 2: Decode LOD 0 thumbnail (background overview)
    const maxDim = 1024;
    const thumb = await window.titanPrintsync.ingest.thumbnail({ filePath, maxDim });
    if (abortRef.current) return null;

    const header = probe.header as ArtworkHeader;
    return {
      filePath,
      header,
      thumbRgba: thumb.rgba ?? new Uint8Array(0),
      thumbWidth: thumb.width ?? 0,
      thumbHeight: thumb.height ?? 0,
    };
  }, []);

  const abort = useCallback(() => { abortRef.current = true; }, []);

  return { selectAndIngest, abort };
}

export async function fetchThumbnail(filePath: string, maxDim: number): Promise<Uint8Array | null> {
  const result = await window.titanPrintsync.ingest.thumbnail({ filePath, maxDim });
  if (!result.success || !result.rgba) return null;
  return result.rgba;
}

export async function fetchTile(
  filePath: string,
  tileX: number,
  tileY: number,
  tileSize: number,
  scale: number,
): Promise<{ tileX: number; tileY: number; width: number; height: number; rgba: Uint8Array } | null> {
  const result = await window.titanPrintsync.ingest.tile({ filePath, tileX, tileY, tileSize, scale });
  if (!result.success || !result.rgba) return null;
  return {
    tileX: result.tileX ?? tileX,
    tileY: result.tileY ?? tileY,
    width: result.width ?? tileSize,
    height: result.height ?? tileSize,
    rgba: result.rgba,
  };
}
