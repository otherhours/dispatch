// Only aggregate, explicitly rated outcomes. No prompts, session IDs or direct log access.
import { maxEvidenceRows, maxSamples, type Evidence, type Provider, type Role } from "../../shared/orchestrator/routing.ts";
const minSamples = 5;
const maxAge = 90 * 24 * 60 * 60 * 1000;

function key(provider: Provider, model: string, role: Role) {
  return JSON.stringify([provider, model, role]);
}

function rating(row: Evidence, now: number) {
  const { firstPass, reworked, failed, updatedAt } = row;
  if (![firstPass, reworked, failed].every(n => Number.isSafeInteger(n) && n >= 0)) return;
  const samples = firstPass + reworked + failed;
  const age = now - Date.parse(updatedAt);
  if (samples < minSamples || samples > maxSamples || !Number.isFinite(age) || age < 0 || age > maxAge) return;
  // Five neutral observations temper small samples. A reworked success is neutral.
  const adjustment = Math.round(24 * (firstPass - failed) / (samples + minSamples));
  return { firstPass, reworked, failed, samples, adjustment };
}

export function scorecard(rows: readonly Evidence[] = [], now: number) {
  const scores = new Map<string, ReturnType<typeof rating>>();
  if (rows.length <= maxEvidenceRows) {
    for (const row of rows) {
      const id = key(row.provider, row.model, row.role);
      // Duplicates are ambiguous. Ignore every copy, independent of row ordering.
      scores.set(id, scores.has(id) ? undefined : rating(row, now));
    }
  }
  return (provider: Provider, model: string, role: Role) => scores.get(key(provider, model, role));
}
