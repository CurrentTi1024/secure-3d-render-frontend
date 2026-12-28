// Only these four provider operations are safe to retry on an explicit
// no-work-admitted BUSY. Never infer BUSY from a status range or message fragment.
const busyRoutes = new Set([
  "image/segment",
  "video/segment",
  "video/propagate",
  "video/preview",
]);
export const interactiveBusyRoute = (route: unknown): boolean =>
  typeof route === "string" && busyRoutes.has(route);

export function isInteractiveBusy(
  route: unknown,
  status: number,
  data: unknown,
): boolean {
  if (
    !interactiveBusyRoute(route) ||
    status !== 200 ||
    !data ||
    typeof data !== "object"
  )
    return false;
  const value = data as Record<string, unknown>;
  return (
    !Array.isArray(data) &&
    Object.keys(value).length === 3 &&
    Object.hasOwn(value, "code") &&
    Object.hasOwn(value, "message") &&
    Object.hasOwn(value, "data") &&
    value.code === 429 &&
    value.message === "Image2CAD busy." &&
    value.data === null
  );
}

/** Internal marker; intermediate provider BUSY responses do not dispatch toasts. */
export class InteractiveBusy extends Error {
  constructor() {
    super("Image2CAD busy.");
  }
}

export function waitForBusyRetry(
  ms: number,
  signal?: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const complete = () => {
      signal?.removeEventListener("abort", cancel);
      resolve();
    };
    const cancel = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
      reject(signal?.reason);
    };
    const timer = setTimeout(complete, ms);
    signal?.addEventListener("abort", cancel, { once: true });
    if (signal?.aborted) cancel();
  });
}

export async function retryInteractiveBusy<T>(
  attempt: () => Promise<T>,
  {
    signal,
    assertCurrent = () => {},
    wait = waitForBusyRetry,
    random = Math.random,
  }: {
    signal?: AbortSignal;
    assertCurrent?: () => void;
    wait?: (ms: number, signal?: AbortSignal) => Promise<void>;
    random?: () => number;
  } = {},
): Promise<T> {
  for (let index = 0; ; index++) {
    signal?.throwIfAborted();
    assertCurrent();
    try {
      const result = await attempt();
      signal?.throwIfAborted();
      assertCurrent();
      return result;
    } catch (error) {
      if (!(error instanceof InteractiveBusy)) throw error;
      signal?.throwIfAborted();
      assertCurrent();
      if (index === 3) throw error;
      await wait(1_000 * 2 ** index + Math.floor(random() * 251), signal);
    }
  }
}

/** Freeze the semantic request once, including the original multipart fields
 * and File bytes, so retries cannot accidentally submit a newer annotation. */
export function snapshotInteractiveBody(data: unknown): unknown {
  if (data instanceof FormData) {
    const snapshot = new FormData();
    data.forEach((value, key) => snapshot.append(key, value));
    return snapshot;
  }
  return structuredClone(data);
}
