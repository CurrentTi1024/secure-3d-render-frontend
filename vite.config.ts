import { defineConfig, loadEnv } from "vite";
import { frozenWorkshopDemo } from "./vite-demo.mjs";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ".", "WORKSHOP_");
  const base = env.WORKSHOP_BASE_PATH ?? "/";
  if (!/^\/(?:[a-zA-Z0-9_-]+\/)*$/u.test(base) || base.startsWith("/api/"))
    throw new Error(
      "WORKSHOP_BASE_PATH must be a root-relative directory ending in /",
    );
  const port = Number(env.WORKSHOP_API_PORT ?? 8920);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("Invalid WORKSHOP_API_PORT");
  return {
    base,
    plugins: [frozenWorkshopDemo()],
    build: {
      rollupOptions: { input: ["index.html", "workshop-live-demo.html"] },
    },
    server: {
      proxy: {
        "/api": { target: `http://127.0.0.1:${port}`, changeOrigin: true },
      },
    },
  };
});
