import axios from "axios";

export class QueueRequestError extends Error {
  constructor(
    message: string,
    readonly severity: "error" | "warning",
  ) {
    super(message);
    this.name = "QueueRequestError";
  }
}
export function stageHttp(
  module:
    | "generation"
    | "assets"
    | "common-config"
    | "robot-library"
    | "robot-library-admin"
    | "assemblies",
) {
  const client = axios.create({
    baseURL: "/api/" + module + "/v1/",
    headers: { "X-Workshop": "1" },
    timeout: 15000,
    validateStatus: (status) => status === 200,
  });
  client.interceptors.response.use(
    (response) => {
      const envelope = response.data;
      if (
        !envelope ||
        typeof envelope !== "object" ||
        !Number.isSafeInteger(envelope.code) ||
        typeof envelope.message !== "string" ||
        !Object.hasOwn(envelope, "data")
      ) {
        throw new QueueRequestError("Invalid API response.", "error");
      }
      if (envelope.code !== 0)
        throw new QueueRequestError(envelope.message, "warning");
      return { ...response, data: envelope.data };
    },
    (cause: unknown) => {
      if (axios.isCancel(cause)) throw cause;
      throw new QueueRequestError(
        cause instanceof Error ? cause.message : "Request failed.",
        "error",
      );
    },
  );
  return client;
}
