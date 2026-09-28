/// <reference types="vitest" />
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  // Gateway Auth (proxy cùng origin → tránh CORS khi gọi IP trực tiếp từ browser)
  const authProxyTarget = (
    env.VITE_AUTH_PROXY_TARGET ||
    env.VITE_LOGIN_URL ||
    "http://192.168.10.209:8386"
  ).replace(/\/$/, "");

  const authProxy = {
    target: authProxyTarget,
    changeOrigin: true,
  };

  return {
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
      port: Number(env.VITE_PORT) || 3000,
      proxy: {
        // GET /sso/callback → Nest (đổi code, Set-Cookie, redirect). Không để SPA gọi verify-code.
        "/sso/callback": {
          target: "http://localhost:4000",
          changeOrigin: true,
        },
        // Supplier Auth / system / lookup → Login Gateway
        "/api/auth": authProxy,
        "/api/system": authProxy,
        "/api/lookup": authProxy,
        // B-Office Nest backend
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
  };
});
