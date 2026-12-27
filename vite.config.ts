import { defineConfig, loadEnv } from "vite";
import { frozenWorkshopDemo } from "./vite-demo.mjs";
import {
  imageBase,
  imageRoutes,
  platformBase,
  platformRoutes,
  publicRoutePattern,
} from "./src/shared/public-api-routes";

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

  const parseOrigin = (origin: string) => {
    let parsed: URL;
    try {
      parsed = new URL(origin);
    } catch {
      throw new Error("Workshop proxy origins must be HTTP(S) origins");
    }
    if (
      !["http:", "https:"].includes(parsed.protocol) ||
      parsed.origin !== origin
    )
      throw new Error("Workshop proxy origins must be HTTP(S) origins");
    return origin;
  };
  const origin = parseOrigin(
    env.WORKSHOP_API_ORIGIN ?? `http://127.0.0.1:${port}`,
  );
  const imageOrigin = parseOrigin(env.WORKSHOP_IMAGE_ORIGIN ?? origin);
  const imagePattern = publicRoutePattern(imageBase, imageRoutes);
  const gatewaySecret = env.WORKSHOP_GATEWAY_SHARED_SECRET;
  if (gatewaySecret && !/^[A-Za-z0-9_-]{32,128}$/.test(gatewaySecret))
    throw new Error("Invalid Workshop gateway shared secret");
  const localImageFixture =
    env.WORKSHOP_FIXTURE_MODE === "1" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(new URL(imageOrigin).hostname);
  const platformPattern = publicRoutePattern(platformBase, platformRoutes);
  return {
    base,
    plugins: [
      frozenWorkshopDemo(),
      {
        name: "workshop-public-api",
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            const url = req.url ?? "";
            if (
              url === "/health" ||
              url.startsWith("/health/") ||
              url.startsWith("/health?")
            ) {
              res.statusCode = 404;
              return res.end();
            }
            if (url !== "/api" && !url.startsWith("/api/")) return next();
            if (
              !new RegExp(imagePattern).test(url) &&
              !new RegExp(platformPattern).test(url)
            ) {
              res.statusCode = 404;
              return res.end();
            }
            if (req.method !== "POST") {
              res.statusCode = 405;
              return res.end();
            }
            if (
              new RegExp(imagePattern).test(url) &&
              !localImageFixture &&
              (!gatewaySecret ||
                req.headers["x-workshop-gateway-key"] !== gatewaySecret)
            ) {
              res.statusCode = 403;
              return res.end();
            }
            if (req.headers["sec-fetch-site"] === "cross-site") {
              res.statusCode = 403;
              return res.end();
            }
            next();
          });
        },
      },
    ],
    build: {
      rollupOptions: { input: ["index.html", "workshop-live-demo.html"] },
    },
    server: {
      host: env.WORKSHOP_DEV_HOST ?? "0.0.0.0",
      proxy: {
        [platformPattern]: {
          target: origin,
          changeOrigin: true,
          configure: (proxy) => {
            proxy.on("proxyReq", (req) => {
              req.removeHeader("x-workshop-gateway-key");
              req.removeHeader("x-api-key");
              req.removeHeader("x-provider-source");
            });
          },
        },
        [imagePattern]: {
          target: imageOrigin,
          changeOrigin: true,
          configure: (proxy) => {
            proxy.on("proxyReq", (req) => {
              for (const name of [
                "authorization",
                "x-provider-source",
                "cookie",
                "x-team-id",
                "x-expected-team-id",
                "x-workspace-id",
                "x-expected-workspace-id",
                "origin",
                "x-workshop",
                "x-workshop-gateway-key",
                "forwarded",
                "x-forwarded-for",
                "x-forwarded-proto",
                "x-forwarded-host",
                "x-real-ip",
              ])
                req.removeHeader(name);
            });
          },
        },
      },
    },
  };
});
