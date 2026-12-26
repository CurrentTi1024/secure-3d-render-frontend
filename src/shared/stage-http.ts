import { imageRouteSet, platformRouteSet } from "./public-api-routes.ts";
import axios, { type AxiosRequestConfig } from "axios";

export class WorkshopApiError extends Error {
  readonly code: number;
  constructor(message: string, code: number) {
    super(message);
    this.code = code;
    this.name = "WorkshopApiError";
  }
}
export class QueueRequestError extends WorkshopApiError {
  readonly severity: "error" | "warning";
  readonly origin: "client" | "business" | "http";
  readonly retryAfterMs?: number;
  constructor(
    message: string,
    severity: "error" | "warning",
    code = 0,
    origin: "client" | "business" | "http" = "client",
    retryAfterMs?: number,
  ) {
    super(message, code);
    this.severity = severity;
    this.origin = origin;
    this.retryAfterMs = retryAfterMs;
    this.name = "QueueRequestError";
  }
}
export type WorkshopIdentity = {
  getToken: () => string | undefined | Promise<string | undefined>;
};
declare global {
  interface Window {
    workshopIdentity?: WorkshopIdentity;
  }
}
let identity: WorkshopIdentity | undefined;
/** Official website supplies a current token in memory. Never persist or read tokens from a URL. */
export function configureWorkshopIdentity(value: WorkshopIdentity) {
  identity = value;
}
const client = axios.create({
  baseURL: "/api/v1/",
  timeout: 65_000,
  withXSRFToken: false,
  validateStatus: (status) => status === 200,
});

function notify(issue: QueueRequestError): QueueRequestError {
  if (typeof window !== "undefined")
    window.dispatchEvent(
      new CustomEvent("workshop-api-issue", { detail: issue }),
    );
  return issue;
}
export function envelope(value: unknown) {
  if (
    !value ||
    typeof value !== "object" ||
    Object.keys(value).length !== 3 ||
    !Object.hasOwn(value, "code") ||
    !("code" in value) ||
    !Number.isSafeInteger(value.code) ||
    !Object.hasOwn(value, "message") ||
    !("message" in value) ||
    typeof value.message !== "string" ||
    !Object.hasOwn(value, "data") ||
    !("data" in value)
  ) {
    throw notify(new QueueRequestError("Invalid API response.", "error"));
  }
  const code = value.code as number;
  if (code !== 0)
    throw notify(
      new QueueRequestError(value.message, "warning", code, "business"),
    );
  return value.data;
}
client.interceptors.response.use(
  async (response) => {
    if (response.config.responseType === "blob") {
      const item: unknown = response.data;
      if (!(item instanceof Blob) || item.size === 0)
        throw notify(
          new QueueRequestError("Invalid preview response.", "error"),
        );
      if (
        item.type.split(";")[0] === "image/png" &&
        item.size <= 8 * 1024 * 1024
      ) {
        const marker = new Uint8Array(await item.slice(0, 8).arrayBuffer());
        if (
          marker.length === 8 &&
          marker.every(
            (byte, index) => byte === [137, 80, 78, 71, 13, 10, 26, 10][index],
          )
        )
          return response;
      }
      if (item.type.startsWith("application/json") && item.size <= 65_536) {
        let value: unknown;
        try {
          value = JSON.parse(await item.text());
        } catch {
          throw notify(
            new QueueRequestError("Invalid preview response.", "error"),
          );
        }
        envelope(value); // throws the exact English business warning when code != 0
      }
      throw notify(new QueueRequestError("Invalid preview response.", "error"));
    }
    return { ...response, data: envelope(response.data) };
  },
  (cause: unknown) => {
    if (axios.isCancel(cause)) throw cause;
    throw notify(
      new QueueRequestError(
        cause instanceof Error ? cause.message : "Request failed.",
        "error",
        axios.isAxiosError(cause) ? cause.response?.status : undefined,
        "http",
        axios.isAxiosError(cause) &&
          /^\d+$/.test(String(cause.response?.headers["retry-after"]))
          ? Math.min(
              2000,
              Number(cause.response?.headers["retry-after"]) * 1000,
            )
          : undefined,
      ),
    );
  },
);

export type RequestOptions = {
  signal?: AbortSignal;
  timeout?: number;
  teamId?: string;
  expectedWorkspaceId?: string;
  responseType?: "blob";
};
/** Only the documented same-origin routes are accepted; upstream execution is never browser-callable. */
export async function postWorkshop<T>(
  route: string,
  data: unknown,
  options: RequestOptions = {},
): Promise<T> {
  const isImage = imageRouteSet.has(route);
  if (!isImage && !platformRouteSet.has(route))
    throw notify(new QueueRequestError("Unsupported API route.", "error"));
  const config: AxiosRequestConfig = {
    signal: options.signal,
    timeout: options.timeout,
    responseType: options.responseType,
    headers: {
      Authorization: undefined,
      "X-Workspace-Id": undefined,
      "X-Expected-Workspace-Id": undefined,
      "X-Workshop": undefined,
      "X-API-Key": undefined,
      "X-Provider-Source": undefined,
      "X-Workshop-Gateway-Key": undefined,
    },
  };
  if (isImage) {
    // The A media key is intentionally public and scoped to Image2CAD A routes.
    // Do not attach the private provider key, browser bearer, or workspace scope.
    const deployment =
      typeof window === "undefined" ? undefined : window.workshopDeployment;
    const viteDevelopment = import.meta.env?.DEV === true;
    const development = viteDevelopment || deployment?.development === true;
    const key =
      deployment?.imageCadBrowserApiKey ??
      (viteDevelopment
        ? (import.meta.env?.VITE_IMAGE_CAD_BROWSER_API_KEY ?? "test-browser")
        : undefined);
    if (
      typeof key !== "string" ||
      (!(development && key === "test-browser") &&
        !/^[A-Za-z0-9_-]{32,512}$/u.test(key))
    )
      throw notify(
        new QueueRequestError(
          "Image2CAD browser API key is unavailable.",
          "error",
          401,
        ),
      );
    config.headers = { ...config.headers, "X-API-Key": key };
  } else {
    if (
      typeof window !== "undefined" &&
      window.isSecureContext === false &&
      window.workshopDeployment?.fixtureMode !== true
    )
      throw notify(
        new QueueRequestError(
          "Official Workshop authentication requires HTTPS.",
          "error",
          401,
        ),
      );
    // The official same-origin OAuth2 Proxy validates its session cookie and
    // injects the verified bearer upstream. Never mint or fake that bearer here.
    if (
      typeof window === "undefined" ||
      window.workshopDeployment?.authMode !== "proxy"
    ) {
      const provider =
        identity ??
        (typeof window !== "undefined" ? window.workshopIdentity : undefined);
      const token = await provider?.getToken();
      if (!token || token.includes("\r") || token.includes("\n"))
        throw notify(
          new QueueRequestError(
            "Workshop authentication is unavailable.",
            "error",
            401,
          ),
        );
      config.headers = { ...config.headers, Authorization: `Bearer ${token}` };
    }
    if (options.teamId !== undefined) {
      if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(options.teamId))
        throw notify(
          new QueueRequestError("Invalid workspace ID.", "warning", 422),
        );
      config.headers = { ...config.headers, "X-Workspace-Id": options.teamId };
    } else if (
      route !== "access/context" &&
      options.expectedWorkspaceId !== undefined
    ) {
      if (
        !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(options.expectedWorkspaceId)
      )
        throw notify(
          new QueueRequestError("Invalid workspace ID.", "warning", 422),
        );
      config.headers = {
        ...config.headers,
        "X-Expected-Workspace-Id": options.expectedWorkspaceId,
      };
    }
  }
  return (await client.post<T>(route, data, config)).data;
}

/** Deliberately small adapter for feature modules, with one underlying Axios instance. */
export function stageHttp(
  module:
    | "generation"
    | "assets"
    | "common-config"
    | "robot-library"
    | "robot-library-admin"
    | "assemblies",
) {
  const modules = {
    generation: "job",
    assets: "asset",
    "common-config": "config",
    "robot-library": "asset",
    "robot-library-admin": "library",
    assemblies: "editor",
  } as const;
  return {
    async post<T = unknown>(
      route: string,
      data: unknown,
      config?: {
        signal?: AbortSignal;
        timeout?: number;
        params?: { teamId?: string };
      },
    ) {
      return {
        data: await postWorkshop<T>(`${modules[module]}/${route}`, data, {
          signal: config?.signal,
          timeout: config?.timeout,
          teamId: config?.params?.teamId,
        }),
      };
    },
  };
}
