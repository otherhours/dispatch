import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { lstat, mkdir, open, rename, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { changeSchema, formSchema, MAX_RATINGS, WINDOW_MS, type Change, type FormState } from "../../shared/usage/form";

export function createFormStore(dir: string, clock = Date.now) {
  const path = join(dir, "task-ratings.json");
  let queue = Promise.resolve();

  // Serialize read-modify-write operations from the daemon's connected clients.
  function enqueue<T>(run: () => Promise<T>) {
    const result = queue.then(run);
    queue = result.then(() => undefined, () => undefined);
    return result;
  }

  async function read(): Promise<FormState> {
    try {
      if (!(await lstat(dir)).isDirectory() || !(await lstat(path)).isFile()) throw new Error();
      const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      try {
        const stat = await file.stat();
        if (!stat.isFile() || stat.size > 512 * 1024) throw new Error();
        return formSchema.parse(JSON.parse(await file.readFile("utf8")));
      } finally {
        await file.close();
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return { revision: "empty", ratings: [] };
      // Do not leak saved content, local paths, or parser messages over RPC.
      throw new Error("Unable to read task ratings");
    }
  }

  async function write(state: FormState) {
    const temp = path + "." + randomUUID() + ".tmp";
    try {
      await mkdir(dir, { recursive: true, mode: 0o700 });
      if (!(await lstat(dir)).isDirectory()) throw new Error();
      await writeFile(temp, JSON.stringify(state), { flag: "wx", mode: 0o600 });
      await rename(temp, path);
    } catch {
      await unlink(temp).catch(() => {});
      throw new Error("Unable to save task ratings");
    }
  }

  async function current() {
    const { revision, ratings } = await read();
    const now = clock();
    const kept = ratings.filter(row => row.at >= now - WINDOW_MS);
    if (kept.length < ratings.length) {
      const trimmed = { revision: randomUUID(), ratings: kept };
      await write(trimmed);
      return { ...trimmed, now };
    }
    return { revision, ratings, now };
  }

  return {
    get: () => enqueue(current),
    change: (request: Change) => enqueue(async () => {
      const change = changeSchema.parse(request);
      const form = await current();
      // A duplicate submit or stale confirmation must never count twice or erase another client's edit.
      if (change.revision !== form.revision) return { saved: false, form };
      let ratings = form.ratings;
      switch (change.action) {
        case "record":
          ratings = [{ ...change.result, id: randomUUID(), at: form.now }, ...ratings].slice(0, MAX_RATINGS);
          break;
        case "remove":
          ratings = ratings.filter(row => row.id !== change.id);
          if (ratings.length === form.ratings.length) return { saved: false, form };
          break;
        case "clear":
          ratings = [];
          break;
      }
      const state = { revision: randomUUID(), ratings };
      await write(state);
      return { saved: true, form: { ...state, now: form.now } };
    }),
  };
}
