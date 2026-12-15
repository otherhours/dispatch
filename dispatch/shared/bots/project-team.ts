import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";
import { portraitChoices } from "./bots.ts";

export const briefLimit = 1600;
const id = z.string().min(1).max(512);
const member = z.strictObject({ id, preferred: z.boolean() });
export const teamSettings = z.strictObject({
  enabled: z.boolean(),
  brief: z.string().trim().max(briefLimit),
  members: z.array(member).max(50),
});
const scope = { workspaceId: id, projectId: id };
export const projectTeam = defineRpc({
  name: "dispatch.project-team",
  input: z.discriminatedUnion("op", [
    z.strictObject({ op: z.literal("read"), ...scope }),
    z.strictObject({ op: z.literal("save"), ...scope, revision: id, settings: teamSettings }),
  ]),
  output: z.object({
    revision: id,
    settings: teamSettings,
    bots: z.array(z.object({
      id, name: z.string(), delegationNote: z.string(), portrait: z.enum(portraitChoices), color: z.string(),
      completed: z.number().int(), failed: z.number().int(), model: z.string(),
    })),
    conflict: z.boolean().optional(),
  }),
});
export type TeamSettings = z.infer<typeof teamSettings>;
export type ProjectTeam = z.infer<typeof projectTeam.output>;
