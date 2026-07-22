import { useRef, useEffect, useCallback } from 'react';
import { OutOfGamutPipeline } from './OutOfGamutPipeline.js';

export function useZebraOverlay(
  sourceCanvas: HTMLCanvasElement | null,
  overlayCanvas: HTMLCanvasElement | null,
  active: boolean,
) {
  const pipelineRef = useRef<OutOfGamutPipeline | null>(null);
  const glRef = useRef<WebGL2RenderingContext | null>(null);
  const animRef = useRef<number>(0);
  const startTimeRef = useRef<number>(0);

  useEffect(() => {
    if (!overlayCanvas || !active) {
      if (pipelineRef.current) {
        pipelineRef.current.dispose();
        pipelineRef.current = null;
      }
      if (glRef.current) {
        const gl = glRef.current;
        const ext = gl.getExtension('WEBGL_lose_context');
        if (ext) ext.loseContext();
        glRef.current = null;
      }
      cancelAnimationFrame(animRef.current);
      return;
    }

    const gl = overlayCanvas.getContext('webgl2', { alpha: true, premultipliedAlpha: false });
    if (!gl) {
      console.warn('[ZebraOverlay] WebGL2 not available');
      return;
    }
    glRef.current = gl;

    let pipeline: OutOfGamutPipeline | null = null;
    try {
      pipeline = new OutOfGamutPipeline(gl);
    } catch (err) {
      console.warn('[ZebraOverlay] Failed to initialize OOG pipeline:', err);
      return;
    }
    pipelineRef.current = pipeline;
    startTimeRef.current = performance.now();

    const render = () => {
      if (!sourceCanvas || !gl || !pipeline) return;

      const w = overlayCanvas.clientWidth;
      const h = overlayCanvas.clientHeight;
      const dpr = window.devicePixelRatio || 1;

      if (overlayCanvas.width !== w * dpr || overlayCanvas.height !== h * dpr) {
        overlayCanvas.width = w * dpr;
        overlayCanvas.height = h * dpr;
      }

      gl.viewport(0, 0, w * dpr, h * dpr);

      /* Upload source canvas as WebGL texture */
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sourceCanvas);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      const elapsed = (performance.now() - startTimeRef.current) / 1000;

      pipeline.bindUniforms(
        new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]),
        elapsed,
      );

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

      pipeline.renderFullscreen(tex, null);

      gl.deleteTexture(tex);

      animRef.current = requestAnimationFrame(render);
    };

    animRef.current = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animRef.current);
      if (pipelineRef.current) {
        pipelineRef.current.dispose();
        pipelineRef.current = null;
      }
      if (glRef.current) {
        const ext = glRef.current.getExtension('WEBGL_lose_context');
        if (ext) ext.loseContext();
        glRef.current = null;
      }
    };
  }, [sourceCanvas, overlayCanvas, active]);
}
