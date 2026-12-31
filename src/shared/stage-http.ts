import {
  governedTransportTimeout,
  setRuntimeTransportLimits,
  type RuntimeTransportLimits,
} from "./runtime-transport.ts";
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
  setInteractiveRetryBaseSeconds,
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
export function isWorkspaceNameConflict(cause: unknown): boolean {
  return (
    cause instanceof QueueRequestError &&
    cause.origin === "business" &&
    cause.code === 409 &&
    cause.message === "This model name is already in use in the workspace."
  );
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
      imageCadSegmentProcessingSeconds?: number;
      imageCadPropagateProcessingSeconds?: number;
      imageCadBrowserApiKey?: string;
      development?: boolean;
      identityHeaders?: IdentityHeaderMap;
    }>;
  }
}
const MAX_VIDEO_PROPAGATE_BYTES = 96 * 1024 * 1024;
const MAX_VIDEO_PREVIEW_BYTES = 32 * 1024 * 1024;
const client = axios.create({
  baseURL: platformBase,
  timeout: 65_000,
  withXSRFToken: false,
  withCredentials: true,
  validateStatus: (status) => status === 200,
});

function notify(
  issue: QueueRequestError,
  inlineIssue = false,
): QueueRequestError {
  if (
    !inlineIssue &&
    !isWorkspaceNameConflict(issue) &&
    typeof window !== "undefined"
  )
    window.dispatchEvent(
      new CustomEvent("workshop-api-issue", { detail: issue }),
    );
  return issue;
}
export function envelope(value: unknown, inlineIssue = false) {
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
    throw notify(
      new QueueRequestError("Invalid API response.", "error"),
      inlineIssue,
    );
  }
  const code = value.code as number;
  if (code !== 0)
    throw notify(
      new QueueRequestError(value.message, "warning", code, "business"),
      inlineIssue,
    );
  return value.data;
}
type InlineConfig = AxiosRequestConfig & { workshopInlineIssue?: boolean };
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
    const inlineIssue =
      (response.config as InlineConfig).workshopInlineIssue === true;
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
      envelope(response.data, inlineIssue);
    }
    const epoch = responseIdentity(response);
    if (response.config.responseType === "blob") {
      const item: unknown = response.data;
      if (!(item instanceof Blob) || item.size === 0)
        throw notify(
          new QueueRequestError("Invalid preview response.", "error"),
          inlineIssue,
        );
      // Propagation JSON can contain 16 encoded native frame images and masks.
      // Keep it binary until checking the exact (decompressed) Blob size, so
      // Axios cannot eagerly materialize an unbounded JSON response.
      if (response.config.url === "video/propagate") {
        let value: unknown;
        if (
          item.type.split(";")[0] !== "application/json" ||
          item.size > MAX_VIDEO_PROPAGATE_BYTES
        )
          throw notify(
            new QueueRequestError("Invalid tracked frames.", "error"),
            inlineIssue,
          );
        try {
          value = JSON.parse(await item.text());
        } catch {
          throw notify(
            new QueueRequestError("Invalid tracked frames.", "error"),
            inlineIssue,
          );
        }
        if (epoch !== sessionIdentity.getSnapshot().epoch)
          throw new axios.CanceledError(
            "Identity changed; stale response discarded.",
          );
        if ((value as { code?: unknown })?.code === 401)
          sessionIdentity.unauthorized(epoch);
        if (isInteractiveBusy(response.config.url, response.status, value))
          throw new InteractiveBusy();
        const data = envelope(value, inlineIssue);
        if (epoch !== sessionIdentity.getSnapshot().epoch)
          throw new axios.CanceledError(
            "Identity changed; stale response discarded.",
          );
        return { ...response, data };
      }
      const archive = response.config.url === "asset/download";
      const videoPreview = response.config.url === "video/preview";
      if (
        videoPreview &&
        item.type.split(";")[0] === "video/mp4" &&
        item.size >= 16 &&
        item.size <= MAX_VIDEO_PREVIEW_BYTES
      ) {
        // Only this route accepts MP4. Validate the top-level ftyp box before
        // allocating a Blob URL; the browser must then decode an actual frame.
        const marker = new Uint8Array(await item.slice(0, 8).arrayBuffer());
        const length = new DataView(marker.buffer).getUint32(0);
        if (
          marker
            .slice(4)
            .every((byte, index) => byte === [102, 116, 121, 112][index]) &&
          length >= 16 &&
          length <= item.size
        ) {
          if (epoch !== sessionIdentity.getSnapshot().epoch)
            throw new axios.CanceledError(
              "Identity changed; stale response discarded.",
            );
          return response;
        }
      }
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
        !videoPreview &&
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
            inlineIssue,
          );
        }
        if (epoch !== sessionIdentity.getSnapshot().epoch)
          throw new axios.CanceledError(
            "Identity changed; stale response discarded.",
          );
        if ((value as { code?: unknown })?.code === 401)
          sessionIdentity.unauthorized(epoch);
        if (isInteractiveBusy(response.config.url, response.status, value))
          throw new InteractiveBusy();
        envelope(value, inlineIssue); // throws the exact English business warning when code != 0
      }
      throw notify(
        new QueueRequestError("Invalid preview response.", "error"),
        inlineIssue,
      );
    }
    if (epoch !== sessionIdentity.getSnapshot().epoch)
      throw new axios.CanceledError(
        "Identity changed; stale response discarded.",
      );
    if (isInteractiveBusy(response.config.url, response.status, response.data))
      throw new InteractiveBusy();
    const data = envelope(response.data, inlineIssue);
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
    if (response.config.url === "access/context") {
      responseIdentity(response);
      setRuntimeTransportLimits(
        (data as { runtimeLimits?: RuntimeTransportLimits })?.runtimeLimits,
      );
      setInteractiveRetryBaseSeconds(
        (data as { mediaLimits?: { interactiveRetryBaseSeconds?: unknown } })
          ?.mediaLimits?.interactiveRetryBaseSeconds,
      );
    }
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
      axios.isAxiosError(cause) &&
        (cause.config as InlineConfig | undefined)?.workshopInlineIssue ===
          true,
    );
  },
);

export type RequestOptions = {
  signal?: AbortSignal;
  timeout?: number;
  teamId?: string;
  expectedTeamId?: string;
  responseType?: "blob";
  /** A feature with its own live inline alert opts out of duplicate global toasts. */
  inlineIssue?: boolean;
};
// The separate, authenticated demo document may install an in-memory transport.
// The production document can never activate it, and unsupported demo calls must
// fail closed instead of falling through to a real generation or storage API.
type DemoTransport = (
  route: string,
  data: unknown,
  options: RequestOptions,
) => Promise<unknown>;
let demoTransport: DemoTransport | undefined;
const isDemoDocument = () =>
  typeof window !== "undefined" &&
  window.location?.pathname ===
    import.meta.env?.BASE_URL + "workshop-live-demo.html";
export function installWorkshopDemoTransport(transport: DemoTransport) {
  if (!isDemoDocument() || demoTransport)
    throw Error("Demo transport unavailable.");
  demoTransport = transport;
}
/** Only the documented same-origin routes are accepted; upstream execution is never browser-callable. */
export async function postWorkshop<T>(
  route: string,
  data: unknown,
  options: RequestOptions = {},
): Promise<T> {
  const isImage = imageRouteSet.has(route);
  if (!isImage && !platformRouteSet.has(route))
    throw notify(new QueueRequestError("Unsupported API route.", "error"));
  if (isDemoDocument()) {
    options.signal?.throwIfAborted();
    if (demoTransport) return (await demoTransport(route, data, options)) as T;
    if (route !== "access/context") throw Error("Demo transport unavailable.");
  }
  const transportTimeout = governedTransportTimeout(route, data);
  if (transportTimeout === null)
    throw notify(
      new QueueRequestError(
        "Runtime timing policy is unavailable or invalid.",
        "warning",
        503,
      ),
    );
  const config: InlineConfig = {
    workshopInlineIssue: options.inlineIssue,
    baseURL: isImage ? imageBase : platformBase,
    signal: options.signal,
    timeout: transportTimeout ?? options.timeout,
    responseType: route === "video/propagate" ? "blob" : options.responseType,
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
  // Bound the in-browser download in addition to the provider's server-side
  // cap and the final Blob check. An over-limit response is not BUSY.
  const responseByteLimit =
    route === "video/preview"
      ? MAX_VIDEO_PREVIEW_BYTES
      : route === "video/propagate"
        ? MAX_VIDEO_PROPAGATE_BYTES
        : undefined;
  const previewLimit = responseByteLimit ? new AbortController() : undefined;
  if (previewLimit && responseByteLimit) {
    config.signal = options.signal
      ? AbortSignal.any([options.signal, previewLimit.signal])
      : previewLimit.signal;
    config.onDownloadProgress = ({ loaded, total }) => {
      if (loaded > responseByteLimit || (total ?? 0) > responseByteLimit)
        previewLimit.abort();
    };
  }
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
    if (previewLimit?.signal.aborted && !options.signal?.aborted) {
      assertCurrent();
      throw notify(
        new QueueRequestError(
          route === "video/propagate"
            ? "Invalid tracked frames."
            : "Invalid preview response.",
          "error",
        ),
      );
    }
    if (!(error instanceof InteractiveBusy)) throw error;
    options.signal?.throwIfAborted();
    assertCurrent();
    throw notify(
      new QueueRequestError("IMAGE2CAD_BUSY_EXHAUSTED", "warning", 429),
      options.inlineIssue,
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
