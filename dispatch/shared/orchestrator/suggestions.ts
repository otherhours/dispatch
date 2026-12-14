import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";
import { draftModelId, suggestionIds } from "./routing";

export { suggestionIds, type SuggestionId } from "./routing";
const suggestion = z.strictObject({
  id: z.enum(suggestionIds),
  model: z.string().min(1).max(160).regex(draftModelId),
  reason: z.string().min(1).max(256),
});

export const suggestionsRpc = defineRpc({
  name: "otherhours.suggestions",
  input: z.strictObject({}),
  output: z.strictObject({
    suggestions: z.array(suggestion).max(suggestionIds.length)
      .refine(rows => new Set(rows.map(row => row.id)).size === rows.length),
  }),
});
export type Suggestion = z.infer<typeof suggestion>;
export type SuggestionsResult = z.infer<typeof suggestionsRpc.output>;
