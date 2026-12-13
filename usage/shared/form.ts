import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const ROLES = ["Explorer", "Architect", "Builder", "Designer", "Reviewer", "Verifier"] as const;
export const PROVIDERS = ["codex", "antigravity", "claude", "opencode", "pi", "codebuddy"] as const;
export const OUTCOMES = ["firstPass", "reworked", "failed"] as const;
export const MAX_RATINGS = 1000;
export const MAX_EVIDENCE = 50;
export const WINDOW_MS = 90 * 24 * 60 * 60 * 1000;

export const modelId = z.string().regex(/^[a-z0-9][a-z0-9._:/+-]{0,159}$/i)
  .refine(id => !id.includes("://") && !/^(?:unknown|default|auto)$/i.test(id));

export const resultSchema = z.strictObject({
  provider: z.enum(PROVIDERS),
  model: modelId,
  role: z.enum(ROLES),
  outcome: z.enum(OUTCOMES),
});
const revision = z.union([z.literal("empty"), z.uuid()]);
const ratingSchema = resultSchema.extend({ id: z.uuid(), at: z.int().nonnegative().max(8_640_000_000_000_000) });
export const formSchema = z.strictObject({
  revision,
  ratings: z.array(ratingSchema).max(MAX_RATINGS).refine(rows => new Set(rows.map(row => row.id)).size === rows.length),
});
export const changeSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("record"), revision, result: resultSchema }),
  z.strictObject({ action: z.literal("remove"), revision, id: z.uuid() }),
  z.strictObject({ action: z.literal("clear"), revision }),
]);

const snapshot = formSchema.extend({ now: z.int().nonnegative() });
export const formGetRpc = defineRpc({
  name: "usage.form.get",
  input: z.strictObject({}),
  output: snapshot,
});
export const formChangeRpc = defineRpc({
  name: "usage.form.change",
  input: changeSchema,
  output: z.strictObject({ saved: z.boolean(), form: snapshot }),
});

export type FormState = z.infer<typeof formSchema>;
export type Change = z.infer<typeof changeSchema>;
export type Result = z.infer<typeof resultSchema>;
export type Rating = z.infer<typeof ratingSchema>;
export type Role = Result["role"];
export type Provider = Result["provider"];
export type Summary = Omit<Result, "outcome"> & Record<Result["outcome"], number> & { updatedAt: string };

export function modelProvider(agentId: string): Provider | undefined {
  if (agentId === "agy") return "antigravity";
  return PROVIDERS.find(provider => provider === agentId);
}

export function sampleSize(row: Summary) {
  return row.firstPass + row.reworked + row.failed;
}

/** Group only explicit human ratings. The display and export share the same window. */
export function summarize(ratings: readonly Rating[], now: number): Summary[] {
  const groups = new Map<string, Summary>();
  for (const { provider, model, role, outcome, at } of ratings) {
    if (at > now || at < now - WINDOW_MS) continue;
    const key = JSON.stringify([provider, model, role]);
    const updatedAt = new Date(at).toISOString();
    const row = groups.get(key) ?? { provider, model, role, firstPass: 0, reworked: 0, failed: 0, updatedAt };
    row[outcome]++;
    if (updatedAt > row.updatedAt) row.updatedAt = updatedAt;
    groups.set(key, row);
  }
  return [...groups.values()].sort((a, b) => sampleSize(b) - sampleSize(a) || b.updatedAt.localeCompare(a.updatedAt));
}

/** The independent Orchestrator plugin accepts exact model IDs and aggregates only. */
export function exportEvidence(ratings: readonly Rating[], now: number) {
  const evidence = summarize(ratings, now)
    .filter(row => row.provider === "codex" || row.provider === "antigravity")
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, MAX_EVIDENCE);
  return { evidence };
}
