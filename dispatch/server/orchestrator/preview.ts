import type { AgentToolContext, PluginHandlerContext } from "@getpaseo/plugin/server";
import { providersFor, route, suggestModels, type Catalog, type Profile, type Provider, type Request } from "./router.ts";

type Host = PluginHandlerContext["paseo"];
// Narrow the SDK to the read calls shared by the chat tool, planner and draft menu.
// Outside a chat there is no agent or working directory. Use the daemon's default catalog.
type PreviewContext = {
  paseo: {
    config: Pick<Host["config"], "get">;
    providers: Pick<Host["providers"], "waitForReady" | "snapshot" | "listModels" | "listModes">;
  };
  agent?: Pick<AgentToolContext["agent"], "cwd">;
  signal?: AbortSignal;
};

export async function preview(input: Request, context: PreviewContext) {
  context.signal?.throwIfAborted();
  if (!providersFor(input, []).size) return route(input, [], []);
  try {
    const {profiles, catalog, guidance} = await discover(context, profiles =>
      [...providersFor(input, profiles)].filter(provider => !input.unavailable?.includes(provider)));
    const result = route(input, profiles, catalog);
    return guidance ? {...result, guidance} : result;
  } catch {
    // Host errors may contain provider diagnostics or paths. Never return them to a client.
    context.signal?.throwIfAborted();
    return {...route(input, [], []), guidance: "Pause. Check Paseo provider discovery and preview again."};
  }
}

// No draft, session, workspace or usage metadata enters the menu request.
export async function suggestions({paseo}: Pick<PreviewContext, "paseo">) {
  try {
    const {profiles, catalog} = await discover({paseo}, () => ["codex"]);
    return {suggestions: suggestModels(profiles, catalog)};
  } catch {
    return {suggestions: []};
  }
}

type Discovery = {profiles: readonly Profile[]; catalog: readonly Catalog[]; guidance?: string};

export async function discover(
  {agent, paseo, signal}: PreviewContext,
  targets: (profiles: readonly Profile[]) => Provider[],
): Promise<Discovery> {
  const state = await paseo.config.get().catch(() => null);
  signal?.throwIfAborted();
  if (!state) return {profiles: [], catalog: [], guidance: "Pause. Check access to Paseo profiles and preview again."};
  const profiles = state.config.agentProfiles ?? [];
  const wanted = targets(profiles);
  if (!wanted.length) return {profiles, catalog: []};
  const options = agent ? {cwd: agent.cwd} : {};
  const snap = await paseo.providers.waitForReady({...options, timeoutMs: 8000})
    .catch(() => {
      signal?.throwIfAborted();
      return paseo.providers.snapshot(options).catch(() => null);
    });
  signal?.throwIfAborted();
  if (!snap) return {profiles, catalog: [], guidance: "Pause. Check the Paseo provider catalog and preview again."};

  const catalog: Catalog[] = await Promise.all(wanted.map(async provider => {
    const entry = snap.entries.find(e => e.provider === provider);
    if (!entry || entry.status !== "ready" || entry.enabled === false) {
      return {provider, status: "unavailable"};
    }
    // A ready provider may have a partial snapshot. Request only the missing fields.
    const [models, modes] = await Promise.all([
      entry.models?.length ? entry.models :
        paseo.providers.listModels(provider, options).then(data => data.models).catch(() => []),
      entry.modes?.length ? entry.modes :
        paseo.providers.listModes(provider, options).then(data => data.modes).catch(() => []),
    ]);
    return {...entry, models, modes};
  }));
  signal?.throwIfAborted();
  return {profiles, catalog};
}
