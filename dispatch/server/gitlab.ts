import { display } from "../shared/display.ts";
import { execFile } from "node:child_process";
import { homedir } from "node:os";
import { promisify } from "node:util";
import { validProject } from "../shared/project.ts";
import {
  maxFailedJobs, type DispatchSnapshot, type FailureRequest, type FailureResult,
  type FailedJob, type MergeItem, type ProjectSnapshot,
} from "../shared/types.ts";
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

// Fetch jobs only for the pipeline already verified in this project. If the MR
// now points at a new pipeline (including a fork's), do not follow it.
const failureQuery = `query DispatchFailures($project: ID!, $iid: String!, $pipeline: CiPipelineID!) {
  project(fullPath: $project) {
    fullPath
    mergeRequest(iid: $iid) {
      iid state diffHeadSha targetProject { fullPath }
      headPipeline { id sha status project { fullPath } }
    }
    pipeline(id: $pipeline) {
      id sha status project { fullPath }
      jobs(first: ${maxFailedJobs}, statuses: [FAILED], retried: false) {
        pageInfo { hasNextPage }
        nodes {
          id name status stage { name } allowFailure exitCode retried
          project { fullPath } pipeline { id }
        }
      }
    }
  }
}`;

async function getProject(project: string, signal?: AbortSignal, target?: FailureRequest) {
  const { stdout } = await execute("glab", [
    "api", "--hostname", "gitlab.com", "graphql",
    "--raw-field", "query=" + (target ? failureQuery : query),
    "--raw-field", "project=" + project,
    ...(target ? ["--raw-field", "iid=" + target.iid,
      "--raw-field", "pipeline=gid://gitlab/Ci::Pipeline/" + target.pipelineId] : []),
  ], {
    cwd: homedir(),
    env: {
      ...process.env,
      GITLAB_HOST: "gitlab.com", GITLAB_URI: "https://gitlab.com", GITLAB_URL: "https://gitlab.com",
      GLAB_CHECK_UPDATE: "false", GLAB_SEND_TELEMETRY: "false", GLAB_DEBUG_HTTP: "false",
    },
    shell: false, windowsHide: true, encoding: "utf8",
    signal, timeout: 15_000, killSignal: "SIGKILL", maxBuffer: 128 * 1024,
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

async function readProject(project: string, request: typeof getProject, signal?: AbortSignal): Promise<ProjectSnapshot> {
  try {
    const result: unknown = JSON.parse(await request(project, signal));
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

async function refresh(config: typeof readProjects, request: typeof getProject, signal?: AbortSignal): Promise<DispatchSnapshot> {
  signal?.throwIfAborted();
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
    while (!signal?.aborted && next < paths.length) {
      const index = next++;
      projects[index] = await readProject(paths[index], request, signal);
    }
  }
  await Promise.all([worker(), worker()]);
  signal?.throwIfAborted();
  return { checkedAt, projects };
}

function noJobs(issue: NonNullable<FailureResult["issue"]>): FailureResult {
  return { issue, jobs: [], truncated: false };
}

function parseFailures(body: string, target: FailureRequest): FailureResult {
  const result: unknown = JSON.parse(body);
  const { expectedProject: project, iid, sha, pipelineId } = target;
  if (!object(result) || result.errors || !object(result.data) ||
      !object(result.data.project) || !samePath(project, result.data.project)) return noJobs("unavailable");
  const mr = result.data.project.mergeRequest;
  if (!object(mr) || mr.iid !== String(iid) || !samePath(project, mr.targetProject) ||
      status(mr.state) !== "opened" || shaOf(mr.diffHeadSha) !== sha) return noJobs("stale");
  const head = mr.headPipeline;
  if (!object(head) || head.id !== "gid://gitlab/Ci::Pipeline/" + pipelineId ||
      !samePath(project, head.project) || shaOf(head.sha) !== sha || status(head.status) !== "failed")
    return noJobs("stale");
  const pipeline = result.data.project.pipeline;
  if (!object(pipeline) || pipeline.id !== head.id || !samePath(project, pipeline.project) ||
      shaOf(pipeline.sha) !== sha || status(pipeline.status) !== "failed") return noJobs("stale");
  const list = pipeline.jobs;
  if (!object(list) || !object(list.pageInfo) || typeof list.pageInfo.hasNextPage !== "boolean" ||
      !Array.isArray(list.nodes) || list.nodes.length > maxFailedJobs) return noJobs("unavailable");
  const jobs: FailedJob[] = [];
  for (const row of list.nodes) {
    if (!object(row) || !samePath(project, row.project) || !object(row.pipeline) ||
        row.pipeline.id !== head.id || status(row.status) !== "failed" || row.retried !== false ||
        typeof row.allowFailure !== "boolean" || typeof row.name !== "string" ||
        typeof row.id !== "string") return noJobs("unavailable");
    const id = Number(/^gid:\/\/gitlab\/Ci::(?:Build|Bridge|Job)\/([1-9]\d*)$/.exec(row.id)?.[1]);
    if (!Number.isSafeInteger(id) || jobs.some(job => job.id === id)) return noJobs("unavailable");
    const stage = object(row.stage) && typeof row.stage.name === "string" ? display(row.stage.name, 48) : "";
    const code = row.exitCode;
    jobs.push({
      id, name: display(row.name, 100) || "Unnamed job", stage, allowed: row.allowFailure,
      ...(typeof code === "number" && Number.isInteger(code) && code >= -2147483648 && code <= 2147483647
        ? { exitCode: code } : {}),
    });
  }
  jobs.sort((a, b) => Number(a.allowed) - Number(b.allowed));
  return { issue: null, truncated: list.pageInfo.hasNextPage, jobs };
}

export function createDispatch(config = readProjects, request = getProject, signal?: AbortSignal) {
  let targets: FailureRequest[] = [];
  let pending: Promise<DispatchSnapshot> | undefined;
  let investigation: { target: FailureRequest; result: Promise<FailureResult> } | undefined;

  function snapshot() {
    if (pending) return pending;
    // Discard all previous references, including on failed or empty refreshes.
    // Drain any outstanding job read before starting two project reads.
    targets = [];
    pending = (async () => {
      if (investigation) await investigation.result;
      const board = await refresh(config, request, signal);
      board.projects.forEach(({ project, items }, projectIndex) => {
        for (const { iid, pipeline, pipelineId, sha } of items) {
          if (pipeline === "failed" && pipelineId && sha)
            targets.push({ projectIndex, expectedProject: project, iid, pipelineId, sha });
        }
      });
      return board;
    })().finally(() => { pending = undefined; });
    return pending;
  }

  async function investigate(target: FailureRequest): Promise<FailureResult> {
    const authorized = async () => {
      const paths = await config();
      signal?.throwIfAborted();
      return targets.includes(target) && paths[target.projectIndex] === target.expectedProject;
    };
    try {
      if (!await authorized()) return noJobs("stale");
      const body = await request(target.expectedProject, signal, target);
      if (!await authorized()) return noJobs("stale");
      return parseFailures(body, target);
    } catch {
      signal?.throwIfAborted();
      return noJobs("unavailable");
    }
  }

  async function failures(input: FailureRequest): Promise<FailureResult> {
    signal?.throwIfAborted();
    // Never build a request from client data, even for a valid project path.
    const target = targets.find(t => t.projectIndex === input.projectIndex &&
      t.expectedProject === input.expectedProject && t.iid === input.iid &&
      t.sha === input.sha && t.pipelineId === input.pipelineId);
    if (!target) return noJobs("stale");
    if (investigation) return investigation.target === target ? investigation.result : noJobs("busy");
    const result = investigate(target).finally(() => { investigation = undefined; });
    investigation = { target, result };
    return result;
  };

  return { snapshot, failures };
}
