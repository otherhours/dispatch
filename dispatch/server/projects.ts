import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { validProject } from "../shared/project.ts";

const maxBytes = 4096;

function invalid(): never {
  throw new Error("Invalid Dispatch project configuration");
}

// The daemon operator owns this list. A connected client cannot expand it.
export async function readProjects(env: NodeJS.ProcessEnv = process.env, home = homedir()): Promise<string[]> {
  const override = env.PASEO_DISPATCH_PROJECTS;
  let entries: unknown;
  if (override !== undefined) {
    if (Buffer.byteLength(override) > maxBytes) invalid();
    entries = override.trim() ? override.split(",") : [];
  } else {
    const root = env.PASEO_HOME?.trim() || join(home, ".paseo");
    const base = root === "~" || root.startsWith("~/") ? join(home, root.slice(1)) : root;
    const path = join(base, "plugin-data", "otherhours-dispatch", "projects.json");
    // A pipe or a symlink must not turn a refresh into an unbounded read.
    const file = await open(path, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW)
      .catch(error => (error.code === "ENOENT" ? null : invalid()));
    if (!file) return [];
    try {
      const stat = await file.stat();
      if (!stat.isFile() || stat.size > maxBytes) invalid();
      const buffer = Buffer.alloc(maxBytes + 1);
      const { bytesRead } = await file.read(buffer);
      if (bytesRead !== stat.size) invalid();
      entries = JSON.parse(buffer.toString("utf8", 0, bytesRead));
    } catch {
      invalid();
    } finally {
      await file.close();
    }
  }
  if (!Array.isArray(entries)) invalid();
  const projects = new Map<string, string>();
  for (const raw of entries) {
    if (typeof raw !== "string" || !validProject(raw.trim())) invalid();
    const path = raw.trim();
    const key = path.toLowerCase();
    if (!projects.has(key)) projects.set(key, path);
    if (projects.size > 6) invalid();
  }
  return [...projects.values()];
}
