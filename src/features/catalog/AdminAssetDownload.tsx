import { useEffect, useRef, useState } from "react";
import { Download } from "lucide-react";
import { postWorkshop, QueueRequestError } from "../../shared/stage-http";
import { schemaCopy } from "../../i18n/workbench-schema";
import type { AssetSummary } from "../../shared/request";
import { QueueIssue } from "../generation/QueuePreview";
/** Only present for a verified admin. The server rechecks authority and revision. */
export function AdminAssetDownload({
  asset,
  source,
  teamId,
  expectedTeamId,
}: {
  asset: AssetSummary;
  source: "workspace" | "library";
  teamId?: string;
  expectedTeamId?: string;
}) {
  const current = useRef<AbortController>();
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState<QueueRequestError>();
  useEffect(
    () => () => current.current?.abort(),
    [asset.id, asset.revision, teamId, expectedTeamId],
  );
  async function download() {
    if (current.current) return;
    const controller = new AbortController();
    current.current = controller;
    setBusy(true);
    setIssue(undefined);
    try {
      const blob = await postWorkshop<Blob>(
        "asset/download",
        {
          assetId: asset.id,
          source,
          expectedRevision: asset.revision,
        },
        {
          teamId,
          expectedTeamId,
          signal: controller.signal,
          timeout: 240_000,
          responseType: "blob",
        },
      );
      if (controller.signal.aborted) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download =
        "asset-" + asset.id.replace(/[^A-Za-z0-9_-]/g, "_") + ".zip";
      document.body.append(link);
      link.click();
      link.remove();
      // Revoke after the browser has consumed the click.
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      if (!controller.signal.aborted)
        setIssue(
          error instanceof QueueRequestError
            ? error
            : new QueueRequestError("Download failed.", "error"),
        );
    } finally {
      if (current.current === controller) {
        current.current = undefined;
        if (!controller.signal.aborted) setBusy(false);
      }
    }
  }
  return (
    <div className="stage-admin-download">
      <button type="button" disabled={busy} onClick={() => void download()}>
        <Download size={16} aria-hidden="true" />
        {schemaCopy("download")}
      </button>
      <QueueIssue issue={issue} />
    </div>
  );
}
