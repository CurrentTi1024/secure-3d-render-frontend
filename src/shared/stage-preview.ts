import axios from "axios";
import { QueueRequestError, stageHttp } from "./stage-http";

export function binaryStagePreview(
  module: "generation" | "robot-library" | "assets" | "assemblies",
) {
  const previewClient = axios.create(stageHttp(module).defaults);
  return async function previewImage(
    assetId: string,
    view: "front" | "back" | "left" | "right" | "top" | "bottom",
    teamId: string | undefined,
    signal: AbortSignal,
  ): Promise<Blob> {
    try {
      const response = await previewClient.post<Blob>(
        module === "assets"
          ? "import-preview"
          : module === "assemblies"
            ? "saved-preview"
            : "preview",
        { assetId, view },
        {
          params: teamId === undefined ? undefined : { teamId },
          responseType: "blob",
          signal,
        },
      );
      const blob = response.data;
      if (
        (blob.type === "image/png" || blob.type === "image/jpeg") &&
        blob.size > 0
      )
        return blob;
      if (blob.type.startsWith("application/json") && blob.size <= 65536) {
        const body = await blob.text();
        let envelope;
        try {
          envelope = JSON.parse(body);
        } catch {}
        if (
          envelope &&
          Number.isSafeInteger(envelope.code) &&
          envelope.code !== 0 &&
          typeof envelope.message === "string" &&
          Object.hasOwn(envelope, "data")
        )
          throw new QueueRequestError(envelope.message, "warning");
      }
      throw new QueueRequestError("Invalid preview response.", "error");
    } catch (cause) {
      if (axios.isCancel(cause) || cause instanceof QueueRequestError)
        throw cause;
      throw new QueueRequestError(
        cause instanceof Error ? cause.message : "Request failed.",
        "error",
      );
    }
  };
}
