import type { AgentToolContext, PluginHandlerContext } from "@getpaseo/plugin/server";
import { providersFor, route, type Catalog, type Request } from "./router.ts";

type Host = PluginHandlerContext["paseo"];
// Narrow the SDK to the exact read calls the tool and screen have in common.
// The screen has no agent, cwd or cancellation signal. Use the daemon's default catalog there.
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
    return await discover(input, context);
  } catch {
    // Host errors may contain provider diagnostics or paths. Never return them to a client.
    context.signal?.throwIfAborted();
    return {...route(input, [], []), guidance: "Pause. Check Paseo provider discovery and preview again."};
  }
}

async function discover(input: Request, {agent, paseo, signal}: PreviewContext) {
  const state = await paseo.config.get().catch(() => null);
  signal?.throwIfAborted();
  if (!state) return {...route(input, [], []), guidance: "Pause. Check access to Paseo profiles and preview again."};
  const profiles = state.config.agentProfiles ?? [];
  const wanted = providersFor(input, profiles);
  const options = agent ? {cwd: agent.cwd} : {};
  const snap = await paseo.providers.waitForReady({...options, timeoutMs: 8000})
    .catch(() => {
      signal?.throwIfAborted();
      return paseo.providers.snapshot(options).catch(() => null);
    });
  signal?.throwIfAborted();
  if (!snap) return {...route(input, profiles, []), guidance: "Pause. Check the Paseo provider catalog and preview again."};

  const active: Catalog[] = await Promise.all([...wanted].map(async provider => {
    const entry = snap.entries.find(e => e.provider === provider);
    if (!entry || entry.status !== "ready" || entry.enabled === false || input.unavailable?.includes(provider)) {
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
  return route(input, profiles, active);
}
