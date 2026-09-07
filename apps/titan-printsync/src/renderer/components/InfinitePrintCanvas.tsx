import { useRef, useEffect, useState, useCallback, forwardRef } from 'react';
import { useCanvasStore } from '../store/canvas-store.js';
import { fetchTile } from '../hooks/useArtworkIngest.js';

interface Point { x: number; y: number; }
interface MediaBounds { widthMm: number; heightMm: number; }

export interface TileProgress {
  loaded: number;
  total: number;
}

interface Props {
  media: MediaBounds;
  overlay?: (ctx: CanvasRenderingContext2D, mmToScreen: (xMm: number, yMm: number) => Point) => void;
  filePath?: string | null;
  artWidthMm?: number;
  artHeightMm?: number;
  dpi?: number;
  onProgress?: (progress: TileProgress) => void;
}

const TILE_SIZE = 512;
const BASE_PPM = 3.779528;
const FADE_DURATION_MS = 200;
const MAX_CONCURRENT_TILE_REQUESTS = 16;

interface CacheEntry {
  bmp: ImageBitmap;
  loadTimestamp: number;
}

class TileLruCache {
  private map = new Map<string, CacheEntry>();
  private order: string[] = [];
  constructor(private capacity: number) {}

  get(key: string): CacheEntry | undefined {
    const entry = this.map.get(key);
    if (entry) {
      const idx = this.order.indexOf(key);
      if (idx >= 0) this.order.splice(idx, 1);
      this.order.push(key);
    }
    return entry;
  }

  set(key: string, bmp: ImageBitmap) {
    if (this.map.has(key)) return;
    while (this.order.length >= this.capacity) {
      const old = this.order.shift()!;
      const oldEntry = this.map.get(old);
      this.map.delete(old);
      oldEntry?.bmp.close();
    }
    this.map.set(key, { bmp, loadTimestamp: performance.now() });
    this.order.push(key);
  }

  has(key: string) { return this.map.has(key); }

  get loading(): Set<string> { return this._loading; }
  private _loading = new Set<string>();
}

const tileCache = new TileLruCache(256);

function safeInt(v: number | undefined | null, fallback: number): number {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.floor(n);
}

export const InfinitePrintCanvas = forwardRef<HTMLCanvasElement, Props>(
  function InfinitePrintCanvas({ media, overlay, filePath, artWidthMm, artHeightMm, dpi = 720, onProgress }: Props, ref) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const [zoom, setZoom] = useState(0.5);
    const [pan, setPan] = useState<Point>({ x: 80, y: 80 });
    const [isDragging, setIsDragging] = useState(false);
    const dragStart = useRef<Point>({ x: 0, y: 0 });
    const [, forceRender] = useState(0);

    const totalTilesRef = useRef(0);
    const loadedSetRef = useRef(new Set<string>());

    const safeArtW = safeInt(artWidthMm, 0);
    const safeArtH = safeInt(artHeightMm, 0);
    const safeDpi = safeInt(dpi, 720);
    const hasArtwork = !!filePath && safeArtW > 0 && safeArtH > 0;

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w <= 0 || h <= 0) return;
      const fitZoom = Math.min(w / (media.widthMm * BASE_PPM), h / (media.heightMm * BASE_PPM)) * 0.9;
      const scale = fitZoom * BASE_PPM;
      setZoom(fitZoom);
      setPan({
        x: (w - media.widthMm * scale) / 2,
        y: (h - media.heightMm * scale) / 2,
      });
    }, [media]);

    useEffect(() => {
      useCanvasStore.getState().setZoom(zoom);
      useCanvasStore.getState().setPan(pan.x, pan.y);
      useCanvasStore.getState().setMedia(media.widthMm, media.heightMm);
    }, [zoom, pan, media]);

    useEffect(() => {
      loadedSetRef.current.clear();
      if (hasArtwork) {
        const ppm = safeDpi / 25.4;
        const cols = Math.ceil((safeArtW * ppm) / TILE_SIZE);
        const rows = Math.ceil((safeArtH * ppm) / TILE_SIZE);
        totalTilesRef.current = cols * rows;
        onProgress?.({ loaded: 0, total: totalTilesRef.current });
      } else {
        totalTilesRef.current = 0;
        onProgress?.({ loaded: 0, total: 0 });
      }
    }, [filePath, safeArtW, safeArtH, safeDpi, onProgress, hasArtwork]);

    const mmToScreen = useCallback((xMm: number, yMm: number): Point => ({
      x: xMm * BASE_PPM * zoom + pan.x,
      y: yMm * BASE_PPM * zoom + pan.y,
    }), [zoom, pan]);

    const screenToMm = useCallback((xPx: number, yPx: number): Point => ({
      x: (xPx - pan.x) / (BASE_PPM * zoom),
      y: (yPx - pan.y) / (BASE_PPM * zoom),
    }), [zoom, pan]);

    const getVisibleTileRange = useCallback((w: number, h: number) => {
      if (!hasArtwork) return null;
      const ppm = safeDpi / 25.4;
      if (ppm <= 0) return null;
      const imgLeftMm = (media.widthMm - safeArtW) / 2;
      const imgTopMm = (media.heightMm - safeArtH) / 2;
      const visMin = screenToMm(0, 0);
      const visMax = screenToMm(w, h);
      const imgTileCols = Math.ceil((safeArtW * ppm) / TILE_SIZE);
      const imgTileRows = Math.ceil((safeArtH * ppm) / TILE_SIZE);
      if (imgTileCols <= 0 || imgTileRows <= 0) return null;
      return {
        ppm,
        imgLeftMm,
        imgTopMm,
        imgTileCols,
        imgTileRows,
        minTileX: Math.max(0, Math.floor((visMin.x - imgLeftMm) * ppm / TILE_SIZE)),
        maxTileX: Math.min(imgTileCols - 1, Math.floor((visMax.x - imgLeftMm) * ppm / TILE_SIZE)),
        minTileY: Math.max(0, Math.floor((visMin.y - imgTopMm) * ppm / TILE_SIZE)),
        maxTileY: Math.min(imgTileRows - 1, Math.floor((visMax.y - imgTopMm) * ppm / TILE_SIZE)),
      };
    }, [hasArtwork, safeArtW, safeArtH, safeDpi, media, screenToMm]);

    useEffect(() => {
      if (!hasArtwork || !filePath) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      const range = getVisibleTileRange(w, h);
      if (!range) return;

      const { imgTileCols, imgTileRows, minTileX, maxTileX, minTileY, maxTileY } = range;

      for (let ty = minTileY; ty <= maxTileY && ty < imgTileRows; ty++) {
        for (let tx = minTileX; tx <= maxTileX && tx < imgTileCols; tx++) {
          const key = `${tx},${ty}`;
          if (tileCache.has(key)) {
            if (!loadedSetRef.current.has(key)) {
              loadedSetRef.current.add(key);
              onProgress?.({ loaded: loadedSetRef.current.size, total: totalTilesRef.current });
            }
            continue;
          }
          if (tileCache.loading.has(key)) continue;
          if (tileCache.loading.size >= MAX_CONCURRENT_TILE_REQUESTS) continue;
          tileCache.loading.add(key);

          fetchTile(filePath, tx, ty, TILE_SIZE, 1).then(async (result) => {
            if (!result) { tileCache.loading.delete(key); return; }
            try {
              const bmp = await createImageBitmap(
                new ImageData(Uint8ClampedArray.from(result.rgba), result.width, result.height),
              );
              tileCache.set(key, bmp);
              tileCache.loading.delete(key);
              loadedSetRef.current.add(key);
              onProgress?.({ loaded: loadedSetRef.current.size, total: totalTilesRef.current });
              forceRender((n) => n + 1);
            } catch {
              tileCache.loading.delete(key);
            }
          }).catch(() => tileCache.loading.delete(key));
        }
      }

      // The overall progress bar tracks the full image grid (0..6204), but tiles
      // are only fetched for the visible viewport. Mark the ingest as ready once
      // every *visible* tile has rendered so the loader resolves instead of
      // standing on "Loading artwork… 0/6204".
      const visibleLoaded = (() => {
        for (let ty = minTileY; ty <= maxTileY && ty < imgTileRows; ty++) {
          for (let tx = minTileX; tx <= maxTileX && tx < imgTileCols; tx++) {
            if (!loadedSetRef.current.has(`${tx},${ty}`)) return false;
          }
        }
        return true;
      })();
      if (visibleLoaded && totalTilesRef.current > 0) {
        onProgress?.({ loaded: totalTilesRef.current, total: totalTilesRef.current });
      }
    }, [filePath, hasArtwork, safeArtW, safeArtH, zoom, pan, media, screenToMm, safeDpi, onProgress, getVisibleTileRange]);

    const render = useCallback(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) return;

      const dpr = window.devicePixelRatio || 1;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;

      if (w <= 0 || h <= 0) return;

      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
      }

      ctx.save();
      ctx.scale(dpr, dpr);

      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, 0, w, h);

      const topLeft = mmToScreen(0, 0);
      const mediaW = media.widthMm * BASE_PPM * zoom;
      const mediaH = media.heightMm * BASE_PPM * zoom;

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(topLeft.x, topLeft.y, mediaW, mediaH);
      ctx.strokeStyle = 'rgba(0,0,0,0.3)';
      ctx.lineWidth = 1;
      ctx.strokeRect(topLeft.x, topLeft.y, mediaW, mediaH);

      if (hasArtwork && filePath) {
        const range = getVisibleTileRange(w, h);
        if (range) {
      const { imgTileCols, imgTileRows, minTileX, maxTileX, minTileY, maxTileY, ppm, imgLeftMm, imgTopMm } = range;
          const now = performance.now();

          ctx.save();
          ctx.beginPath();
          ctx.rect(topLeft.x, topLeft.y, mediaW, mediaH);
          ctx.clip();

          for (let ty = minTileY; ty <= maxTileY && ty < imgTileRows; ty++) {
            for (let tx = minTileX; tx <= maxTileX && tx < imgTileCols; tx++) {
              const key = `${tx},${ty}`;
              const entry = tileCache.get(key);
              const tileMmX = imgLeftMm + (tx * TILE_SIZE) / ppm;
              const tileMmY = imgTopMm + (ty * TILE_SIZE) / ppm;
              const tileMmW = TILE_SIZE / ppm;
              const tileMmH = TILE_SIZE / ppm;
              const tl = mmToScreen(tileMmX, tileMmY);
              const br = mmToScreen(tileMmX + tileMmW, tileMmY + tileMmH);
              const drawW = br.x - tl.x;
              const drawH = br.y - tl.y;

              if (drawW <= 0 || drawH <= 0) continue;

              if (entry) {
                const elapsed = now - entry.loadTimestamp;
                const alpha = Math.min(1.0, Math.max(0, elapsed / FADE_DURATION_MS));

                if (alpha < 1.0) {
                  const parentTx = Math.floor(tx / 2);
                  const parentTy = Math.floor(ty / 2);
                  const parentKey = `${parentTx},${parentTy}`;
                  const parentEntry = tileCache.get(parentKey);
                  if (parentEntry && parentKey !== key) {
                    const srcU = (tx % 2) * 0.5;
                    const srcV = (ty % 2) * 0.5;
                    const srcS = 0.5;
                    ctx.globalAlpha = 1.0;
                    ctx.drawImage(
                      parentEntry.bmp,
                      srcU * parentEntry.bmp.width,
                      srcV * parentEntry.bmp.height,
                      srcS * parentEntry.bmp.width,
                      srcS * parentEntry.bmp.height,
                      tl.x, tl.y, drawW, drawH,
                    );
                    ctx.globalAlpha = alpha;
                    ctx.drawImage(entry.bmp, tl.x, tl.y, drawW, drawH);
                    ctx.globalAlpha = 1.0;
                  } else {
                    ctx.globalAlpha = alpha;
                    ctx.drawImage(entry.bmp, tl.x, tl.y, drawW, drawH);
                    ctx.globalAlpha = 1.0;
                  }
                } else {
                  ctx.drawImage(entry.bmp, tl.x, tl.y, drawW, drawH);
                }
              } else {
                const parentTx = Math.floor(tx / 2);
                const parentTy = Math.floor(ty / 2);
                const parentKey = `${parentTx},${parentTy}`;
                const parentEntry = tileCache.get(parentKey);

                if (parentEntry && parentKey !== key) {
                  const srcU = (tx % 2) * 0.5;
                  const srcV = (ty % 2) * 0.5;
                  const srcS = 0.5;
                  ctx.drawImage(
                    parentEntry.bmp,
                    srcU * parentEntry.bmp.width,
                    srcV * parentEntry.bmp.height,
                    srcS * parentEntry.bmp.width,
                    srcS * parentEntry.bmp.height,
                    tl.x, tl.y, drawW, drawH,
                  );
                } else {
                  ctx.fillStyle = 'rgba(0,173,128,0.06)';
                  ctx.fillRect(tl.x, tl.y, drawW, drawH);
                  ctx.strokeStyle = 'rgba(0,173,128,0.12)';
                  ctx.lineWidth = 0.5;
                  ctx.strokeRect(tl.x, tl.y, drawW, drawH);

                  if (drawW > 40 && drawH > 40) {
                    ctx.fillStyle = 'rgba(0,173,128,0.3)';
                    ctx.font = `${Math.min(10, drawW / 6)}px monospace`;
                    ctx.textAlign = 'center';
                    ctx.fillText('loading…', tl.x + drawW / 2, tl.y + drawH / 2 + 3);
                  }
                }
              }
            }
          }

          ctx.restore();
        }
      }

      if (overlay) {
        overlay(ctx, mmToScreen);
      }

      ctx.restore();
    }, [media, zoom, pan, mmToScreen, screenToMm, overlay, filePath, hasArtwork, safeArtW, safeArtH, safeDpi, getVisibleTileRange]);

    useEffect(() => {
      let id: number;
      const loop = () => {
        render();
        id = requestAnimationFrame(loop);
      };
      id = requestAnimationFrame(loop);
      return () => cancelAnimationFrame(id);
    }, [render]);

    const handleWheel = useCallback((e: WheelEvent) => {
      if (!canvasRef.current) return;
      const factor = e.deltaY < 0 ? 1.15 : 0.85;
      const newZoom = Math.min(Math.max(0.01, zoom * factor), 50);
      const rect = canvasRef.current.getBoundingClientRect();
      const mousePx = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      const mouseMm = screenToMm(mousePx.x, mousePx.y);
      setPan({ x: mousePx.x - mouseMm.x * BASE_PPM * newZoom, y: mousePx.y - mouseMm.y * BASE_PPM * newZoom });
      setZoom(newZoom);
    }, [zoom, screenToMm]);

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.addEventListener('wheel', handleWheel, { passive: false });
      return () => canvas.removeEventListener('wheel', handleWheel);
    }, [handleWheel]);

    const onMouseDown = useCallback((e: React.MouseEvent) => {
      if (e.button !== 0) return;
      setIsDragging(true);
      dragStart.current = { x: e.clientX - pan.x, y: e.clientY - pan.y };
    }, [pan]);

    const onMouseMove = useCallback((e: React.MouseEvent) => {
      if (!isDragging) return;
      setPan({ x: e.clientX - dragStart.current.x, y: e.clientY - dragStart.current.y });
    }, [isDragging]);

    const onMouseUp = useCallback(() => setIsDragging(false), []);

    const setRefs = useCallback((el: HTMLCanvasElement | null) => {
      (canvasRef as React.MutableRefObject<HTMLCanvasElement | null>).current = el;
      if (typeof ref === 'function') ref(el);
      else if (ref) (ref as React.MutableRefObject<HTMLCanvasElement | null>).current = el;
    }, [ref]);

    return (
      <canvas
        ref={setRefs}
        style={{ width: '100%', height: '100%', cursor: isDragging ? 'grabbing' : 'grab', display: 'block' }}
        onMouseDown={onMouseDown}
        onMouseMove={onMouseMove}
        onMouseUp={onMouseUp}
        onMouseLeave={onMouseUp}
      />
    );
  });
