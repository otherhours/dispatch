import { execFile } from "node:child_process";
import { homedir } from "node:os";
import { promisify } from "node:util";
import { validProject } from "../shared/project.ts";
import type { DispatchSnapshot, MergeItem, ProjectSnapshot } from "../shared/types.ts";
import { readProjects } from "./projects.ts";

// One query per project. Do not fetch descriptions, authors, discussions or logs.
const query = `query Dispatch($project: ID!) {
  project(fullPath: $project) {
    fullPath
    mergeRequests(state: opened, sort: UPDATED_DESC, first: 12) {
      pageInfo { hasNextPage }
      nodes {
        iid title sourceBranch targetBranch updatedAt draft conflicts
        diffHeadSha detailedMergeStatus
        sourceProject { fullPath }
        targetProject { fullPath }
        headPipeline { id sha status project { fullPath } }
      }
    }
  }
}`;

const execute = promisify(execFile);

async function getProject(project: string) {
  const { stdout } = await execute("glab", [
    "api", "--hostname", "gitlab.com", "graphql",
    "--raw-field", "query=" + query, "--raw-field", "project=" + project,
  ], {
    cwd: homedir(),
    env: {
      ...process.env,
      GITLAB_HOST: "gitlab.com", GITLAB_URI: "https://gitlab.com", GITLAB_URL: "https://gitlab.com",
      GLAB_CHECK_UPDATE: "false", GLAB_SEND_TELEMETRY: "false", GLAB_DEBUG_HTTP: "false",
    },
    shell: false, windowsHide: true, encoding: "utf8",
    timeout: 15_000, killSignal: "SIGKILL", maxBuffer: 128 * 1024,
  });
  return stdout;
}

function object(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

function samePath(project: string, node: unknown): boolean {
  return object(node) && validProject(node.fullPath) &&
    node.fullPath.toLowerCase() === project.toLowerCase();
}

function shaOf(value: unknown) {
  return typeof value === "string" && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(value)
    ? value.toLowerCase() : "";
}

function status(value: unknown) {
  return typeof value === "string" && /^[a-z_]{1,64}$/i.test(value) ? value.toLowerCase() : "unknown";
}

function display(value: string, limit: number) {
  if (/(?:glpat-|glrt-|github_pat_|gh[pousr]_|Bearer\s+)[a-z0-9_.-]{12}/i.test(value)) return "[redacted]";
  return value.replace(/[\p{Cc}\p{Bidi_Control}\p{Zl}\p{Zp}]/gu, " ").trim()
    .slice(0, limit).replace(/[\uD800-\uDBFF]$/, "");
}

function itemOf(project: string, row: unknown): MergeItem {
  if (!object(row) || typeof row.iid !== "string" || !/^[1-9]\d*$/.test(row.iid) ||
      !Number.isSafeInteger(Number(row.iid)) || typeof row.draft !== "boolean" ||
      typeof row.conflicts !== "boolean" || typeof row.title !== "string" ||
      typeof row.sourceBranch !== "string" || typeof row.targetBranch !== "string" ||
      !samePath(project, row.targetProject) ||
      typeof row.updatedAt !== "string" || !Number.isFinite(Date.parse(row.updatedAt))) {
    throw new Error("Invalid merge request");
  }
  const source = display(row.sourceBranch, 255);
  const target = display(row.targetBranch, 255);
  const sha = shaOf(row.diffHeadSha);
  const head = row.headPipeline;
  // A queued rebuild or merged-results pipeline can refer to a different commit.
  // Never present its status or link as evidence about the source SHA.
  const current = sha && object(head) && shaOf(head.sha) === sha ? head : null;
  const id = current && samePath(project, current.project) && typeof current.id === "string"
    ? Number(/^gid:\/\/gitlab\/Ci::Pipeline\/([1-9]\d*)$/.exec(current.id)?.[1]) : NaN;
  const mergeStatus = status(row.detailedMergeStatus);
  const sameProject = object(row.sourceProject) && validProject(row.sourceProject.fullPath)
    ? source === row.sourceBranch && target === row.targetBranch && samePath(project, row.sourceProject)
    : undefined;
  return {
    iid: Number(row.iid), title: display(row.title, 200), source, target, sha,
    updatedAt: new Date(row.updatedAt).toISOString(),
    draft: row.draft || mergeStatus === "draft_status",
    conflict: row.conflicts || mergeStatus === "conflict",
    sameProject, mergeStatus,
    pipeline: status(current?.status),
    pipelineId: Number.isSafeInteger(id) ? id : null,
  };
}

type Issue = NonNullable<ProjectSnapshot["issue"]>;

function failed(project: string, issue: Issue): ProjectSnapshot {
  return { project, issue, truncated: false, items: [] };
}

async function readProject(project: string, request: typeof getProject): Promise<ProjectSnapshot> {
  try {
    const result: unknown = JSON.parse(await request(project));
    if (!object(result) || result.errors || !object(result.data) ||
        !object(result.data.project) || !samePath(project, result.data.project)) {
      return failed(project, "unavailable");
    }
    const list = result.data.project.mergeRequests;
    if (!object(list) || !object(list.pageInfo) || typeof list.pageInfo.hasNextPage !== "boolean" ||
        !Array.isArray(list.nodes) || list.nodes.length > 12) return failed(project, "unavailable");
    const items = list.nodes.map(row => itemOf(project, row));
    if (new Set(items.map(row => row.iid)).size !== items.length) return failed(project, "unavailable");
    return { project, issue: null, truncated: list.pageInfo.hasNextPage, items };
  } catch (error) {
    // Never expose CLI output, command lines, paths or parse errors over RPC.
    if (object(error) && error.code === "ENOENT") return failed(project, "missing-cli");
    if (object(error) && (error.killed || error.code === "ETIMEDOUT")) return failed(project, "timeout");
    return failed(project, "unavailable");
  }
}

async function refresh(config: typeof readProjects, request: typeof getProject): Promise<DispatchSnapshot> {
  const checkedAt = new Date().toISOString();
  let paths: string[];
  try {
    paths = await config();
  } catch {
    return { checkedAt, projects: [failed("Configuration", "invalid")] };
  }
  const projects: ProjectSnapshot[] = [];
  // Two active CLI processes at most, preserving configured order.
  let next = 0;
  async function worker() {
    while (next < paths.length) {
      const index = next++;
      projects[index] = await readProject(paths[index], request);
    }
  }
  await Promise.all([worker(), worker()]);
  return { checkedAt, projects };
}

export function createDispatch(config = readProjects, request = getProject) {
  let pending: Promise<DispatchSnapshot> | undefined;
  return () => {
    pending ??= refresh(config, request).finally(() => { pending = undefined; });
    return pending;
  };
}
