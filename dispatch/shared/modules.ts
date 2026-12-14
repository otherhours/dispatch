import { defineRpc, defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

// The inbox is always available. Assistants can resume schedules and Usage
// can read logs, so neither starts just because an existing Dispatch updates.
export const moduleFlags = z.strictObject({
  gitlab: z.boolean().default(true),
  planner: z.boolean().default(true),
  composer: z.boolean().default(true),
  bots: z.boolean().default(false),
  usage: z.boolean().default(false),
});
export const moduleSettings = defineSettings({
  id: "modules", version: 1, scope: "host", schema: moduleFlags,
});
export type Modules = z.output<typeof moduleFlags>;
export type Feature = keyof Modules;
export const legacy = {
  planner: "otherhours-router", composer: "otherhours-tools",
  bots: "personal-assistants", usage: "agent-usage-plugin",
} as const;
export const moduleStatus = defineRpc({
  name: "dispatch.modules",
  input: z.strictObject({}),
  output: z.strictObject({
    active: moduleFlags,
    conflicts: z.array(z.enum(["planner", "composer", "bots", "usage"])).max(4),
    issue: z.enum(["config", "settings"]).nullable(),
  }),
});
export type ModuleStatus = z.output<typeof moduleStatus.output>;
