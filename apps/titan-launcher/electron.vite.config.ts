import { resolve } from 'path';
import { defineConfig } from 'electron-vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  main: {
    build: {
      externalizeDeps: {
        exclude: ['@titan/common', '@titan/networking'],
      },
      rollupOptions: {
        input: { index: resolve(__dirname, 'src/main/index.ts') },
        external: ['ws', 'bufferutil', 'utf-8-validate', 'electron'],
        output: {
          format: 'cjs',
          entryFileNames: '[name].js',
        },
      },
    },
  },
  preload: {
    build: {
      externalizeDeps: {
        exclude: ['@titan/common', '@titan/networking'],
      },
      rollupOptions: {
        input: { index: resolve(__dirname, 'src/preload/index.ts') },
        external: ['electron'],
        output: {
          format: 'cjs',
          entryFileNames: '[name].js',
        },
      },
    },
  },
  renderer: {
    plugins: [react()],
    // Bind explicitly to IPv4 so Electron can reach the renderer when
    // another Titan app already occupies the default Vite port. Windows can
    // resolve `localhost` to IPv6 while Vite is listening on IPv4, which
    // produces ERR_FAILED before the launcher window is shown.
    server: {
      host: '127.0.0.1',
      strictPort: false,
    },
    build: {
      rollupOptions: {
        input: { index: resolve(__dirname, 'src/renderer/index.html') },
      },
    },
  },
});
