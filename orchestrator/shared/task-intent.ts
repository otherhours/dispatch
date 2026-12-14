import type { complexities, intents } from "./routing.ts";

// Leave room for a Dispatch investigation with five links and a long namespace.
export const taskLengthLimit = 3200;
type Intent = typeof intents[number];
export type TaskSuggestion = {
  intent: Intent;
  complexity: typeof complexities[number];
  ui: boolean;
};

// Prefer an explicit opening verb. "Explain how to fix ..." and "Review a change
// to ..." must not become write requests because of words in the subject.
function classify(task: string, visual: boolean): Intent | null {
  if (/^(why|where|diagnose|debug|investigate|trace|troubleshoot|locate|find|reproduce)\b/.test(task)) return "investigate";
  if (/^(what|who|when|how|should|explain|describe|summarize|summarise|compare|tell me)\b/.test(task)) return "answer";
  if (/^(review|audit|inspect|critique|code review|security review|check for)\b/.test(task)) return "review";
  if (/^(plan|propose|outline|scope|draft a plan|make a plan|write a plan)\b/.test(task)) return "plan";
  if (/^(design|sketch|mock up|wireframe)\b/.test(task)) return visual ? "design" : "plan";
  if (/^(test|validate|verify|check|run|retest|rerun)\b/.test(task)) return "verify";
  if (/^(fix|implement|build|change|add|update|remove|delete|replace|write|create|rename|move|adjust|tweak|correct|edit|improve|optimize|refactor|migrate|upgrade|redesign|rewrite|integrate|port|simplify|repair)\b/.test(task)) return "change";
  if (/^(small|minor|simple|quick|large|major|complex) (refactor|rewrite|migration|css tweak|css change|typo fix)\b/.test(task)) return "change";
  return null;
}

// Local hints only. The router owns worker counts, review requirements and
// reasoning settings, including any profile pins. Never return fragments of input.
export function suggestTask(description: string): TaskSuggestion | null {
  if (description.length > taskLengthLimit) return null;
  const task = description.toLowerCase().replace(/’/g, "'").trim().replace(/\s+/g, " ")
    .replace(/^please /, "").replace(/^(can|could|would|will) you /, "")
    .replace(/^please /, "").replace(/^i (want|need) you to /, "");
  if (!task.includes(" ")) return null;
  const visual = /\b(ui|ux|frontend|front-end|css|layout|styles?|styling|typography|colors?|colours?|fonts?|padding|spacing|margins?|buttons?|sidebar|navbar|components?|dashboard|screen|theme|responsive|accessibility|mockup|wireframe)\b/.test(task)
    && !/\b(no ui|without ui|backend only|server only)\b/.test(task);
  const intent = classify(task, visual);
  if (!intent) return null;
  if (intent === "change" && /\b(no edits?|no changes?|do not|don't|never|read[ -]only|without (editing|changing|writing)|or (review|plan|investigate))\b/.test(task)) return null;

  const complex = /\b(complex|large|major|migration|migrate|architecture|architectural|rewrite|redesign|multi[ -](repo|package|service)|across|multiple|distributed|concurrency|security|authentication|authorization|permissions?|credentials?|encryption|payments?|schema)\b/.test(task);
  const small = /\b(small|simple|quick|minor|typos?|one[ -]line|rename|tweak|spelling|padding|spacing|punctuation)\b/.test(task);
  return {
    intent,
    complexity: intent === "answer" ? "small" : complex ? "complex" : small ? "small" : "standard",
    ui: visual && (intent === "change" || intent === "plan" || intent === "review"),
  };
}
