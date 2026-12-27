import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Code, Root, RootContent } from "mdast";
import type { Element } from "hast";

export type ChoiceMode = "single" | "multi";
export type ChoiceBlock = { mode: ChoiceMode; options: readonly string[] };

/** Only the explicit, numbered fenced form is interactive. Ordinary Markdown remains inert. */
export function parseChoiceLines(
  mode: string,
  text: string,
): ChoiceBlock | undefined {
  if (mode !== "single" && mode !== "multi") return;
  const lines = text.replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n");
  if (lines.length < 2 || lines.length > 26) return;
  const labels = new Set<string>();
  const options: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const match = /^([A-Z])\. (.+)$/u.exec(lines[i]);
    if (
      !match ||
      match[1] !== String.fromCharCode(65 + i) ||
      !match[2].trim() ||
      match[2] !== match[2].trim()
    )
      return;
    if (labels.has(match[2])) return;
    labels.add(match[2]);
    options.push(lines[i]);
  }
  return { mode, options };
}

/** Mark exactly one syntactically valid block in the parsed Markdown tree.
 * Fences inside other code blocks and inline code are not Markdown code nodes. */
function remarkInterviewChoices() {
  return (tree: Root) => {
    const candidates: Code[] = [];
    const visit = (node: Root | RootContent) => {
      if (
        node.type === "code" &&
        (node.lang === "single" || node.lang === "multi")
      )
        candidates.push(node);
      if ("children" in node) for (const child of node.children) visit(child);
    };
    visit(tree);
    const code = candidates[0];
    if (
      candidates.length !== 1 ||
      code.meta ||
      !parseChoiceLines(code.lang!, code.value)
    )
      return;
    code.data = {
      ...code.data,
      hProperties: { "data-prompt-choice": code.lang },
    };
  };
}
function choiceFromPre(node?: Element): ChoiceBlock | undefined {
  const code = node?.children[0];
  if (code?.type !== "element" || code.tagName !== "code") return;
  const mode =
    code.properties["data-prompt-choice"] ?? code.properties.dataPromptChoice;
  const value = code.children[0];
  return typeof mode === "string" && value?.type === "text"
    ? parseChoiceLines(mode, value.value)
    : undefined;
}

export function PromptFeedback({
  content,
  choices,
}: {
  content: string;
  choices?: (block: ChoiceBlock) => React.ReactNode;
}) {
  const components: Components = {
    // AI content may not load arbitrary remote resources or create executable DOM.
    a: ({ children }) => (
      <span className="prompt-markdown-link">{children}</span>
    ),
    img: ({ alt }) => <span>{alt}</span>,
    input: ({ checked }) => (
      <span aria-hidden="true">{checked ? "✓" : "▢"}</span>
    ),
    pre: ({ node, children, ...props }) => {
      const block = choices ? choiceFromPre(node) : undefined;
      return block && choices ? (
        <>{choices(block)}</>
      ) : (
        <pre {...props}>{children}</pre>
      );
    },
    table: ({ node: _node, ...props }) => (
      <div className="prompt-markdown-table">
        <table {...props} />
      </div>
    ),
  };
  return (
    <div className="prompt-markdown">
      <Markdown
        remarkPlugins={[remarkGfm, remarkInterviewChoices]}
        skipHtml
        components={components}
      >
        {content}
      </Markdown>
    </div>
  );
}
