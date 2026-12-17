export async function request<T = unknown>(
  path: string,
  body?: unknown,
): Promise<T> {
  const form = body instanceof FormData;
  const res = await fetch("/api/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      "X-Workshop": "1",
      ...(!form && body ? { "Content-Type": "application/json" } : {}),
    },
    body: form ? body : body ? JSON.stringify(body) : undefined,
  });
  const result: unknown = await res.json().catch(() => null);
  if (!result || typeof result !== "object" || !("code" in result))
    throw Error("Invalid API response (HTTP " + res.status + ").");
  if (!res.ok || result?.code !== 0 || !("data" in result)) {
    throw Error(
      ("message" in result &&
        typeof result.message === "string" &&
        result.message) ||
        (res.ok
          ? "Invalid API response."
          : "Request failed (HTTP " + res.status + ")."),
    );
  }
  return result.data as T;
}
