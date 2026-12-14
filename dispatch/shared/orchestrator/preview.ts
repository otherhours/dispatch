import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";
import {
  complexities, destinationId, intents, maxEvidenceRows, maxRepairRounds, maxSamples, modelId, providers, roles,
  type Evidence,
} from "./routing";

export { complexities, intents, providers, roles, type Evidence, type Provider, type Role } from "./routing";

const count = z.number().int().min(0).max(maxSamples);
const outcomes = {firstPass: count, reworked: count, failed: count};
const evidence = z.strictObject({
  provider: z.enum(providers),
  model: z.string().regex(modelId).refine(id => !id.includes("://") && !/^(?:unknown|default|auto)$/i.test(id)),
  role: z.enum(roles),
  ...outcomes,
  updatedAt: z.iso.datetime().max(42),
}) satisfies z.ZodType<Evidence>;

export const evidenceSchema = z.array(evidence).max(maxEvidenceRows);
export const evidenceExportSchema = z.strictObject({evidence: evidenceSchema});

// Only reviewed aggregate evidence crosses from Usage into the planner.
export const savedRatingsRpc = defineRpc({
  name: "dispatch.ratings",
  input: z.strictObject({}),
  output: evidenceExportSchema,
});

// Screen budgets are user-entered percentages, one per provider. The chat tool
// extends this contract with per-model windows and reset times.
const manualLimits = z.array(z.strictObject({
  provider: z.enum(providers),
  remainingPct: z.number().int().min(0).max(100),
  fetchedAt: z.iso.datetime().max(42),
})).max(providers.length).refine(rows => new Set(rows.map(row => row.provider)).size === rows.length);

// This RPC has no task text, path, provider credentials, quota reads, or launch options.
export const previewInput = z.strictObject({
  intent: z.enum(intents),
  complexity: z.enum(complexities),
  ui: z.boolean().optional(),
  codexOnly: z.boolean().optional(),
  independentReview: z.boolean().optional(),
  minContextTokens: z.number().int().min(0).max(10_000_000).optional(),
  limits: manualLimits.optional(),
  evidence: evidenceSchema.optional()
    .describe("Optional per-role ratings for the past 90 days. Use each provider, model and role once."),
});

const destination = z.string().regex(destinationId).refine(id => !id.includes("://"));
const quota = z.number().min(0).max(100).nullable();
const rating = z.strictObject({
  ...outcomes,
  samples: count,
  adjustment: z.number().int().min(-24).max(24),
});
const settings = z.strictObject({
  modeId: z.enum(["auto", "default"]),
  thinkingOptionId: z.string().regex(modelId).optional(),
  features: z.strictObject({
    sandbox_mode: z.literal("read-only"),
    approval_policy: z.literal("on-request"),
  }).optional(),
});
const worker = z.strictObject({
  role: z.enum(roles),
  profile: z.enum(["Architect", "Builder", "Designer", "Reviewer"]),
  access: z.enum(["sole writer", "review only"]),
  handoff: z.string().max(256),
  blocked: z.string().max(512).optional(),
  provider: destination.optional(),
  settings: settings.optional(),
  remainingPct: quota.optional(),
  contextTokens: z.number().int().nonnegative().nullable().optional(),
  reason: z.string().max(640).optional(),
  rating: rating.optional(),
  baselineRating: rating.optional(),
  fallback: z.strictObject({provider: destination, remainingPct: quota}).nullable().optional(),
}).refine(w => w.blocked
  ? !w.provider && !w.settings && !w.fallback
  : !!w.provider && !!w.settings && !!w.reason);

export const previewOutput = z.strictObject({
  intent: z.enum(intents),
  leadOnly: z.boolean(),
  parallelLimit: z.literal(2),
  maxRepairRounds: z.literal(maxRepairRounds),
  repairRound: z.literal(0),
  stages: z.array(z.array(worker).min(1).max(2)).max(3),
  next: z.strictObject({
    action: z.enum(["confirm", "resolve", "finish", "stop"]),
    stage: z.number().int().min(1).max(3).optional(),
    roles: z.array(z.enum(roles)).max(2).optional(),
    crossProvider: z.boolean().optional(),
  }),
  guidance: z.string().max(512),
});

export const previewRpc = defineRpc({name: "otherhours.preview", input: previewInput, output: previewOutput});
export type PreviewInput = z.infer<typeof previewInput>;
export type PreviewResult = z.infer<typeof previewOutput>;
export type PreviewWorker = z.infer<typeof worker>;
