import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createDispatch } from "../server/gitlab.ts";
import { readProjects } from "../server/projects.ts";
import { validProject } from "../shared/project.ts";

const project = "studio/team/app";
const sha = "a".repeat(40);
const projectRef = { fullPath: project };
const pipeline = { id: "gid://gitlab/Ci::Pipeline/123", status: "SUCCESS", sha, project: projectRef };
const row = {
  iid: "45", title: "Review text", sourceBranch: "feat/dispatch", targetBranch: "main",
  updatedAt: "2026-03-10T09:00:00Z", draft: false, conflicts: false, diffHeadSha: sha,
  sourceProject: projectRef, targetProject: projectRef,
  detailedMergeStatus: "NOT_APPROVED", headPipeline: pipeline,
};

function response(nodes = [row], hasNextPage = false, fullPath = project) {
  const mergeRequests = { nodes, pageInfo: { hasNextPage } };
  return JSON.stringify({ data: { project: { fullPath, mergeRequests } } });
}

async function load(body) {
  const { snapshot: read } = createDispatch(async () => [project], async () => body);
  const { projects, checkedAt } = await read();
  assert.equal(new Date(checkedAt).toISOString(), checkedAt);
  return projects[0];
}

test("daemon allowlist is opt-in, bounded and rejects URL, option and traversal input", async () => {
  const read = text => readProjects({ PASEO_DISPATCH_PROJECTS: text });
  assert.deepEqual(await read("  "), []);
  assert.deepEqual(await read(" Studio/team/App,studio/team/app, team/other "), ["Studio/team/App", "team/other"]);
  const six = Array.from({ length: 6 }, (_, i) => "team/app-" + i);
  assert.deepEqual(await read(six.join(",")), six);
  for (const text of [
    "team", "a//b", "a/.git", "a/../x", "one/two.git", "-h/x", "a/b?state=merged",
    "https://gitlab.com/a/b", "a/%2Fx", "a/b\nx/y", "a/x, ", "a/b;$VAR",
    [...six, project].join(","), "a/" + "x".repeat(254), " ".repeat(4097),
  ]) await assert.rejects(read(text));
  assert.equal(validProject("a/" + "x".repeat(253)), true);
  for (const value of [42, null, ["a/b"], "a/b.atom", "a/b.", "a/b\u202E", "a/b\\c", "a/b#main"])
    assert.equal(validProject(value), false);
});

test("the optional file is confined to the daemon home and invalid configurations are not echoed", async t => {
  const home = await mkdtemp(join(tmpdir(), "dispatch-home-"));
  t.after(() => rm(home, { recursive: true, force: true }));
  const dir = join(home, ".paseo", "plugin-data", "otherhours-dispatch");
  const path = join(dir, "projects.json");
  const read = (env = {}) => readProjects(env, home);
  assert.deepEqual(await read(), []);
  await mkdir(dir, { recursive: true });
  await writeFile(path, JSON.stringify([project]));
  assert.deepEqual(await read(), [project]);
  assert.deepEqual(await read({ PASEO_HOME: "~/.paseo" }), [project]);
  assert.deepEqual(await read({ PASEO_DISPATCH_PROJECTS: "" }), []);
  assert.deepEqual(await read({ PASEO_DISPATCH_PROJECTS: "other/project" }), ["other/project"]);
  let calls = 0;
  const { snapshot } = createDispatch(read, async () => { calls++; return response(); });
  for (const invalid of ["not-json", "{}", '["sensitive/project",false]', " ".repeat(4097)]) {
    await writeFile(path, invalid);
    assert.deepEqual((await snapshot()).projects, [
      { project: "Configuration", issue: "invalid", truncated: false, items: [] },
    ]);
  }
  assert.equal(calls, 0);
  if (process.platform !== "win32") {
    await rm(path);
    await writeFile(join(home, "elsewhere"), JSON.stringify([project]));
    await symlink(join(home, "elsewhere"), path);
    await assert.rejects(read());
  }
});

test("the snapshot exposes only the approved fields and surfaces the GitLab approval blocker", async () => {
  const result = await load(response([{ ...row, description: "private", author: { email: "private" } }], true));
  assert.deepEqual(result, {
    project, issue: null, truncated: true,
    items: [{
      iid: 45, title: row.title, source: row.sourceBranch, target: "main", sameProject: true,
      updatedAt: "2026-03-10T09:00:00.000Z", sha, draft: false, conflict: false,
      mergeStatus: "not_approved", pipeline: "success", pipelineId: 123,
    }],
  });
  assert.deepEqual(await load(response([])), { project, issue: null, truncated: false, items: [] });
});

test("fork heads cannot imply branch stacks or create a pipeline link under the wrong project", async () => {
  const fork = { fullPath: "fork/app" };
  const [item] = (await load(response([{
    ...row, sourceProject: fork, headPipeline: { ...pipeline, project: fork, status: "FAILED" },
    detailedMergeStatus: "CONFLICT", draft: true,
  }]))).items;
  assert.equal(item.sameProject, false);
  assert.equal(item.pipeline, "failed");
  assert.equal(item.pipelineId, null);
  assert.equal(item.draft, true);
  assert.equal(item.conflict, true);
});

test("only the validated pipeline owner and a safe GitLab ID permit links", async () => {
  for (const change of [
    { project: null }, { project: {} }, { project: { fullPath: project + "/app" } },
    { project: { fullPath: "fork/app" } }, { project: { fullPath: "https://gitlab.com/" + project } },
    { id: "gid://gitlab/Ci::Job/123" }, { id: "gid://gitlab/Ci::Pipeline/123?extra" },
    { id: "gid://gitlab/Ci::Pipeline/0" }, { id: "gid://gitlab/Ci::Pipeline/9007199254740993" },
  ]) {
    const [item] = (await load(response([{
      ...row, sourceProject: null, headPipeline: { ...pipeline, ...change },
    }]))).items;
    assert.equal(item.pipelineId, null);
    assert.equal(item.sameProject, undefined);
  }
  // GitLab can also run a fork's code on a pipeline owned by the target.
  const [parentRun] = (await load(response([{
    ...row, sourceProject: { fullPath: "fork/app" },
    headPipeline: { ...pipeline, project: { fullPath: project.toUpperCase() } },
  }]))).items;
  assert.equal(parentRun.sameProject, false);
  assert.equal(parentRun.pipelineId, 123);
});

test("stale, hidden and unverified head pipelines never count as current", async () => {
  for (const change of [
    { headPipeline: null }, { diffHeadSha: null }, { diffHeadSha: "short" },
    { headPipeline: { ...pipeline, sha: "b".repeat(40) } },
    { headPipeline: { ...pipeline, sha: "", status: "FAILED" } },
    { headPipeline: { ...pipeline, sha: "b".repeat(40), status: "CANCELED" } },
    { diffHeadSha: "a".repeat(41), headPipeline: { ...pipeline, sha: "a".repeat(41) } },
  ]) {
    const [item] = (await load(response([{ ...row, ...change }]))).items;
    assert.equal(item.pipeline, "unknown");
    assert.equal(item.pipelineId, null);
  }
});

test("display values are bounded and control characters cannot alter direction or lines", async () => {
  const [item] = (await load(response([{
    ...row, title: "\u202EHello\nworld\u2028now\u2029" + "x".repeat(250), sourceBranch: "a".repeat(270),
    targetBranch: "Bearer " + "x".repeat(16), detailedMergeStatus: null,
  }]))).items;
  assert.equal(item.title.length, 200);
  assert.ok(item.title.startsWith("Hello world now "));
  assert.equal(item.source.length, 255);
  assert.equal(item.target, "[redacted]");
  assert.equal(item.sameProject, false);
  assert.equal(item.mergeStatus, "unknown");
});

test("partial GraphQL errors, duplicate IDs and invalid responses never look like a clean queue", async () => {
  const ok = JSON.parse(response());
  for (const body of [
    "invalid", "null", '{"data":{"project":null}}', response([], false, "new/redirect"),
    JSON.stringify({ ...ok, errors: [{ message: "secret" }] }),
    response([row, row]), response(Array(13).fill(row)), response([{ ...row, iid: "1.2" }]),
    response([{ ...row, targetProject: { fullPath: "other/app" } }]),
    response([{ ...row, updatedAt: "missing" }]), response([{ ...row, draft: null }]),
  ]) {
    assert.deepEqual(await load(body), { project, issue: "unavailable", truncated: false, items: [] });
  }
});

test("concurrent clients share one bounded refresh, preserve order, and do not cache error details", async () => {
  const names = ["g/a", "g/b", "g/c", "g/d", "g/e"];
  let active = 0;
  let peak = 0;
  let calls = 0;
  const { snapshot } = createDispatch(async () => names, async name => {
    active++;
    calls++;
    peak = Math.max(peak, active);
    await new Promise(resolve => setTimeout(resolve, name === names[0] ? 10 : 1));
    active--;
    if (name === "g/b") throw Object.assign(new Error("private path"), { code: "ENOENT" });
    if (name === "g/c") throw Object.assign(new Error("private stderr"), { killed: true });
    if (name === "g/d") throw new Error("private output");
    return response([], false, name);
  });
  assert.equal(calls, 0);
  const [a, b] = await Promise.all([snapshot(), snapshot()]);
  assert.equal(a, b);
  assert.equal(peak, 2);
  assert.equal(calls, names.length);
  assert.deepEqual(a.projects.map(p => p.project), names);
  assert.deepEqual(a.projects.map(p => p.issue), [null, "missing-cli", "timeout", "unavailable", null]);
  assert.doesNotMatch(JSON.stringify(a), /private/);
  await snapshot();
  assert.equal(calls, 2 * names.length);
});

test("disposing Dispatch cancels in-flight checks and never starts queued projects", async () => {
  const lifetime = new AbortController();
  const started = Promise.withResolvers();
  const calls = [];
  const { snapshot: check } = createDispatch(async () => ["g/a", "g/b", "g/c"], (name, signal) => {
    calls.push(name);
    if (calls.length === 2) started.resolve();
    return new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true }));
  }, lifetime.signal);
  const first = check();
  const second = check();
  await started.promise;
  lifetime.abort();
  await assert.rejects(first, { name: "AbortError" });
  await assert.rejects(second, { name: "AbortError" });
  await assert.rejects(check(), { name: "AbortError" });
  assert.deepEqual(calls, ["g/a", "g/b"]);
});

const failedPipeline = { ...pipeline, status: "FAILED" };
const failedMR = { ...row, headPipeline: failedPipeline, state: "opened" };
const target = { projectIndex: 0, expectedProject: project, sha, iid: 45, pipelineId: 123 };
const job = {
  id: "gid://gitlab/Ci::Build/765", name: "test", stage: { name: "verify" }, status: "FAILED",
  allowFailure: false, retried: false, exitCode: 2, project: projectRef, pipeline: { id: failedPipeline.id },
};

function details(nodes = [job]) {
  return { data: { project: {
    ...projectRef,
    mergeRequest: structuredClone(failedMR),
    pipeline: { ...failedPipeline, jobs: { pageInfo: { hasNextPage: false }, nodes } },
  } } };
}

function investigation(body, config = async () => [project], mr = failedMR) {
  const calls = [];
  const inbox = createDispatch(config, async (name, signal, lookup) => {
    if (!lookup) return response([mr]);
    calls.push({ name, lookup });
    if (typeof body === "function") return body(signal);
    return JSON.stringify(body);
  });
  return { ...inbox, calls };
}

test("job checks are opt-in and require a host-issued failed pipeline and a live project grant", async () => {
  let paths = [project];
  const { snapshot, failures, calls } = investigation(details(), async () => paths);
  assert.equal((await failures(target)).issue, "stale");
  await snapshot();
  for (const change of [
    { projectIndex: 1 }, { expectedProject: "fork/app" }, { expectedProject: "--host/other" },
    { iid: 1 }, { pipelineId: 456 }, { sha: "f".repeat(40) },
  ]) assert.equal((await failures({ ...target, ...change })).issue, "stale");
  paths = ["other/app", project];
  assert.equal((await failures(target)).issue, "stale");
  paths = [];
  await snapshot();
  paths = [project];
  assert.equal((await failures(target)).issue, "stale");
  assert.deepEqual(calls, []);
  await snapshot();
  assert.equal((await failures(target)).issue, null);
  assert.deepEqual(calls, [{ name: project, lookup: target }]);
  assert.notEqual(calls[0].lookup, target);
  for (const change of [
    { status: "SUCCESS" }, { project: { fullPath: "fork/app" } }, { sha: "e".repeat(40) },
  ]) {
    const check = investigation(details(), undefined, {
      ...failedMR, headPipeline: { ...failedPipeline, ...change },
    });
    await check.snapshot();
    assert.equal((await check.failures(target)).issue, "stale");
    assert.equal(check.calls.length, 0);
  }
});

test("failed jobs are bounded and display-only, blocking jobs sort first", async () => {
  const body = details([
    { ...job, id: "gid://gitlab/Ci::Bridge/4", allowFailure: true, exitCode: null,
      name: "glpat-" + "x".repeat(15), stage: null },
    { ...job, name: "\u202Everify\n" + "a".repeat(150), stage: { name: "test\n" + "b".repeat(100) },
      failureMessage: "SENSITIVE", trace: "SENSITIVE", webUrl: "https://SENSITIVE" },
  ]);
  body.data.project.pipeline.jobs.pageInfo.hasNextPage = true;
  const app = investigation(body);
  await app.snapshot();
  const result = await app.failures(target);
  assert.deepEqual(result, { issue: null, truncated: true, jobs: [
    { id: 765, name: "verify " + "a".repeat(93), stage: "test " + "b".repeat(43), allowed: false, exitCode: 2 },
    { id: 4, name: "[redacted]", stage: "", allowed: true },
  ] });
  const empty = investigation(details([]));
  await empty.snapshot();
  assert.deepEqual(await empty.failures(target), { issue: null, truncated: false, jobs: [] });
});

test("a moved MR, changed pipeline or foreign SHA never returns obsolete jobs", async () => {
  for (const change of [
    { iid: "99" }, { state: "closed" }, { targetProject: null }, { diffHeadSha: "b".repeat(40) },
    { headPipeline: null }, { headPipeline: pipeline },
    { headPipeline: { ...failedPipeline, id: "gid://gitlab/Ci::Pipeline/99" } },
    { headPipeline: { ...failedPipeline, project: { fullPath: "fork/app" } } },
    { headPipeline: { ...failedPipeline, sha: "a".repeat(41) } },
  ]) {
    const body = details();
    Object.assign(body.data.project.mergeRequest, change);
    const app = investigation(body);
    await app.snapshot();
    assert.deepEqual(await app.failures(target), { issue: "stale", jobs: [], truncated: false });
  }
  for (const change of [{ status: "RUNNING" }, { id: "123" }, { project: null }, { sha: "b".repeat(40) }]) {
    const body = details();
    Object.assign(body.data.project.pipeline, change);
    const app = investigation(body);
    await app.snapshot();
    assert.equal((await app.failures(target)).issue, "stale");
  }
});

test("malformed, unauthorized and retried jobs fail closed without exposing raw data", async () => {
  const changes = [
    { id: "gid://gitlab/Ci::Pipeline/10" }, { id: "gid://gitlab/Ci::Build/1?token=SENSITIVE" },
    { id: "gid://gitlab/Ci::Build/9007199254740993" }, { id: "gid://gitlab/Ci::Build/0" },
    { project: { fullPath: "fork/app" } }, { pipeline: { id: "gid://gitlab/Ci::Pipeline/200" } },
    { status: "SUCCESS" }, { retried: true }, { retried: null }, { allowFailure: "false" }, { name: null },
  ];
  for (const body of [
    ...changes.map(change => details([{ ...job, ...change }])), details([job, job]),
    details(Array.from({ length: 6 }, (_, i) => ({ ...job, id: "gid://gitlab/Ci::Build/" + (i + 1) }))),
    { ...details(), errors: [{ message: "SENSITIVE" }] }, () => "SENSITIVE", () => { throw new Error("SENSITIVE"); },
  ]) {
    const app = investigation(body);
    await app.snapshot();
    assert.deepEqual(await app.failures(target), { issue: "unavailable", jobs: [], truncated: false });
  }
});

test("one investigation at a time, duplicate reads shared, refreshed or revoked grants invalidate late replies", async () => {
  for (const revoke of [false, true]) {
    const wait = Promise.withResolvers();
    const started = Promise.withResolvers();
    let paths = [project];
    const app = createDispatch(async () => paths, async (_p, _signal, lookup) => {
      if (!lookup) return response([failedMR, { ...failedMR, iid: "46" }]);
      started.resolve();
      return wait.promise;
    });
    await app.snapshot();
    const first = app.failures(target);
    const repeat = app.failures({ ...target });
    await started.promise;
    assert.equal((await app.failures({ ...target, iid: 46 })).issue, "busy");
    if (revoke) paths = [];
    const refresh = revoke ? undefined : app.snapshot();
    wait.resolve(JSON.stringify(details()));
    const a = await first;
    assert.equal(a.issue, "stale");
    assert.equal(a, await repeat);
    await refresh;
  }
});

test("disposing Dispatch aborts the outstanding job check and permits no further reads", async () => {
  const lifetime = new AbortController();
  const started = Promise.withResolvers();
  const app = createDispatch(async () => [project], async (_p, signal, lookup) => {
    if (!lookup) return response([failedMR]);
    started.resolve();
    return new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true }));
  }, lifetime.signal);
  await app.snapshot();
  const pending = app.failures(target);
  await started.promise;
  lifetime.abort();
  await assert.rejects(pending, { name: "AbortError" });
  await assert.rejects(app.failures(target), { name: "AbortError" });
});
