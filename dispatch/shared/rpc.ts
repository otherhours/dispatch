import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";
import type { DispatchSnapshot } from "./types";

const item = z.object({
  iid: z.number().int().positive(),
  title: z.string().max(200),
  source: z.string().max(255),
  target: z.string().max(255),
  sameProject: z.boolean().optional(),
  sha: z.string().max(64),
  updatedAt: z.string().max(48),
  draft: z.boolean(),
  conflict: z.boolean(),
  mergeStatus: z.string().max(100),
  pipeline: z.string().max(64),
  pipelineId: z.number().int().positive().nullable(),
});

const snapshot = z.object({
  checkedAt: z.iso.datetime({ offset: true }).max(48),
  projects: z.array(z.object({
    project: z.string().max(255),
    issue: z.enum(["unavailable", "missing-cli", "timeout", "invalid"]).nullable(),
    truncated: z.boolean(),
    items: z.array(item).max(12),
  })).max(6),
}) satisfies z.ZodType<DispatchSnapshot>;

export const dispatchRpc = defineRpc({
  name: "dispatch.snapshot",
  input: z.object({}).strict(),
  output: snapshot,
});
