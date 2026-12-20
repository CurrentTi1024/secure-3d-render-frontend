const FRAME_TIMEOUT_MS = 15_000;
const API_TIMEOUT_MS = 65_000;

export class WorkshopApiError extends Error {
  readonly code: number;
  constructor(message: string, code: number) {
    super(message);
    this.name = "WorkshopApiError";
    this.code = code;
  }
}

export async function request<T = unknown>(
  path: string,
  body?: unknown,
  options?: { signal?: AbortSignal },
): Promise<T> {
  const form = body instanceof FormData;
  const controller = new AbortController();
  const abort = () => controller.abort(options?.signal?.reason);
  if (options?.signal?.aborted) abort();
  else options?.signal?.addEventListener("abort", abort, { once: true });
  const deadline = path === "drafts/frame" ? FRAME_TIMEOUT_MS : API_TIMEOUT_MS;
  const timer = setTimeout(() => controller.abort(), deadline);
  try {
    const res = await fetch("/api/" + path, {
      method: body ? "POST" : "GET",
      headers: {
        "X-Workshop": "1",
        ...(!form && body ? { "Content-Type": "application/json" } : {}),
      },
      body: form ? body : body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const result: unknown = await res.json().catch((error: unknown) => {
      if (controller.signal.aborted) throw error;
      return null;
    });
    if (!result || typeof result !== "object" || !("code" in result))
      throw Error("Invalid API response (HTTP " + res.status + ").");
    if (!res.ok || result.code !== 0 || !("data" in result)) {
      throw new WorkshopApiError(
        ("message" in result &&
          typeof result.message === "string" &&
          result.message) ||
          (res.ok
            ? "Invalid API response."
            : "Request failed (HTTP " + res.status + ")."),
        typeof result.code === "number" && result.code !== 0
          ? result.code
          : res.status,
      );
    }
    return result.data as T;
  } catch (error) {
    if (controller.signal.aborted)
      throw Error("请求超时，请重试。", { cause: error });
    throw error;
  } finally {
    clearTimeout(timer);
    options?.signal?.removeEventListener("abort", abort);
  }
}
