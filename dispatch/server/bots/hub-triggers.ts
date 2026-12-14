import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parse } from "yaml";
import { z } from "zod";
import type { HubTrigger } from "../../shared/bots/bots";
import type { HubExecution } from "./hub-bindings";

const resources = z.object({ daemons: z.array(z.object({ id: z.uuid(), slug: z.string() })) });
const exportList = z.object({
  executionRead: z.literal(true).optional(),
  triggers: z.array(z.object({ id: z.uuid(), name: z.string(), enabled: z.boolean().optional(), format: z.string(), yaml: z.string(), organizationId: z.uuid().optional(), organizationSlug: z.string().optional(), configurationDigest: z.string().regex(/^[a-f0-9]{64}$/).optional() })),
});
const trigger = z.object({
  on: z.record(z.string(), z.unknown()),
  run: z.object({
    target: z.object({ daemon: z.string() }),
    continuation: z.object({ mode: z.string() }).optional(),
    agent: z.object({ provider: z.string(), model: z.string().optional(), mode: z.string().optional() }).optional(),
    prompt: z.string().optional(),
  }),
});

const credential = z.object({ origin: z.string(), apiKey: z.string().trim().min(1) });
const executionParams = z.object({ executionId: z.uuid(), daemonId: z.uuid(), runId: z.uuid() });

function hubOrigin(value: string): string {
  // A Hub may be self-hosted. Only a local development Hub can use cleartext.
  if (!/^https?:\/\/[^\s\\/?#@]+\/?$/i.test(value)) throw new Error("HUB_NOT_CONNECTED");
  const url = new URL(value);
  if (url.protocol === "http:" && !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
    throw new Error("HUB_NOT_CONNECTED");
  }
  return url.origin;
}

async function readHubCredential(dataPath: string, expectedOrigin: string) {
  try {
    const saved = credential.parse(JSON.parse(await readFile(join(dataPath, "hub-read.json"), "utf8")));
    const origin = hubOrigin(saved.origin);
    if (origin === hubOrigin(expectedOrigin)) return { origin, apiKey: saved.apiKey };
  } catch { /* A missing or invalid read credential leaves the connection unconfirmed. */ }
  throw new Error("HUB_NOT_CONNECTED");
}

export async function readHubKey(dataPath: string, origin: string) {
  return (await readHubCredential(dataPath, origin)).apiKey;
}

export async function readHubExecutionResult(dataPath: string, execution: HubExecution) {
  // Execution metadata is an assertion to check, never a request destination.
  // Take the destination and its key from the same daemon credential snapshot.
  const { origin, apiKey } = await readHubCredential(dataPath, execution.hubOrigin);
  const params = executionParams.safeParse(execution);
  if (!params.success) throw new Error("HUB_NOT_CONNECTED");
  const url = new URL("/api/v1/trigger-execution", origin);
  url.searchParams.set("executionId", params.data.executionId);
  url.searchParams.set("daemonId", params.data.daemonId);
  url.searchParams.set("runId", params.data.runId);
  const response = await fetch(url.toString(), {
    headers: { Authorization: "Bearer " + apiKey },
    redirect: "error",
    signal: AbortSignal.timeout(5000) as RequestInit["signal"],
  });
  if (!response.ok) throw new Error("HUB_NOT_CONNECTED");
  return z.object({ state: z.enum(["pending", "succeeded", "failed"]), summary: z.string().max(8000).optional() }).parse(await response.json());
}

export async function listHubTriggers({ origin, daemonId, apiKey, capable = false }: { origin: string; daemonId: string; apiKey: string; capable?: boolean }) {
  async function get<T>(path: "/api/v1/configuration-resources" | "/api/v1/triggers", schema: z.ZodType<T>): Promise<T> {
    const response = await fetch(new URL(path, hubOrigin(origin)).toString(), {
      headers: { Authorization: "Bearer " + apiKey },
      redirect: "error",
      signal: AbortSignal.timeout(5000) as RequestInit["signal"],
    });
    if (!response.ok) throw new Error("HUB_NOT_CONNECTED");
    return schema.parse(await response.json());
  }
  try {
    // An API key for a different organization can be valid for this same Hub origin.
    const { daemons } = await get("/api/v1/configuration-resources", resources);
    const local = daemons.find(({ id }) => id === daemonId);
    if (!local) throw new Error("HUB_NOT_CONNECTED");
    const { triggers, executionRead } = await get("/api/v1/triggers", exportList);
    return triggers.flatMap((item): HubTrigger[] => {
      if (item.format !== "single_run") return [];
      let parsed: ReturnType<typeof trigger.safeParse>;
      try {
        parsed = trigger.safeParse(parse(item.yaml, { maxAliasCount: 0 }));
      } catch {
        return [];
      }
      if (!parsed.success) return [];
      const events = Object.keys(parsed.data.on);
      const [event] = events;
      if (events.length !== 1 || !/^(webhook\.received$|github\.|linear\.|slack\.|discord\.)/.test(event)) return [];
      const { target: { daemon: target }, continuation, agent, prompt } = parsed.data.run;
      const status = target !== local.slug ? "TARGET_MISMATCH"
        : item.enabled === undefined ? "HUB_NOT_CONNECTED"
        : continuation?.mode !== "new" || !item.enabled ? "TRIGGER_NOT_AVAILABLE"
        : !capable || !item.organizationId || !item.configurationDigest ? "BOT_EXECUTION_UNAVAILABLE"
        : !agent?.provider || !agent.model || !agent.mode || !prompt ? "TRIGGER_NOT_AVAILABLE"
        : !executionRead ? "HUB_NOT_CONNECTED" : "available";
      return [{ triggerRef: item.id, name: item.name, event, target, status, ...agent,
        ...(item.organizationId && { organizationId: item.organizationId }),
        ...(item.organizationSlug && { organizationSlug: item.organizationSlug }),
        ...(item.configurationDigest && { configurationDigest: item.configurationDigest }),
        ...(capable && prompt && { prompt }),
      }];
    });
  } catch {
    throw new Error("HUB_NOT_CONNECTED");
  }
}
