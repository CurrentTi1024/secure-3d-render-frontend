import { randomRequestId } from "../../shared/browser-crypto";
import { useEffect, useRef, useState } from "react";
import { BoxSelect, Eye, LoaderCircle } from "lucide-react";
import { t } from "../../i18n/locale";
import { Modal } from "../../shared/components";
import { QueueRequestError, postWorkshop } from "../../shared/stage-http";
import { QueueIssue } from "../generation/QueuePreview";
import { orthographicViews } from "../../shared/workshop-flow";
import {
  cutApplied,
  cutBox,
  cutReceipt,
  type CutBounds,
  type CutReceipt,
  type CutView,
  type CutPreviewView,
} from "./surface-cut";
import { CutRegionPicker } from "./CutRegionPicker";
import "./surface-cut.css";

export function SurfaceCutDialog({
  assetId,
  revision,
  teamId,
  expectedWorkspaceId,
  name,
  bounds,
  close,
  onSaved,
  onBusy,
}: {
  assetId: string;
  revision: number;
  teamId?: string;
  expectedWorkspaceId?: string;
  name: string;
  bounds: CutBounds;
  close: () => void;
  onSaved: () => void;
  onBusy: (busy: boolean) => void;
}) {
  // Never convert calibrated dimensions or screen pixels into authored GLB coordinates.
  const [min, setMin] = useState(["", "", ""]);
  const [max, setMax] = useState(["", "", ""]);
  const [view, setView] = useState<CutView>("front");
  const [reviewView, setReviewView] = useState<CutPreviewView>("iso");
  const [showBefore, setShowBefore] = useState(false);
  const [previewed, setPreviewed] = useState<{
    receipt: CutReceipt;
    recipe: string;
  }>();
  const [imageReady, setImageReady] = useState(false);
  const [status, setStatus] = useState<
    "idle" | "preview" | "apply" | "cancel" | "uncertain"
  >("idle");
  const [issue, setIssue] = useState<QueueRequestError>();
  const [now, setNow] = useState(Date.now);
  const controller = useRef<AbortController>();
  const intent = useRef<CutReceipt>();
  const resultPanel = useRef<HTMLElement>(null);
  const inFlight = useRef(false);
  const box = cutBox(min, max, bounds);
  // The API receipt binds the server recipe. A preview can only be shown or
  // applied while the controls still represent the exact requested recipe.
  const recipe = box
    ? JSON.stringify([box.min, box.max, reviewView])
    : undefined;
  const receipt = previewed?.recipe === recipe ? previewed?.receipt : undefined;
  const expired = !!receipt && Date.parse(receipt.expiresAt) <= now;
  const busy =
    status === "preview" || status === "apply" || status === "cancel";
  const uncertain = status === "uncertain";
  const requestOptions = { teamId, expectedWorkspaceId, timeout: 65000 };

  useEffect(() => {
    if (!receipt) return;
    let active = true;
    void Promise.all(
      [receipt.sourcePreviewPng, receipt.previewPng].map(async (value) => {
        const img = new Image();
        img.src = "data:image/png;base64," + value;
        await img.decode();
        if (img.naturalWidth !== 1000 || img.naturalHeight !== 700)
          throw Error("Invalid preview response.");
      }),
    )
      .then(() => {
        if (active) {
          setImageReady(true);
          if (window.matchMedia("(max-width:700px)").matches)
            resultPanel.current?.scrollIntoView({ block: "start" });
        }
      })
      .catch(() => {
        if (active) {
          setImageReady(false);
          setIssue(new QueueRequestError("Invalid preview response.", "error"));
        }
      });
    return () => {
      active = false;
    };
  }, [receipt]);
  useEffect(() => {
    if (!receipt) return;
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [receipt]);
  useEffect(
    () => () => {
      controller.current?.abort();
    },
    [],
  );

  useEffect(() => {
    if (status !== "apply") return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [status]);

  function issueFor(error: unknown) {
    setIssue(
      error instanceof QueueRequestError
        ? error
        : new QueueRequestError("Request failed.", "error"),
    );
  }
  function clearDisplay() {
    setPreviewed(undefined);
    setImageReady(false);
    setShowBefore(false);
    setIssue(undefined);
  }
  function changeField(kind: "min" | "max", index: number, value: string) {
    if (inFlight.current || uncertain) return;
    const update = (previous: string[]) =>
      previous.map((s, i) => (i === index ? value : s));
    (kind === "min" ? setMin : setMax)(update);
    clearDisplay();
  }
  async function release(signal?: AbortSignal) {
    const previous = intent.current;
    if (!previous) return;
    await postWorkshop(
      "editor/surface-cut-cancel",
      { assetId, expectedRevision: revision, previewId: previous.previewId },
      { ...requestOptions, signal },
    );
    if (intent.current === previous) intent.current = undefined;
  }
  function finish() {
    controller.current = undefined;
    inFlight.current = false;
    onBusy(false);
    setStatus("idle");
  }
  async function preview() {
    if (!box || !recipe || inFlight.current || uncertain) return;
    inFlight.current = true;
    const ctrl = new AbortController();
    controller.current = ctrl;
    onBusy(true);
    setStatus("preview");
    clearDisplay();
    try {
      // Do not leave an active prior intent when generating a new recipe.
      await release(ctrl.signal);
      const response = await postWorkshop<unknown>(
        "editor/surface-cut-preview",
        {
          assetId,
          expectedRevision: revision,
          cutterMinM: box.min,
          cutterMaxM: box.max,
          view: reviewView,
        },
        { ...requestOptions, signal: ctrl.signal },
      );
      if (ctrl.signal.aborted) return;
      const next = cutReceipt(response, assetId, revision, reviewView);
      if (!next)
        throw new QueueRequestError("Invalid preview response.", "error");
      intent.current = next;
      setPreviewed({ receipt: next, recipe });
      setNow(Date.now());
    } catch (error) {
      if (!ctrl.signal.aborted) issueFor(error);
    } finally {
      if (!ctrl.signal.aborted) finish();
    }
  }
  async function apply() {
    if (
      !receipt ||
      intent.current !== receipt ||
      !imageReady ||
      showBefore ||
      Date.parse(receipt.expiresAt) <= Date.now() ||
      !box ||
      inFlight.current ||
      uncertain
    )
      return;
    inFlight.current = true;
    const ctrl = new AbortController();
    controller.current = ctrl;
    onBusy(true);
    setStatus("apply");
    setIssue(undefined);
    try {
      const data = await postWorkshop<unknown>(
        "editor/surface-cut-apply",
        {
          assetId,
          expectedRevision: revision,
          previewId: receipt.previewId,
          requestId: randomRequestId(),
        },
        { ...requestOptions, signal: ctrl.signal },
      );
      if (ctrl.signal.aborted) return;
      if (!cutApplied(data, assetId, revision))
        throw new QueueRequestError("Invalid API response.", "error");
      intent.current = undefined;
      finish();
      onSaved();
    } catch (error) {
      if (ctrl.signal.aborted) return;
      // Lost response/timeout can mean the write committed. Do not resume stale editor or retry
      // with another id. Force reload from the authoritative asset catalogue.
      issueFor(error);
      setStatus("uncertain");
      controller.current = undefined;
      inFlight.current = false;
      onBusy(false);
    }
  }
  function requestClose() {
    if (status === "apply" || status === "cancel") return;
    if (uncertain) {
      onSaved();
      return;
    }
    if (status === "preview") {
      controller.current?.abort();
      onBusy(false);
      close();
      // The server-side TTL also bounds a preview that completed after the client aborted.
      return;
    }
    if (inFlight.current) return;
    if (!intent.current) {
      close();
      return;
    }
    inFlight.current = true;
    onBusy(true);
    setStatus("cancel");
    const ctrl = new AbortController();
    controller.current = ctrl;
    void release(ctrl.signal)
      .catch(() => {
        // Cancellation does not mutate an asset; server expiry is the final cleanup boundary.
      })
      .finally(() => {
        if (ctrl.signal.aborted) return;
        onBusy(false);
        close();
      });
  }

  return (
    <Modal
      className="surface-cut-modal"
      title={t("移除表面")}
      close={requestClose}
      closeDisabled={status === "apply" || status === "cancel"}
    >
      <p className="surface-cut-subtitle">{name}</p>
      <p className="surface-cut-summary">
        {t("僅移除裁切範圍內的表面，不會填補切口或挖空實體。")}
      </p>
      <QueueIssue issue={issue} />
      <div className="surface-cut-grid">
        <div className="surface-cut-fields">
          <fieldset disabled={busy || uncertain} className="surface-cut-views">
            <legend>{t("裁切方向")}</legend>
            <div>
              {orthographicViews.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={view === id}
                  onClick={() => {
                    if (!inFlight.current && !uncertain && view !== id) {
                      setView(id);
                    }
                  }}
                >
                  {t(label)}
                </button>
              ))}
            </div>
          </fieldset>
          <CutRegionPicker
            view={view}
            bounds={bounds}
            selected={box}
            disabled={busy || uncertain}
            choose={(value) => {
              if (inFlight.current || uncertain) return;
              setMin(value.min.map((n) => String(Number(n.toFixed(9)))));
              setMax(value.max.map((n) => String(Number(n.toFixed(9)))));
              clearDisplay();
            }}
          />
          <fieldset disabled={busy || uncertain}>
            <legend>{t("模型座標（公尺，Y 軸向上）")}</legend>
            <div className="surface-cut-coordinates">
              <span aria-hidden="true" />
              <strong>{t("最小值")}</strong>
              <strong>{t("最大值")}</strong>
              {(["X", "Y", "Z"] as const).map((axis, i) => (
                <div key={axis} className="surface-cut-axis">
                  <span>{axis}</span>
                  <input
                    type="number"
                    step="any"
                    min={-20}
                    max={20}
                    aria-label={axis + " " + t("最小值")}
                    value={min[i]}
                    onChange={(event) =>
                      changeField("min", i, event.target.value)
                    }
                    placeholder={String(Number(bounds.min[i].toFixed(6)))}
                  />
                  <input
                    type="number"
                    step="any"
                    min={-20}
                    max={20}
                    aria-label={axis + " " + t("最大值")}
                    value={max[i]}
                    onChange={(event) =>
                      changeField("max", i, event.target.value)
                    }
                    placeholder={String(Number(bounds.max[i].toFixed(6)))}
                  />
                </div>
              ))}
            </div>
            <div className="surface-cut-bounds">
              <small>{t("模型座標範圍")}</small>
              {(["X", "Y", "Z"] as const).map((axis, i) => (
                <span
                  dir="ltr"
                  key={axis}
                  title={bounds.min[i] + " ~ " + bounds.max[i] + " m"}
                >
                  {axis} {Number(bounds.min[i].toFixed(6))} ~{" "}
                  {Number(bounds.max[i].toFixed(6))} m
                </span>
              ))}
            </div>
            {!box && min.every(Boolean) && max.every(Boolean) && (
              <p role="alert" className="surface-cut-validation">
                {t("裁切範圍需與模型重疊，且不可覆蓋整個模型。")}
              </p>
            )}
          </fieldset>
          <button
            type="button"
            className="surface-cut-preview-button"
            disabled={!box || busy || uncertain}
            onClick={() => void preview()}
          >
            {status === "preview" ? (
              <LoaderCircle className="surface-cut-spinner" size={17} />
            ) : (
              <Eye size={17} />
            )}
            {t("預覽")}
          </button>
        </div>
        <section
          ref={resultPanel}
          aria-label={t("裁切結果")}
          className="surface-cut-result"
        >
          <fieldset
            className="surface-cut-views surface-cut-review"
            disabled={busy || uncertain}
          >
            <legend>{t("檢視角度")}</legend>
            <div>
              {([["iso", "ISO"], ...orthographicViews] as const).map(
                ([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={reviewView === id}
                    onClick={() => {
                      if (
                        !inFlight.current &&
                        !uncertain &&
                        reviewView !== id
                      ) {
                        setReviewView(id);
                        clearDisplay();
                      }
                    }}
                  >
                    {label === "ISO" ? label : t(label)}
                  </button>
                ),
              )}
            </div>
          </fieldset>
          <div className="surface-cut-raster">
            {receipt ? (
              <>
                <img
                  src={
                    "data:image/png;base64," +
                    (showBefore ? receipt.sourcePreviewPng : receipt.previewPng)
                  }
                  alt={showBefore ? t("裁切前") : t("裁切結果")}
                  onError={() => {
                    setImageReady(false);
                    setIssue(
                      new QueueRequestError(
                        "Invalid preview response.",
                        "error",
                      ),
                    );
                  }}
                />
                {receipt.sourcePreviewPng && (
                  <div
                    className="surface-cut-compare"
                    role="group"
                    aria-label={t("裁切結果")}
                  >
                    <button
                      type="button"
                      aria-pressed={showBefore}
                      disabled={busy || uncertain}
                      onClick={() => setShowBefore(true)}
                    >
                      {t("裁切前")}
                    </button>
                    <button
                      type="button"
                      aria-pressed={!showBefore}
                      disabled={busy || uncertain}
                      onClick={() => setShowBefore(false)}
                    >
                      {t("裁切後")}
                    </button>
                  </div>
                )}
                <div className="surface-cut-stats">
                  {t("模型面數")}{" "}
                  <b dir="ltr">
                    {receipt.sourceFaces.toLocaleString()} →{" "}
                    {receipt.resultFaces.toLocaleString()}
                  </b>
                </div>
                {expired && (
                  <p role="status">{t("預覽已過期，請重新預覽。")}</p>
                )}
              </>
            ) : (
              <div className="surface-cut-empty" role="status">
                {status === "preview" ? (
                  <LoaderCircle className="surface-cut-spinner" size={34} />
                ) : (
                  <BoxSelect size={34} />
                )}
                <p>
                  {status === "preview"
                    ? t("載入中…")
                    : t("設定範圍後，即可預覽裁切結果。")}
                </p>
              </div>
            )}
          </div>
        </section>
      </div>
      {uncertain ? (
        <footer className="surface-cut-footer">
          <p role="alert">{t("儲存結果未能確認，請重新開啟模型。")}</p>
          <button type="button" className="primary" onClick={onSaved}>
            {t("我的模型")}
          </button>
        </footer>
      ) : (
        <footer className="surface-cut-footer">
          <p>{t("結果將覆蓋此模型，無法復原。")}</p>
          <button
            type="button"
            disabled={status === "apply" || status === "cancel"}
            onClick={requestClose}
          >
            {t("取消")}
          </button>
          <button
            type="button"
            className="primary"
            disabled={!receipt || !imageReady || showBefore || expired || busy}
            onClick={() => void apply()}
          >
            {status === "apply" && (
              <LoaderCircle className="surface-cut-spinner" size={16} />
            )}
            {t("確認並儲存")}
          </button>
        </footer>
      )}
    </Modal>
  );
}
