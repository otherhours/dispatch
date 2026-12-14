import assert from "node:assert/strict";
import test from "node:test";
import { budgetAgeMs, readBudget } from "../../shared/orchestrator/budget.ts";
import { preview } from "../../server/orchestrator/preview.ts";
import { remaining } from "../../server/orchestrator/router.ts";

const now = Date.parse("2026-12-13T11:00:00Z");
const reading = (value, enteredAt = now) => ({ value, enteredAt });

test("blank values stay unknown, zero is explicit and Codex only excludes all Antigravity input", () => {
  const data = { codex: reading("0"), antigravity: reading("100") };
  const expected = { provider: "codex", remainingPct: 0, fetchedAt: new Date(now).toISOString() };
  assert.deepEqual(readBudget(data, true, now).limits, [expected]);
  assert.deepEqual(readBudget(data, false, now).limits, [
    expected, { ...expected, provider: "antigravity", remainingPct: 100 },
  ]);
  assert.equal(readBudget({ ...data, antigravity: reading("bad") }, true, now).invalid, false);
  assert.deepEqual(readBudget({ codex: reading("") }, false, now).limits, []);
  assert.deepEqual(readBudget({}, true, now).limits, []);
});

test("malformed or out of range input cannot become a partial budget", () => {
  for (const value of ["-1", "101", "1.5", "42%", "1e1", "0x0", "  ", "10\n", "PRIVATE"]) {
    const budget = readBudget({ codex: reading(value), antigravity: reading("66") }, false, now);
    assert.ok(budget.invalid && budget.errors.codex && !budget.limits.length);
    assert.ok(!JSON.stringify(budget).includes("PRIVATE"));
  }
});

test("each provider expires at its own entry time, even across retries and other edits", () => {
  const data = { codex: reading("80", now - 30_000), antigravity: reading("8") };
  const cutoff = now - 30_000 + 15 * 60_000;
  const first = readBudget(data, false, now);
  assert.equal(first.expiresAt, cutoff);
  assert.equal(budgetAgeMs, 15 * 60_000);
  const retry = readBudget({ ...data, antigravity: reading("30", now + 1000) }, false, cutoff - 1);
  assert.equal(retry.limits[0].fetchedAt, first.limits[0].fetchedAt);
  assert.equal(remaining("codex", "any", retry.limits, cutoff - 1), 80);
  assert.equal(remaining("codex", "any", retry.limits, cutoff), null);
  assert.match(readBudget(data, false, cutoff).errors.codex, /Expired/);
  assert.ok(readBudget(data, false, now - 1).invalid);
});

test("manual budget guides only eligible unpinned roles and never queries the usage service", async () => {
  const profiles = [{ id: "otherhours-reviewer", name: "Reviewer", provider: "antigravity" }];
  const entries = [
    { provider: "codex", status: "ready", modes: [{ id: "auto" }], models: [{ id: "gpt-6-sol" }] },
    { provider: "antigravity", status: "ready", modes: [{ id: "default" }], models: [{ id: "visual", isDefault: true }] },
  ];
  let reads = 0;
  const paseo = {
    config: { get: async () => ({ config: { agentProfiles: profiles } }) },
    providers: {
      waitForReady: async () => ({ entries }),
      listUsage: async () => { reads++; throw new Error("Unexpected account lookup"); },
    },
  };
  async function review(google, codex = "75", codexOnly = false) {
    const measured = Date.now();
    const { limits } = readBudget({
      antigravity: reading(google, measured), codex: reading(codex, measured),
    }, codexOnly, measured);
    const result = await preview({ intent: "review", complexity: "standard", codexOnly, limits }, { paseo });
    return result.stages[0][0];
  }
  assert.equal((await review("11")).provider, "antigravity/visual");
  const low = await review("10");
  assert.equal(low.provider, "codex/gpt-6-sol");
  assert.equal(low.remainingPct, 75);
  assert.equal(low.fallback.remainingPct, 10);
  profiles[0].model = "visual";
  assert.equal((await review("10")).provider, "antigravity/visual");
  assert.equal((await review("0")).provider, "codex/gpt-6-sol");
  assert.match((await review("80", "0", true)).blocked, /quota exhausted/);
  assert.equal(reads, 0);
});
