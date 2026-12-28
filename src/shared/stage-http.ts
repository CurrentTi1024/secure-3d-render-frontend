import {
  imageBase,
  imageRouteSet,
  platformBase,
  platformRouteSet,
} from "./public-api-routes.ts";
import axios, { type AxiosRequestConfig } from "axios";
import {
  InteractiveBusy,
  interactiveBusyRoute,
  isInteractiveBusy,
  retryInteractiveBusy,
  snapshotInteractiveBody,
} from "./interactive-busy.ts";
import {
  sessionIdentity,
  identityHeaderMap,
  type IdentityHeaderMap,
} from "./session-identity.ts";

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
/** Only the platform's explicit terminal creation-ledger verdict permits a new
 * request ID. HTTP 503/timeout, generic conflicts and in-progress responses
 * may still commit, so their original request ID must survive manual retries. */
export function isTerminalUploadFailure(cause: unknown): boolean {
  return (
    cause instanceof QueueRequestError &&
    cause.origin === "business" &&
    cause.code === 409 &&
    cause.message === "This upload failed; start a new upload."
  );
}
declare global {
  interface Window {
    workshopDeployment?: Readonly<{
      fixtureMode: boolean;
      promptCheckTimeoutSeconds?: number;
      imageCadBrowserApiKey?: string;
      development?: boolean;
      identityHeaders?: IdentityHeaderMap;
    }>;
  }
}
const client = axios.create({
  baseURL: platformBase,
  timeout: 65_000,
  withXSRFToken: false,
  withCredentials: true,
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
const responseEpoch = new WeakMap<object, number>();
client.interceptors.request.use((config) => {
  responseEpoch.set(config, sessionIdentity.getSnapshot().epoch);
  return config;
});
function epochFor(config: object | undefined) {
  return config ? (responseEpoch.get(config) ?? -1) : -1;
}
function responseIdentity(response: {
  config: object;
  headers: unknown;
}): number {
  const epoch = epochFor(response.config);
  const headers = axios.AxiosHeaders.from(
    response.headers as Parameters<typeof axios.AxiosHeaders.from>[0],
  );
  if (
    !sessionIdentity.observe(
      (name) => headers.get(name),
      identityHeaderMap(
        typeof window === "undefined"
          ? undefined
          : window.workshopDeployment?.identityHeaders,
      ),
      epoch,
    )
  )
    throw new axios.CanceledError(
      "Identity changed; stale response discarded.",
    );
  return epoch;
}
client.interceptors.response.use(
  async (response) => {
    // The response that actually ends the session still owns its error/warning.
    // Only responses issued under an older epoch are cancelled silently.
    const requestEpoch = epochFor(response.config);
    if (requestEpoch !== sessionIdentity.getSnapshot().epoch)
      throw new axios.CanceledError(
        "Identity changed; stale response discarded.",
      );
    if (
      response.data?.code === 401 &&
      response.config.responseType !== "blob"
    ) {
      sessionIdentity.unauthorized(requestEpoch);
      envelope(response.data);
    }
    const epoch = responseIdentity(response);
    if (response.config.responseType === "blob") {
      const item: unknown = response.data;
      if (!(item instanceof Blob) || item.size === 0)
        throw notify(
          new QueueRequestError("Invalid preview response.", "error"),
        );
      const archive = response.config.url === "asset/download";
      if (
        archive &&
        item.type.split(";")[0] === "application/zip" &&
        item.size <= 129 * 1024 * 1024
      ) {
        // This one explicitly scoped administrator route is the only binary
        // archive path. All other previews remain PNG only.
        const marker = new Uint8Array(await item.slice(0, 4).arrayBuffer());
        if (
          marker.length === 4 &&
          marker[0] === 80 &&
          marker[1] === 75 &&
          marker[2] === 3 &&
          marker[3] === 4
        ) {
          if (epoch !== sessionIdentity.getSnapshot().epoch)
            throw new axios.CanceledError(
              "Identity changed; stale response discarded.",
            );
          return response;
        }
      }
      if (
        !archive &&
        item.type.split(";")[0] === "image/png" &&
        item.size <= 8 * 1024 * 1024
      ) {
        const marker = new Uint8Array(await item.slice(0, 8).arrayBuffer());
        if (
          marker.length === 8 &&
          marker.every(
            (byte, index) => byte === [137, 80, 78, 71, 13, 10, 26, 10][index],
          )
        ) {
          if (epoch !== sessionIdentity.getSnapshot().epoch)
            throw new axios.CanceledError(
              "Identity changed; stale response discarded.",
            );
          return response;
        }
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
        if (epoch !== sessionIdentity.getSnapshot().epoch)
          throw new axios.CanceledError(
            "Identity changed; stale response discarded.",
          );
        if ((value as { code?: unknown })?.code === 401)
          sessionIdentity.unauthorized(epoch);
        envelope(value); // throws the exact English business warning when code != 0
      }
      throw notify(new QueueRequestError("Invalid preview response.", "error"));
    }
    if (epoch !== sessionIdentity.getSnapshot().epoch)
      throw new axios.CanceledError(
        "Identity changed; stale response discarded.",
      );
    if (isInteractiveBusy(response.config.url, response.status, response.data))
      throw new InteractiveBusy();
    const data = envelope(response.data);
    if (
      response.config.url === "access/context" &&
      !sessionIdentity.verify(
        (data as { actorNt?: unknown })?.actorNt,
        epoch,
        typeof response.headers[
          identityHeaderMap(
            typeof window === "undefined"
              ? undefined
              : window.workshopDeployment?.identityHeaders,
          ).nt.toLowerCase()
        ] === "string",
      )
    ) {
      if (epoch !== sessionIdentity.getSnapshot().epoch)
        throw new axios.CanceledError(
          "Identity changed; stale context discarded.",
        );
      throw notify(
        new QueueRequestError(
          "Workshop identity could not be verified.",
          "error",
          401,
        ),
      );
    }
    if (epoch !== sessionIdentity.getSnapshot().epoch)
      throw new axios.CanceledError(
        "Identity changed; stale response discarded.",
      );
    if (response.config.url === "access/context") responseIdentity(response);
    return { ...response, data };
  },
  (cause: unknown) => {
    if (axios.isCancel(cause)) throw cause;
    if (axios.isAxiosError(cause)) {
      const epoch = epochFor(cause.config);
      if (epoch !== sessionIdentity.getSnapshot().epoch)
        throw new axios.CanceledError(
          "Identity changed; stale response discarded.",
        );
      if (cause.response?.status === 401) sessionIdentity.unauthorized(epoch);
      else if (cause.response) responseIdentity(cause.response);
    }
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
  expectedTeamId?: string;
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
    baseURL: isImage ? imageBase : platformBase,
    signal: options.signal,
    timeout: options.timeout,
    responseType: options.responseType,
    headers: {
      Authorization: undefined,
      "X-Team-Id": undefined,
      "X-Workspace-Id": undefined,
      "X-Expected-Workspace-Id": undefined,
      "X-Expected-Team-Id": undefined,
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
    // The official same-origin OAuth2 Proxy validates the session cookie and
    // injects the bearer upstream. The browser never obtains or sends it.
    if (options.teamId !== undefined) {
      if (
        !/^[A-Za-z0-9_-]{1,128}$/.test(options.teamId) ||
        options.teamId.toLowerCase() === "robot_library"
      )
        throw notify(new QueueRequestError("Invalid team ID.", "warning", 422));
      config.headers = { ...config.headers, "X-Team-Id": options.teamId };
    } else if (
      route !== "access/context" &&
      options.expectedTeamId !== undefined
    ) {
      if (
        !/^[A-Za-z0-9_-]{1,128}$/.test(options.expectedTeamId) ||
        options.expectedTeamId.toLowerCase() === "robot_library"
      )
        throw notify(new QueueRequestError("Invalid team ID.", "warning", 422));
      config.headers = {
        ...config.headers,
        "X-Expected-Team-Id": options.expectedTeamId,
      };
    }
  }
  if (!interactiveBusyRoute(route))
    return (await client.post<T>(route, data, config)).data;

  const snapshot = snapshotInteractiveBody(data);
  const epoch = sessionIdentity.getSnapshot().epoch;
  const assertCurrent = () => {
    if (epoch !== sessionIdentity.getSnapshot().epoch)
      throw new axios.CanceledError(
        "Identity changed; stale request discarded.",
      );
  };
  try {
    return await retryInteractiveBusy(
      async () => (await client.post<T>(route, snapshot, config)).data,
      { signal: options.signal, assertCurrent },
    );
  } catch (error) {
    if (!(error instanceof InteractiveBusy)) throw error;
    options.signal?.throwIfAborted();
    assertCurrent();
    throw notify(
      new QueueRequestError("IMAGE2CAD_BUSY_EXHAUSTED", "warning", 429),
    );
  }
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
