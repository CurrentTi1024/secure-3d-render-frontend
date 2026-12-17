export async function request(path: string, body?: unknown) {
  const form = body instanceof FormData;
  const res = await fetch("/api/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      "X-Workshop": "1",
      ...(!form && body ? { "Content-Type": "application/json" } : {}),
    },
    body: form ? body : body ? JSON.stringify(body) : undefined,
  });
  const result = await res.json().catch(() => null);
  if (!res.ok || result?.code !== 0 || !("data" in result)) {
    throw Error(result?.message || (res.ok ? "Invalid API response." : "Request failed (HTTP " + res.status + ")."));
  }
  return result.data;
}
