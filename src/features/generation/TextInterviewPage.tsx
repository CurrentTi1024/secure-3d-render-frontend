import { useEffect, useRef, useState } from "react";
import { CheckCircle2, MessageCircle, Send } from "lucide-react";
import { locale, t } from "../../i18n/locale";
import { interviewMessages } from "../../i18n/prompt-interview";
import { ModelNameField } from "../../shared/ModelNameField";
import { workshopPath } from "../../shared/workshop-path";
import { issueCopy } from "../../shared/issue-copy";
import { randomRequestId } from "../../shared/browser-crypto";
import { QueueRequestError } from "../../shared/stage-http";
import { nameSuffix } from "./media";
import {
  queueClient,
  type PromptMessage,
  type PromptStage,
} from "./queue-client";
import { TEXT_PROMPT_LIMIT, validateTextPrompt } from "./text-prompt";
import { PromptQualityStatus } from "./PromptQualityStatus";
import { PromptFeedback, type ChoiceBlock } from "./PromptFeedback";
import "./prompt-interview.css";

type Props = {
  teamId?: string;
  expectedTeamId?: string;
  onSubmitted: () => void;
  intent?: "arm" | "tool";
  onBusy?: (busy: boolean) => void;
};
type Conversation = {
  id: string;
  name: string;
  original: string;
  messages: readonly PromptMessage[];
  stage?: PromptStage;
};
type Round = {
  conversationId: string;
  requestId: string;
  name: string;
  messages: readonly PromptMessage[];
  previousStage?: PromptStage;
};
const copy = interviewMessages[locale];
const MAX_MESSAGES = 129;
const isDuplicateName = (error: unknown) =>
  error instanceof QueueRequestError &&
  error.code === 409 &&
  error.message === "This model name is already in use in the workspace.";
function contentSize(messages: readonly PromptMessage[]) {
  return messages.reduce(
    (size, message) => size + Array.from(message.content).length,
    0,
  );
}
export function TextInterviewPage({
  teamId,
  expectedTeamId,
  onSubmitted,
  intent,
  onBusy,
}: Props) {
  const [name, setName] = useState("");
  const [nameIssue, setNameIssue] = useState("");
  const nameInput = useRef<HTMLInputElement>(null);
  const [prompt, setPrompt] = useState("");
  const [conversation, setConversation] = useState<Conversation>();
  const conversationRef = useRef<Conversation>();
  const [pending, setPending] = useState<Round>();
  const [nameRecovery, setNameRecovery] = useState(false);
  const active = useRef<AbortController>();
  // Only in-memory: once a confirmed reply passes, retry the identical create
  // after an uncertain response without rechecking or generating a new UUID.
  const approved = useRef<{
    round: Round;
    prompt: string;
    requestId: string;
  }>();
  const alive = useRef(true);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [draft, setDraft] = useState("");
  const [selected, setSelected] = useState<readonly string[]>([]);
  const [revising, setRevising] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const answerInput = useRef<HTMLTextAreaElement>(null);
  const feedbackHeading = useRef<HTMLDivElement>(null);
  const textPrompt = validateTextPrompt(prompt);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      active.current?.abort();
      active.current = undefined;
      onBusy?.(false);
    };
  }, [onBusy]);
  useEffect(() => {
    if ((!conversation || nameRecovery) && nameIssue && !busy)
      nameInput.current?.focus();
  }, [conversation, nameRecovery, busy, nameIssue]);
  useEffect(() => {
    if (revising) answerInput.current?.focus();
  }, [revising]);
  useEffect(() => {
    if (!busy && !pending && conversation?.stage)
      feedbackHeading.current?.focus({ preventScroll: true });
  }, [busy, pending, conversation?.messages.length, conversation?.stage]);
  function updateConversation(value?: Conversation) {
    conversationRef.current = value;
    setConversation(value);
  }
  function back() {
    // An in-flight final approval can already have created a job. Do not
    // offer a misleading local cancellation once Y was submitted.
    if (
      !nameRecovery &&
      (active.current || approved.current) &&
      pending?.previousStage === "confirm" &&
      pending.messages.at(-1)?.content === "y"
    )
      return;
    active.current?.abort();
    active.current = undefined;
    approved.current = undefined;
    setNameRecovery(false);
    setNameIssue("");
    updateConversation();
    setPending(undefined);
    setBusy(false);
    onBusy?.(false);
    setIssue("");
    setDraft("");
    setSelected([]);
    setRevising(false);
    setAccepted(false);
  }
  async function sendRound(round: Round) {
    if (active.current || conversationRef.current?.id !== round.conversationId)
      return;
    const c = new AbortController();
    active.current = c;
    setPending(round);
    setBusy(true);
    onBusy?.(true);
    setIssue("");
    const stillCurrent = () =>
      alive.current &&
      !c.signal.aborted &&
      active.current === c &&
      conversationRef.current?.id === round.conversationId;
    try {
      const client = queueClient(teamId, expectedTeamId);
      const priorApproval = approved.current;
      const result =
        priorApproval?.round === round
          ? {
              stage: "passed" as const,
              passed: true as const,
              feedback: "" as const,
            }
          : await client.checkPrompt(
              round.conversationId,
              round.requestId,
              round.name,
              round.messages,
              locale,
              c.signal,
            );
      if (!stillCurrent()) return;
      if (result.stage === "passed") {
        const summary = round.messages.at(-2);
        if (
          round.previousStage !== "confirm" ||
          round.messages.at(-1)?.content !== "y" ||
          summary?.role !== "assistant" ||
          validateTextPrompt(summary.content).issue
        )
          throw new QueueRequestError(
            "Invalid prompt quality receipt.",
            "error",
          );
        // The provider has no new prompt field; the exact confirmed assistant
        // feedback is the final description, as in the existing provider contract.
        approved.current =
          priorApproval?.round === round
            ? priorApproval
            : { round, prompt: summary.content, requestId: randomRequestId() };
        await client.submitText(
          approved.current.requestId,
          round.name,
          approved.current.prompt,
          c.signal,
        );
        if (!stillCurrent()) return;
        setPending(undefined);
        setAccepted(true);
        await new Promise((resolve) => setTimeout(resolve, 350));
        if (stillCurrent()) {
          onBusy?.(false);
          onSubmitted();
        }
        return;
      }
      const current = conversationRef.current!;
      updateConversation({
        ...current,
        stage: result.stage,
        messages: [
          ...round.messages,
          { role: "assistant", content: result.feedback },
        ],
      });
      setPending(undefined);
      setDraft("");
      setSelected([]);
      setRevising(false);
    } catch (error) {
      if (!stillCurrent()) return;
      if (isDuplicateName(error)) {
        // Keep the failed round, dialogue, exact final approved prompt and marks.
        // This is an authoritative duplicate rejection, not an uncertain create.
        setNameRecovery(true);
        setNameIssue(t("此名稱已存在，請輸入其他名稱。"));
      } else {
        setIssue(
          error instanceof QueueRequestError
            ? issueCopy(error)
            : error instanceof Error
              ? error.message
              : t("操作失敗，請重試。"),
        );
      }
    } finally {
      if (active.current === c) {
        active.current = undefined;
        if (alive.current) {
          setBusy(false);
          onBusy?.(false);
        }
      }
    }
  }
  function retryName() {
    const current = conversationRef.current;
    if (!current || !nameRecovery || !pending || active.current) return;
    let normalized: string;
    try {
      normalized = nameSuffix(name);
    } catch (error) {
      setNameIssue(
        error instanceof QueueRequestError
          ? issueCopy(error)
          : t("請填寫模型名稱。"),
      );
      nameInput.current?.focus();
      return;
    }
    const next = { ...pending, name: normalized, requestId: randomRequestId() };
    const prior = approved.current;
    if (prior?.round === pending)
      approved.current = {
        round: next,
        prompt: prior.prompt,
        requestId: randomRequestId(),
      };
    else approved.current = undefined;
    updateConversation({ ...current, name: normalized });
    setNameRecovery(false);
    setNameIssue("");
    void sendRound(next);
  }
  function start() {
    if (conversationRef.current || active.current) return;
    let normalized;
    try {
      normalized = nameSuffix(name);
    } catch (error) {
      setNameIssue(
        error instanceof QueueRequestError
          ? issueCopy(error)
          : t("請填寫模型名稱。"),
      );
      nameInput.current?.focus();
      return;
    }
    const validated = validateTextPrompt(prompt);
    if (validated.issue) return;
    const next: Conversation = {
      id: randomRequestId(),
      name: normalized,
      original: validated.value,
      messages: [],
    };
    setNameIssue("");
    updateConversation(next);
    void sendRound({
      conversationId: next.id,
      requestId: randomRequestId(),
      name: normalized,
      messages: [{ role: "user", content: validated.value }],
    });
  }
  const replyText = [...selected, draft.trim()].filter(Boolean).join("\n");
  const currentReply = revising ? "n\n" + draft.trim() : replyText;
  const replyValidation = validateTextPrompt(draft);
  // Empty draft is fine when an explicit option is selected; invalid controls are not.
  const replyIssue =
    draft.trim() ||
    (draft && replyValidation.issue !== "請先描述你想產生的模型。")
      ? replyValidation.issue
      : undefined;
  const remaining =
    TEXT_PROMPT_LIMIT - contentSize(conversation?.messages ?? []);
  const messageLimit = (conversation?.messages.length ?? 0) + 1 > MAX_MESSAGES;
  const exceeds = messageLimit || Array.from(currentReply).length > remaining;
  const canSend =
    !busy &&
    !pending &&
    !accepted &&
    (revising ? !!draft.trim() : !!replyText) &&
    !replyIssue &&
    !exceeds;

  function submitReply(value: string) {
    const current = conversationRef.current;
    if (!current || active.current || pending || !current.stage || accepted)
      return;
    const messages = [
      ...current.messages,
      { role: "user" as const, content: value },
    ];
    if (
      messages.length > MAX_MESSAGES ||
      contentSize(messages) > TEXT_PROMPT_LIMIT
    )
      return;
    void sendRound({
      conversationId: current.id,
      requestId: randomRequestId(),
      name: current.name,
      messages,
      previousStage: current.stage,
    });
  }
  const examplePrompt =
    intent === "arm"
      ? t(
          "產生一臺用于晶圓機臺上下料的六軸機械手臂，保留底座、各關節和末端安裝法蘭，末端預留夾爪接口。",
        )
      : intent === "tool"
        ? t(
            "設計 300 mm 晶圓用雙指邊緣夾爪。夾指只接觸晶圓外緣。保留圓形安裝法蘭，包絡寬度按 325 mm 校正。",
          )
        : t("做一個放晶圓的支架，底座約 300 mm 寬，四角預留安裝孔。");
  const choices = (block: ChoiceBlock) => (
    <div
      className="prompt-interview-choices"
      role="group"
      aria-label={copy[block.mode]}
    >
      <span className="prompt-choice-label">{copy[block.mode]}</span>
      {block.options.map((option) => {
        const checked = selected.includes(option);
        return (
          <button
            key={option}
            type="button"
            className={"prompt-option " + block.mode}
            aria-pressed={checked}
            onClick={() =>
              setSelected((previous) => {
                const next = previous.includes(option)
                  ? previous.filter((v) => v !== option)
                  : block.mode === "single"
                    ? [option]
                    : [...previous, option];
                return block.options.filter((v) => next.includes(v));
              })
            }
          >
            <span className="prompt-choice-indicator" aria-hidden="true">
              {checked && <CheckCircle2 size={16} />}
            </span>
            <span>{option}</span>
          </button>
        );
      })}
    </div>
  );
  const latest = conversation?.messages.at(-1)?.content ?? "";
  const history = pending
    ? pending.messages.slice(1)
    : (conversation?.messages.slice(1, -1) ?? []);
  const confirming = conversation?.stage === "confirm";
  const approving =
    pending?.previousStage === "confirm" &&
    pending.messages.at(-1)?.content === "y";
  const turn =
    conversation?.messages.filter((message) => message.role === "assistant")
      .length ?? 0;

  return (
    <div className="generation-page">
      <div className="workshop-page-head">
        <h1>{t("用文字做模型")}</h1>
        <p>{t("先寫用途和大概形狀。知道尺寸再填，不需要會寫專業提示詞。")}</p>
      </div>
      {!conversation ? (
        <fieldset className="generation-grid generation-text" disabled={busy}>
          <div className="generation-panel">
            <h2>{t("你想做什麼？")}</h2>
            <ModelNameField
              fieldClass="generation-field"
              prefix="SINGLE-"
              suffixLimit={128}
              value={name}
              onChange={(value) => {
                setName(value);
                setNameIssue("");
              }}
              inputRef={nameInput}
              aria-invalid={!!nameIssue}
              aria-describedby={nameIssue ? "generation-name-issue" : undefined}
              required
              placeholder={t("例如：晶圓機臺")}
            />
            {nameIssue && (
              <p
                id="generation-name-issue"
                className="model-name-error"
                role="alert"
              >
                {nameIssue}
              </p>
            )}
            <label className="generation-field">
              {t("描述")}
              <textarea
                aria-invalid={!!prompt && !!textPrompt.issue}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder={t("例如：做一個放晶圓的支架，底座約 300 mm 寬")}
              />
            </label>
            {prompt && textPrompt.issue && (
              <p role="alert">{t(textPrompt.issue)}</p>
            )}
            <button
              type="button"
              className="generation-link generation-fill"
              onClick={() => {
                setPrompt(examplePrompt);
              }}
            >
              {t("填入範例")}
            </button>
            <button
              className="primary generation-submit"
              type="button"
              disabled={!!textPrompt.issue}
              onClick={start}
            >
              <Send />
              {copy.start}
            </button>
          </div>
          <div className="generation-panel">
            <h2>{t("描述範例")}</h2>
            <div className="generation-stage example-stage">
              <img
                src={workshopPath(
                  "/demo/text-" + (intent ?? "generic") + ".png",
                )}
                alt={t("設計示意")}
              />
            </div>
            <p>
              {t(
                "建議先寫主體，再寫尺寸和相對位置。產生後核對尺寸，確認無誤再儲存。",
              )}
            </p>
            <small className="generation-tag">{t("範例 · 非產生結果")}</small>
          </div>
        </fieldset>
      ) : (
        <div
          className="generation-grid generation-text prompt-interview"
          data-testid="prompt-interview"
        >
          <section
            className="generation-panel prompt-interview-main"
            aria-busy={busy}
          >
            <header className="prompt-interview-head">
              <div>
                <h2>
                  <MessageCircle aria-hidden="true" size={19} />
                  {copy.assistant}
                </h2>
                <p>{copy.reservation}</p>
              </div>
              <button
                type="button"
                data-testid="prompt-return"
                onClick={back}
                disabled={
                  accepted ||
                  (!nameRecovery && approving && (busy || !!approved.current))
                }
              >
                {copy.back}
              </button>
            </header>
            <div className="prompt-interview-body">
              {busy || accepted ? (
                <PromptQualityStatus
                  status={{ phase: accepted ? "accepted" : "checking" }}
                />
              ) : nameRecovery && pending ? (
                <>
                  <ModelNameField
                    prefix="SINGLE-"
                    suffixLimit={128}
                    value={name}
                    inputRef={nameInput}
                    onChange={(value) => {
                      setName(value);
                      setNameIssue("");
                    }}
                    aria-invalid={!!nameIssue}
                    aria-describedby="generation-name-issue"
                    required
                  />
                  {nameIssue && (
                    <p
                      id="generation-name-issue"
                      role="alert"
                      className="model-name-error"
                    >
                      {nameIssue}
                    </p>
                  )}
                  {latest && <PromptFeedback content={latest} />}
                </>
              ) : pending ? (
                <>
                  <PromptQualityStatus status={{ phase: "unavailable" }} />
                  {issue && <p role="alert">{issue}</p>}
                </>
              ) : conversation.stage ? (
                <>
                  <div
                    className="prompt-interview-stage"
                    tabIndex={-1}
                    ref={feedbackHeading}
                  >
                    {confirming
                      ? copy.confirmTitle
                      : copy.clarify +
                        " · " +
                        copy.round.replace(
                          "{0}",
                          new Intl.NumberFormat(locale).format(turn),
                        )}
                  </div>
                  {confirming && (
                    <p className="prompt-confirm-help">{copy.confirmHelp}</p>
                  )}
                  <PromptFeedback
                    content={latest}
                    choices={confirming ? undefined : choices}
                  />
                </>
              ) : null}
            </div>
            <footer className="prompt-interview-footer">
              {!busy && !accepted && pending ? (
                <button
                  className="primary"
                  type="button"
                  data-testid="prompt-retry"
                  onClick={() =>
                    nameRecovery ? retryName() : void sendRound(pending)
                  }
                >
                  {copy.retry}
                </button>
              ) : !busy && !accepted && !pending && conversation.stage ? (
                confirming && !revising ? (
                  <>
                    {(remaining < 1 || messageLimit) && (
                      <p role="alert">{copy.limit}</p>
                    )}
                    <div className="prompt-interview-actions">
                      <button
                        type="button"
                        data-testid="prompt-adjust"
                        onClick={() => setRevising(true)}
                      >
                        {copy.adjust}
                      </button>
                      <button
                        className="primary"
                        type="button"
                        data-testid="prompt-confirm"
                        disabled={remaining < 1 || messageLimit}
                        onClick={() => submitReply("y")}
                      >
                        {copy.confirm}
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    {(exceeds || remaining <= 0) && (
                      <p role="alert">{copy.limit}</p>
                    )}
                    {replyIssue && <p role="alert">{t(replyIssue)}</p>}
                    <label
                      className="prompt-answer-label"
                      htmlFor="prompt-interview-answer"
                    >
                      {revising ? copy.revision : copy.reply}
                    </label>
                    <div className="prompt-answer-row">
                      <textarea
                        ref={answerInput}
                        id="prompt-interview-answer"
                        data-testid="prompt-answer"
                        aria-invalid={!!replyIssue || exceeds}
                        value={draft}
                        placeholder={revising ? copy.revision : copy.reply}
                        onChange={(event) => setDraft(event.target.value)}
                        rows={3}
                      />
                      <button
                        type="button"
                        className="primary"
                        data-testid="prompt-send"
                        disabled={!canSend}
                        onClick={() => submitReply(currentReply)}
                      >
                        <Send />
                        {copy.send}
                      </button>
                    </div>
                    {revising && (
                      <button
                        type="button"
                        className="generation-link"
                        onClick={() => {
                          setDraft("");
                          setRevising(false);
                        }}
                      >
                        {copy.cancelRevision}
                      </button>
                    )}
                  </>
                )
              ) : null}
            </footer>
          </section>
          <aside className="generation-panel prompt-interview-summary">
            <div className="prompt-summary-head">
              <h2>{copy.requirements}</h2>
              <span className="generation-tag">URDF</span>
            </div>
            <div className="prompt-summary-name">
              <span>{t("模型名稱")}</span>
              <strong>SINGLE-{conversation.name}</strong>
            </div>
            <div className="prompt-original">
              <h3>{copy.original}</h3>
              <p>{conversation.original}</p>
            </div>
            {history.length > 0 && (
              <details className="prompt-history">
                <summary>{copy.history}</summary>
                <div className="prompt-history-list">
                  {history.map((message, index) => (
                    <div className="prompt-history-entry" key={index}>
                      <strong>
                        {message.role === "user" ? copy.user : copy.assistant}
                      </strong>
                      {message.role === "assistant" ? (
                        <PromptFeedback content={message.content} />
                      ) : (
                        <p>{message.content}</p>
                      )}
                    </div>
                  ))}
                </div>
              </details>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
