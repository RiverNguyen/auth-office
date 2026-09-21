/// <reference types="vitest" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      eventemitter3: path.resolve(
        __dirname,
        "node_modules",
        "eventemitter3",
        "index.mjs",
      ),
    },
    dedupe: ["react", "react-dom", "pdfjs-dist", "eventemitter3"],
  },
  server: {
    host: true,
    port: Number(process.env.VITE_PORT) || 3000,
    proxy: {
      "/sso/callback": {
        target: "http://localhost:4000",
        changeOrigin: true,
        rewrite: (path) =>
          path.replace(/^\/sso\/callback/, "/api/v1/auth/sso/callback"),
      },
      "/api": {
        target: "http://localhost:4000",
        changeOrigin: true,
      },
      "/uploads": {
        target: "http://localhost:4000",
        changeOrigin: true,
      },
    },
  },
  optimizeDeps: {
    include: ["eventemitter3", "recharts", "file-saver", "mammoth"],
    exclude: ["@imgly/background-removal", "onnxruntime-web"],
  },
  assetsInclude: ["**/*.wasm"],
  test: {
    globals: true,
    environment: "jsdom",
    css: true,
  },
});
