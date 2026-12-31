import { MediaEnlarge } from "../../shared/MediaEnlarge";
import { RobotRunner } from "../../shared/RobotRunner";
import { randomRequestId } from "../../shared/browser-crypto";
import { useEffect, useRef, useState } from "react";
import { BoxSelect, Eye } from "lucide-react";
import { t } from "../../i18n/locale";
import { Modal } from "../../shared/components";
import { QueueRequestError, postWorkshop } from "../../shared/stage-http";
import { QueueIssue } from "../generation/QueuePreview";
import { orthographicViews } from "../../shared/workshop-flow";
import {
  cutApplied,
  cutReceipt,
  cutSource,
  type CutReceipt,
  type CutSource,
  type CutView,
  type CutPreviewView,
} from "./surface-cut";
import { validSelection, type CutSelection } from "./surface-cut-selection";
import { CutRegionPicker } from "./CutRegionPicker";
import { GuidedButton } from "../../shared/GuidedButton";
import { editorGuidance as guidance } from "../../i18n/editor-guidance";
import "./surface-cut.css";

const displayMm = (n: number) => String(Number(n.toFixed(2)));
const reviewLabel = (angle: CutPreviewView) =>
  angle === "iso"
    ? "ISO"
    : t(orthographicViews.find(([id]) => id === angle)![1]);
const localIssue = () =>
  new QueueRequestError("Invalid preview response.", "error");
async function decodePng(value: string) {
  const image = new Image();
  image.src = "data:image/png;base64," + value;
  await image.decode();
  if (image.naturalWidth !== 1000 || image.naturalHeight !== 700)
    throw localIssue();
}

export function SurfaceCutDialog({
  assetId,
  revision,
  teamId,
  expectedTeamId,
  name,
  close,
  onSaved,
  onBusy,
}: {
  assetId: string;
  revision: number;
  teamId?: string;
  expectedTeamId?: string;
  name: string;
  close: () => void;
  onSaved: () => void;
  onBusy: (busy: boolean) => void;
}) {
  const [view, setView] = useState<CutView>("front");
  const [reviewView, setReviewView] = useState<CutPreviewView>("iso");
  const [source, setSource] = useState<CutSource>();
  const [sourceLoading, setSourceLoading] = useState(true);
  const [sourceIssue, setSourceIssue] = useState<QueueRequestError>();
  const [reload, setReload] = useState(0);
  const [selection, setSelection] = useState<CutSelection>();
  const [depth, setDepth] = useState(0.1);
  const [through, setThrough] = useState(false);
  const [depthText, setDepthText] = useState("0.1");
  const [depthError, setDepthError] = useState(false);
  const shallowDepth = useRef(25);
  const [editing, setEditing] = useState(false);
  const editingRef = useRef(false);
  const [showBefore, setShowBefore] = useState(false);
  const [previewed, setPreviewed] = useState<{
    receipt: CutReceipt;
    recipe: string;
  }>();
  const reviewCache = useRef(
    new Map<CutPreviewView, { receipt: CutReceipt; recipe: string }>(),
  );
  const [imageReady, setImageReady] = useState(false);
  const [status, setStatus] = useState<
    "idle" | "preview" | "apply" | "uncertain"
  >("idle");
  const [issue, setIssue] = useState<QueueRequestError>();
  const [now, setNow] = useState(Date.now);
  const controller = useRef<AbortController>();
  const intent = useRef<CutReceipt>();
  const resultPanel = useRef<HTMLElement>(null);
  const inFlight = useRef(false);

  // The raster and projection must belong to the active asset, revision and view.
  const activeSource =
    source?.assetId === assetId &&
    source.revision === revision &&
    source.view === view
      ? source
      : undefined;
  const requestOptions = { teamId, expectedTeamId, timeout: 65000 };
  const payload =
    activeSource &&
    validSelection(selection) &&
    Number.isFinite(depth) &&
    depth >= 0.1 &&
    depth <= activeSource.depthMaxMm &&
    (!through || depth === activeSource.depthMaxMm)
      ? {
          assetId,
          expectedRevision: revision,
          selectionView: view,
          projectionId: activeSource.projectionId,
          selection,
          depthMm: depth,
          through,
        }
      : undefined;
  // Review cameras do not change the actual cut recipe. Bind cached pairs to
  // the exact geometry, asset revision and workspace, never to a prior edit.
  const recipe = payload
    ? JSON.stringify({ ...payload, teamId, expectedTeamId })
    : undefined;
  const displayed =
    !editing && previewed?.recipe === recipe ? previewed?.receipt : undefined;
  // During an angle request the previous pair remains visible and labelled,
  // but only a current-angle receipt may authorize Apply.
  const receipt = displayed?.view === reviewView ? displayed : undefined;
  const expired = !!receipt && Date.parse(receipt.expiresAt) <= now;
  const busy = status === "preview" || status === "apply";
  const uncertain = status === "uncertain";

  useEffect(() => {
    const ctrl = new AbortController();
    setSource(undefined);
    setSourceIssue(undefined);
    setSourceLoading(true);
    void postWorkshop<unknown>(
      "editor/surface-cut-source",
      { assetId, expectedRevision: revision, view },
      { teamId, expectedTeamId, signal: ctrl.signal, timeout: 65000 },
    )
      .then(async (value) => {
        const checked = cutSource(value, assetId, revision, view);
        if (!checked) throw localIssue();
        await decodePng(checked.imagePng);
        if (ctrl.signal.aborted) return;
        const initial = Math.min(25, checked.depthMaxMm);
        shallowDepth.current = initial;
        setDepth(initial);
        setDepthText(displayMm(initial));
        setThrough(initial === checked.depthMaxMm);
        setDepthError(false);
        setSource(checked);
      })
      .catch((error) => {
        if (!ctrl.signal.aborted)
          setSourceIssue(
            error instanceof QueueRequestError ? error : localIssue(),
          );
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setSourceLoading(false);
      });
    return () => ctrl.abort();
  }, [assetId, revision, view, teamId, expectedTeamId, reload]);

  useEffect(() => {
    if (!receipt) return;
    let active = true;
    void Promise.all(
      [receipt.sourcePreviewPng, receipt.previewPng].map(decodePng),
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
          setIssue(localIssue());
        }
      });
    return () => {
      active = false;
    };
  }, [receipt]);
  useEffect(() => {
    if (!receipt) return;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [receipt]);
  useEffect(() => () => controller.current?.abort(), []);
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
    reviewCache.current.clear();
    intent.current = undefined;
    setPreviewed(undefined);
    setImageReady(false);
    setShowBefore(false);
    setIssue(undefined);
  }
  function edit(active: boolean) {
    editingRef.current = active;
    setEditing(active);
    if (active) setImageReady(false);
  }
  function choose(next?: CutSelection) {
    if (inFlight.current || uncertain) return;
    if (JSON.stringify(next) !== JSON.stringify(selection)) {
      setSelection(next);
      clearDisplay();
    }
  }
  function changeView(next: CutView) {
    if (inFlight.current || uncertain || next === view) return;
    setSource(undefined);
    setSelection(undefined);
    edit(false);
    clearDisplay();
    setView(next);
  }
  function changeDepth(next: number, exactThrough = false) {
    if (inFlight.current || uncertain || !activeSource) return;
    const max = activeSource.depthMaxMm;
    if (exactThrough) next = max;
    if (!Number.isFinite(next) || next < 0.1 || next > max) return;
    const full = exactThrough || next === max;
    if (!full) shallowDepth.current = next;
    if (next !== depth || full !== through) clearDisplay();
    setDepth(next);
    setThrough(full);
    setDepthText(displayMm(next));
    setDepthError(false);
  }
  function toggleThrough() {
    if (!activeSource || inFlight.current || uncertain) return;
    if (!through) changeDepth(activeSource.depthMaxMm, true);
    else if (activeSource.depthMaxMm > 0.1)
      changeDepth(
        Math.max(
          0.1,
          Math.min(shallowDepth.current, activeSource.depthMaxMm - 0.1),
        ),
      );
  }
  function changeDepthText() {
    if (inFlight.current || uncertain || !activeSource) {
      edit(false);
      return;
    }
    const value = depthText.trim() === "" ? NaN : Number(depthText);
    if (
      !Number.isFinite(value) ||
      value < 0.1 ||
      value > activeSource.depthMaxMm
    ) {
      setDepthError(true);
      setDepthText(displayMm(depth));
    } else if (depthText !== displayMm(depth)) changeDepth(value);
    edit(false);
  }
  function finish() {
    controller.current = undefined;
    inFlight.current = false;
    onBusy(false);
    setStatus("idle");
  }
  function changeReviewView(next: CutPreviewView) {
    if (inFlight.current || uncertain || next === reviewView) return;
    setReviewView(next);
    if (!displayed || !recipe || editingRef.current) return;
    const cached = reviewCache.current.get(next);
    if (
      cached?.recipe === recipe &&
      Date.parse(cached.receipt.expiresAt) > Date.now()
    ) {
      intent.current = cached.receipt;
      setPreviewed(cached);
      setImageReady(true);
      setIssue(undefined);
      setNow(Date.now());
      return;
    }
    void preview(next);
  }
  async function preview(nextView: CutPreviewView = reviewView) {
    if (
      !payload ||
      !recipe ||
      inFlight.current ||
      editingRef.current ||
      uncertain
    )
      return;
    inFlight.current = true;
    const ctrl = new AbortController();
    controller.current = ctrl;
    onBusy(true);
    setStatus("preview");
    setIssue(undefined);
    try {
      const value = await postWorkshop<unknown>(
        "editor/surface-cut-preview",
        { ...payload, view: nextView },
        { ...requestOptions, signal: ctrl.signal },
      );
      if (ctrl.signal.aborted) return;
      const next = cutReceipt(value, assetId, revision, nextView);
      if (!next) throw localIssue();
      // Decode both frames before switching either one; never mix angles.
      await Promise.all(
        [next.sourcePreviewPng, next.previewPng].map(decodePng),
      );
      if (ctrl.signal.aborted) return;
      const pair = { receipt: next, recipe };
      reviewCache.current.set(nextView, pair);
      intent.current = next;
      setPreviewed(pair);
      setImageReady(true);
      setNow(Date.now());
    } catch (error) {
      if (!ctrl.signal.aborted) {
        issueFor(error);
        // Keep the last successful pair if rendering this angle failed.
        if (displayed) setReviewView(displayed.view);
      }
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
      !payload ||
      inFlight.current ||
      editingRef.current ||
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
      // A lost storage response can mean the write committed: don't retry or assume old revision.
      issueFor(error);
      setStatus("uncertain");
      controller.current = undefined;
      inFlight.current = false;
      onBusy(false);
    }
  }
  function requestClose() {
    if (status === "apply") return;
    if (uncertain) {
      onSaved();
      return;
    }
    if (status === "preview") {
      controller.current?.abort();
      onBusy(false);
      close();
      return; // Aborted stateless previews create no persisted draft.
    }
    if (inFlight.current) return;
    // No server draft exists: closing just drops the signed recipe.
    intent.current = undefined;
    close();
  }

  const blockedReason = uncertain
    ? t("儲存結果未能確認，請重新開啟模型。")
    : status === "apply"
      ? t("儲存") + " · " + t("載入中…")
      : status === "preview"
        ? t("預覽") + " · " + t("載入中…")
        : undefined;
  const previewReason =
    blockedReason ||
    (editing
      ? guidance("cutEdit")
      : !payload
        ? t("設定範圍後，即可預覽裁切結果。")
        : receipt && !expired && !issue
          ? guidance("cutReview")
          : undefined);
  const applyReason =
    blockedReason ||
    (editing
      ? guidance("cutEdit")
      : expired
        ? t("預覽已過期，請重新預覽。")
        : !receipt || !imageReady || showBefore
          ? guidance("cutReview")
          : undefined);
  return (
    <Modal
      className="surface-cut-modal"
      title={t("移除表面")}
      close={requestClose}
      closeDisabled={status === "apply"}
      closeDisabledReason={blockedReason}
    >
      <p className="surface-cut-subtitle">{name}</p>
      <p className="surface-cut-summary">
        {t("僅移除裁切範圍內的表面，不會填補切口或挖空實體。")}
      </p>
      {blockedReason && (
        <p className="surface-cut-summary" role="status">
          {blockedReason}
        </p>
      )}
      <QueueIssue issue={issue ?? sourceIssue} />
      <div className="surface-cut-grid">
        <div className="surface-cut-fields">
          <h3>
            <span className="surface-cut-step">1</span>
            {t("選取裁切區域")}
          </h3>
          <fieldset
            disabled={busy || uncertain}
            title={blockedReason}
            className="surface-cut-views"
          >
            <legend>{t("裁切方向")}</legend>
            <div>
              {orthographicViews.map(([id, label]) => (
                <button
                  type="button"
                  key={id}
                  data-testid={"cut-view-" + id}
                  aria-pressed={view === id}
                  onClick={() => changeView(id)}
                >
                  {t(label)}
                </button>
              ))}
            </div>
          </fieldset>
          {activeSource ? (
            <>
              <CutRegionPicker
                key={activeSource.projectionId}
                source={activeSource}
                selected={selection}
                disabled={busy || uncertain}
                disabledReason={blockedReason}
                choose={choose}
                onEditing={edit}
              />
              <fieldset
                disabled={busy || uncertain}
                className="surface-cut-depth"
                title={blockedReason}
              >
                <legend>{t("裁切深度")}</legend>
                <div className="surface-cut-depth-top">
                  <output dir="ltr">{displayMm(depth)} mm</output>
                  <GuidedButton
                    type="button"
                    data-testid="cut-through"
                    aria-pressed={through}
                    disabled={activeSource.depthMaxMm <= 0.1}
                    reason={
                      t("裁切深度") +
                      " = " +
                      displayMm(activeSource.depthMaxMm) +
                      " mm · " +
                      t("貫穿")
                    }
                    onClick={toggleThrough}
                  >
                    {t("貫穿")}
                  </GuidedButton>
                </div>
                <div className="surface-cut-depth-row">
                  <small>{t("淺")}</small>
                  <input
                    type="range"
                    data-testid="cut-depth"
                    aria-label={t("裁切深度")}
                    min={0.1}
                    max={activeSource.depthMaxMm}
                    step="any"
                    value={depth}
                    onChange={(e) => {
                      const v = Number(e.target.value),
                        max = activeSource.depthMaxMm;
                      changeDepth(
                        v >= max
                          ? max
                          : Math.min(
                              max,
                              Math.max(0.1, Math.round(v * 10) / 10),
                            ),
                      );
                    }}
                  />
                  <small>{t("貫穿")}</small>
                  <svg viewBox="0 0 100 24" aria-hidden="true">
                    <rect
                      x="2"
                      y="4"
                      width="96"
                      height="16"
                      rx="4"
                      fill="#e0e8f2"
                      stroke="#a5b5c8"
                    />
                    <rect
                      x="2"
                      y="4"
                      width={Math.max(
                        1,
                        (96 * depth) / activeSource.depthMaxMm,
                      )}
                      height="16"
                      rx="3"
                      fill="#5c98ed"
                    />
                    <path d="M 2 1 V 23" stroke="#336db8" strokeWidth="2" />
                  </svg>
                </div>
                <details className="surface-cut-depth-precision">
                  <summary>{t("精確深度（選用）")}</summary>
                  <label>
                    {t("裁切深度")} · mm
                    <input
                      type="number"
                      inputMode="decimal"
                      data-testid="cut-depth-mm"
                      aria-label={t("裁切深度") + " (mm)"}
                      min={0.1}
                      max={activeSource.depthMaxMm}
                      step="any"
                      value={depthText}
                      onFocus={() => edit(true)}
                      onChange={(e) => setDepthText(e.target.value)}
                      onBlur={changeDepthText}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.stopPropagation();
                          e.currentTarget.blur();
                        }
                      }}
                    />
                  </label>
                  {depthError && (
                    <span role="alert" className="surface-cut-validation">
                      {t("輸入的深度超出模型範圍。")}
                    </span>
                  )}
                </details>
              </fieldset>
            </>
          ) : (
            <div className="surface-cut-source-empty" role="status">
              {sourceLoading ? (
                <>
                  <RobotRunner />
                  <p>{t("載入中…")}</p>
                </>
              ) : (
                <>
                  <BoxSelect size={29} />
                  <p>{t("無法載入模型影像。")}</p>
                  <GuidedButton
                    type="button"
                    disabled={busy || uncertain}
                    reason={blockedReason}
                    onClick={() => setReload((n) => n + 1)}
                  >
                    {t("重新載入影像")}
                  </GuidedButton>
                </>
              )}
            </div>
          )}
        </div>
        <section
          ref={resultPanel}
          aria-label={t("裁切結果")}
          className="surface-cut-result"
        >
          <div className="surface-cut-result-header">
            <h3>
              <span className="surface-cut-step">2</span>
              {t("確認裁切結果")}
            </h3>
            <GuidedButton
              type="button"
              data-testid="cut-preview"
              className="surface-cut-preview-button"
              disabled={
                !payload ||
                editing ||
                busy ||
                uncertain ||
                (!!receipt && !expired && !issue)
              }
              reason={previewReason}
              onClick={() => void preview()}
            >
              {status === "preview" ? (
                <RobotRunner compact />
              ) : (
                <Eye size={17} />
              )}
              {t("預覽")}
            </GuidedButton>
          </div>
          <fieldset
            className="surface-cut-views surface-cut-review"
            disabled={busy || uncertain}
            title={blockedReason}
          >
            <legend>{t("檢視角度")}</legend>
            <div>
              {([["iso", "ISO"], ...orthographicViews] as const).map(
                ([id, label]) => (
                  <button
                    type="button"
                    key={id}
                    data-testid={"cut-review-" + id}
                    aria-pressed={reviewView === id}
                    onClick={() => changeReviewView(id)}
                  >
                    {label === "ISO" ? label : t(label)}
                  </button>
                ),
              )}
            </div>
          </fieldset>
          <div className="surface-cut-raster">
            {displayed ? (
              <>
                <div className="surface-cut-review-status">
                  <strong
                    data-testid="cut-displayed-view"
                    data-view={displayed.view}
                  >
                    {reviewLabel(displayed.view)}
                  </strong>
                  {status === "preview" && (
                    <span role="status">
                      {reviewLabel(reviewView)} · {t("載入中…")}
                    </span>
                  )}
                </div>
                <div className="media-inspectable">
                  <img
                    src={
                      "data:image/png;base64," +
                      (showBefore
                        ? displayed.sourcePreviewPng
                        : displayed.previewPng)
                    }
                    alt={showBefore ? t("裁切前") : t("裁切結果")}
                    draggable={false}
                    onError={() => {
                      setImageReady(false);
                      setIssue(localIssue());
                    }}
                  />
                  {imageReady && (
                    <MediaEnlarge
                      src={
                        "data:image/png;base64," +
                        (showBefore
                          ? displayed.sourcePreviewPng
                          : displayed.previewPng)
                      }
                      label={showBefore ? t("裁切前") : t("裁切結果")}
                    />
                  )}
                </div>
                <div
                  className="surface-cut-compare"
                  role="group"
                  aria-label={t("裁切結果")}
                >
                  <GuidedButton
                    type="button"
                    data-testid="cut-before"
                    aria-pressed={showBefore}
                    disabled={busy || uncertain}
                    reason={blockedReason}
                    onClick={() => setShowBefore(true)}
                  >
                    {t("裁切前")}
                  </GuidedButton>
                  <GuidedButton
                    type="button"
                    data-testid="cut-after"
                    aria-pressed={!showBefore}
                    disabled={busy || uncertain}
                    reason={blockedReason}
                    onClick={() => setShowBefore(false)}
                  >
                    {t("裁切後")}
                  </GuidedButton>
                </div>
                <div className="surface-cut-stats">
                  {t("模型面數")}
                  <b dir="ltr">
                    {displayed.sourceFaces.toLocaleString()} →{" "}
                    {displayed.resultFaces.toLocaleString()}
                  </b>
                </div>
                {expired && (
                  <p role="status">{t("預覽已過期，請重新預覽。")}</p>
                )}
              </>
            ) : (
              <div className="surface-cut-empty" role="status">
                {status === "preview" ? (
                  <RobotRunner />
                ) : (
                  <BoxSelect size={34} />
                )}
                <p>
                  {t(
                    status === "preview"
                      ? "載入中…"
                      : "設定範圍後，即可預覽裁切結果。",
                  )}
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
          <GuidedButton
            type="button"
            disabled={status === "apply"}
            reason={blockedReason}
            onClick={requestClose}
          >
            {t("取消")}
          </GuidedButton>
          <GuidedButton
            type="button"
            data-testid="cut-apply"
            className="primary"
            disabled={
              !receipt ||
              !imageReady ||
              showBefore ||
              expired ||
              busy ||
              editing
            }
            reason={applyReason}
            onClick={() => void apply()}
          >
            {status === "apply" && <RobotRunner compact />}
            {t("確認並儲存")}
          </GuidedButton>
        </footer>
      )}
    </Modal>
  );
}
