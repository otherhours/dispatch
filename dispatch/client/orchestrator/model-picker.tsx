import { useComposer, useRpc, type PluginComposer, type PluginComposerItemProps } from "@getpaseo/plugin/client";
import { Combobox } from "@getpaseo/plugin/client/ui";
import { useEffect, useRef } from "react";
import { suggestionsRpc, type SuggestionId, type SuggestionsResult } from "../../shared/orchestrator/suggestions";

const names: Record<SuggestionId, string> = {
  build: "Build", "complex-build": "Complex build", investigate: "Investigate",
  plan: "Plan", review: "Review", design: "Design", verify: "Verify",
};
type Choice = { id: string; label: string; description: string };

function isCodexDraft(composer: PluginComposer) {
  return (composer.context === "draft" || composer.context === "new-workspace") &&
    composer.agent.provider === "codex";
}

export function ModelPicker({ host }: PluginComposerItemProps) {
  const composer = useComposer();
  if (!isCodexDraft(composer)) return null;
  const key = JSON.stringify([host.id, composer.context, composer.agent.model]);
  return <Picker key={key} composer={composer} />;
}

function Picker({ composer }: { composer: PluginComposer }) {
  const suggest = useRpc(suggestionsRpc);
  const cache = useRef<{ at: number; request: Promise<SuggestionsResult> } | null>(null);
  const choices = useRef(new Map<string, string>());
  const active = useRef(true);
  const applying = useRef(false);
  const original = composer.agent.model;
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  // Search is local. The only RPC argument is an empty object and no draft content is read.
  async function search({ query }: { query: string }): Promise<Choice[]> {
    const now = Date.now();
    if (!cache.current || now - cache.current.at > 30_000) {
      choices.current.clear();
      cache.current = { at: now, request: suggest({}) };
    }
    const current = cache.current;
    let result: SuggestionsResult;
    try { result = await current.request; }
    catch {
      if (cache.current === current) cache.current = null;
      throw new Error("Cannot load model choices. Check the host and reopen the menu.");
    }
    if (cache.current !== current || !active.current) return [];
    if (!result.suggestions.length) {
      cache.current = null;
      throw new Error("No eligible models. Check Codex and your saved profiles.");
    }
    const terms = query.toLowerCase().trim().split(/\s+/);
    return result.suggestions.map(({ id, model, reason }) => {
      const key = id + "/" + model;
      choices.current.set(key, model);
      const label = names[id] + " · " + model;
      const description = (original === model ? "Current model · " : "") + reason;
      return { id: key, label, description };
    }).filter(item => terms.every(term => item.label.toLowerCase().includes(term)));
  }

  async function select({ item }: { item: Choice }) {
    const model = choices.current.get(item.id);
    if (!active.current || !model || !cache.current || Date.now() - cache.current.at > 30_000 ||
        !isCodexDraft(composer) || composer.agent.model !== original) {
      throw new Error("The draft or model list changed. Reopen the menu to refresh it.");
    }
    if (applying.current || original === model) return;
    applying.current = true;
    try { await composer.setModel(model); }
    catch { throw new Error("Codex could not apply that model. Check the built-in picker."); }
    finally { applying.current = false; }
  }

  return <Combobox title="Model for task" icon="ListChecks" value={null} search={search} onSelect={select} />;
}
