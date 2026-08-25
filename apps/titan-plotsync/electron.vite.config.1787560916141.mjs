// electron.vite.config.ts
import { resolve } from "path";
import { defineConfig } from "electron-vite";
import react from "@vitejs/plugin-react";
var __electron_vite_injected_dirname = "C:\\Users\\Dell\\Downloads\\TitanMonorepo\\apps\\titan-plotsync";
var electron_vite_config_default = defineConfig({
  main: {
    build: {
      externalizeDeps: {
        exclude: ["@titan/common", "@titan/networking"]
      },
      rollupOptions: {
        input: { index: resolve(__electron_vite_injected_dirname, "src/main/index.ts") },
        external: ["titan-engine-bridge", "electron", "serialport"],
        output: {
          format: "cjs",
          entryFileNames: "[name].js"
        }
      }
    }
  },
  preload: {
    build: {
      rollupOptions: {
        input: { index: resolve(__electron_vite_injected_dirname, "src/preload/index.ts") },
        external: ["electron"],
        output: {
          format: "cjs",
          entryFileNames: "[name].js"
        }
      }
    }
  },
  renderer: {
    plugins: [react()],
    build: {
      rollupOptions: {
        input: { index: resolve(__electron_vite_injected_dirname, "src/renderer/index.html") },
        external: ["titan-engine-bridge"]
      }
    }
  }
});
export {
  electron_vite_config_default as default
};
