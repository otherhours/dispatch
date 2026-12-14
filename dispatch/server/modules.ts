import { closeSync, constants, fstatSync, openSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { legacy, moduleFlags, moduleSettings, type ModuleStatus } from "../shared/modules.ts";

// Paseo snapshots the method catalog immediately after contribute() returns.
// Read its versioned host settings once at startup. Only Paseo writes these
// files, through registerSettings and the normal revision-checked save.
function localJson(path: string, max: number) {
  let fd: number;
  try { fd = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size > max) throw new Error("Unreadable host file");
    return JSON.parse(readFileSync(fd, "utf8")) as unknown;
  } finally {
    closeSync(fd);
  }
}

const settings = z.object({ version: z.literal(1), values: moduleFlags });
const config = z.object({ plugins: z.record(z.string(), z.unknown()).optional() });
const inactive = { gitlab: false, planner: false, composer: false, bots: false, usage: false };

export function startup(home: string): ModuleStatus {
  let active;
  try {
    const saved = localJson(join(home, "plugin-settings", "otherhours-dispatch", moduleSettings.id + ".json"), 8192);
    active = saved === undefined ? moduleFlags.parse({}) : settings.parse(saved).values;
  } catch {
    return { active: { ...inactive }, conflicts: [], issue: "settings" };
  }
  const conflicts: ModuleStatus["conflicts"] = [];
  try {
    const raw = localJson(join(home, "config.json"), 4 * 1024 * 1024);
    const plugins = raw === undefined ? {} : config.parse(raw).plugins ?? {};
    for (const name of Object.keys(legacy) as (keyof typeof legacy)[]) {
      const record = plugins[legacy[name]];
      if (record !== undefined && !z.object({ enabled: z.literal(false) }).safeParse(record).success) {
        conflicts.push(name);
        active[name] = false;
      }
    }
  } catch {
    return { active: { ...inactive }, conflicts: [], issue: "config" };
  }
  return { active, conflicts, issue: null };
}
