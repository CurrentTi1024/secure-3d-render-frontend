import { defineConfig, loadEnv } from "vite";
import { frozenWorkshopDemo } from "./vite-demo.mjs";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ".", "WORKSHOP_API_");
  const port = Number(env.WORKSHOP_API_PORT ?? 8920);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("Invalid WORKSHOP_API_PORT");
  return {
    plugins: [frozenWorkshopDemo()],
    server: {
      proxy: {
        "/api": { target: `http://127.0.0.1:${port}`, changeOrigin: true },
      },
    },
  };
});
