import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";
import { validProject } from "./project";
import { maxFailedJobs, type DispatchSnapshot, type FailureRequest, type FailureResult } from "./types";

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

export const failuresRpc = defineRpc({
  name: "dispatch.failures",
  input: z.object({
    projectIndex: z.number().int().min(0).max(5),
    expectedProject: z.string().max(255).refine(validProject),
    iid: z.number().int().positive(),
    pipelineId: z.number().int().positive(),
    sha: z.string().regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/),
  }).strict() satisfies z.ZodType<FailureRequest>,
  output: z.object({
    issue: z.enum(["stale", "unavailable", "busy"]).nullable(),
    truncated: z.boolean(),
    jobs: z.array(z.object({
      id: z.number().int().positive(),
      name: z.string().max(100),
      stage: z.string().max(48),
      allowed: z.boolean(),
      exitCode: z.number().int().min(-2147483648).max(2147483647).optional(),
    })).max(maxFailedJobs),
  }) satisfies z.ZodType<FailureResult>,
});
