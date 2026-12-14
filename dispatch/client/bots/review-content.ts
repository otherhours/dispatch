import diffSequence from "@jest/diff-sequences";
import { isMap, isScalar, parseDocument } from "yaml";
import type { BotAgentConfig } from "../../shared/bots/bots";
import { skillFrontMatter } from "../../shared/bots/skill-markdown.ts";

export function skillMarkdownPreview(markdown: string): { body: string; metadata?: [string, string][] | string } {
  const header = skillFrontMatter.exec(markdown);
  if (!header) return { body: markdown };
  const body = markdown.slice(header[0].length);
  const { contents, errors } = parseDocument(header[1]);
  if (errors.length || !isMap(contents)) return { body, metadata: header[1] };
  const fields: [string, string][] = [];
  for (const { key, value } of contents.items) {
    if (!isScalar(key) || typeof key.value !== "string") return { body, metadata: header[1] };
    fields.push([key.value, String((isScalar(value) ? value.value : value) ?? "")]);
  }
  return { body, metadata: fields };
}

const agentErrorFields = {
  botAgentUnavailable: "provider",
  botProviderUnavailable: "provider",
  botModelUnavailable: "model",
  botThinkingUnavailable: "thinking",
  botModeUnavailable: "mode",
  botOptionsUnavailable: "options",
} as const;

export type AgentConfigError = keyof typeof agentErrorFields;

export function agentConfigErrorField(error: string) {
  return Object.hasOwn(agentErrorFields, error) ? agentErrorFields[error as AgentConfigError] : undefined;
}

export function changedAgentConfigError(error: string, before: BotAgentConfig | null | undefined,
  after: BotAgentConfig | null | undefined) {
  const field = agentConfigErrorField(error);
  if (!field) return false;
  if ((before && "profileId" in before) || (after && "profileId" in after)) {
    return JSON.stringify(before) !== JSON.stringify(after);
  }
  if (before?.provider !== after?.provider) return true;
  switch (field) {
    case "provider": return false;
    case "model": return before?.model !== after?.model;
    case "thinking": return before?.model !== after?.model || before?.thinkingOptionId !== after?.thinkingOptionId;
    case "mode": return before?.modeId !== after?.modeId;
    case "options": return before?.model !== after?.model || before?.thinkingOptionId !== after?.thinkingOptionId ||
      before?.modeId !== after?.modeId || JSON.stringify(before?.options) !== JSON.stringify(after?.options);
  }
}

type DiffRow = {
  kind: "context" | "add" | "remove";
  text: string;
} | { kind: "gap" };

const contextLines = 3;

// Keep the terminators during comparison so a missing final newline is visible.
function splitLines(text: string): string[] {
  const lines = text.split("\n");
  for (let i = 0; i < lines.length - 1; i++) lines[i] += "\n";
  if (lines.at(-1) === "") lines.pop();
  return lines;
}

export function textDiff(before: string, after: string): DiffRow[] {
  if (before === after) return [];
  const left = splitLines(before);
  const right = splitLines(after);
  const rows: DiffRow[] = [];
  let oldIndex = 0;
  let newIndex = 0;
  function append(kind: "context" | "add" | "remove", line: string) {
    rows.push({ kind, text: line.replace(/\r?\n$/, "") });
  }
  function changeUntil(oldEnd: number, newEnd: number) {
    while (oldIndex < oldEnd) append("remove", left[oldIndex++]);
    while (newIndex < newEnd) append("add", right[newIndex++]);
  }

  // Fall back to a whole-file replacement if a large edit takes too long.
  const deadline = Date.now() + 100;
  const timeout = new Error("Preview time limit");
  let comparisons = 0;
  try {
    diffSequence(left.length, right.length, (a, b) => {
      if (++comparisons % 1024 === 0 && Date.now() >= deadline) throw timeout;
      return left[a] === right[b];
    }, (count, a, b) => {
      changeUntil(a, b);
      const head = a || b ? Math.min(contextLines, count) : 0;
      const more = a + count < left.length || b + count < right.length;
      const tail = more ? Math.max(head, count - contextLines) : count;
      for (let i = 0; i < head; i++) append("context", left[a + i]);
      if (tail > head) rows.push({ kind: "gap" });
      for (let i = tail; i < count; i++) append("context", left[a + i]);
      oldIndex = a + count;
      newIndex = b + count;
    });
  } catch (error) {
    if (error !== timeout) throw error;
    rows.length = 0;
    oldIndex = newIndex = 0;
  }
  changeUntil(left.length, right.length);
  return rows;
}
