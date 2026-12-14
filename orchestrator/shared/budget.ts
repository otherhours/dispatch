import { providers, type Provider } from "./routing.ts";

export const budgetAgeMs = 15 * 60_000;
export type BudgetEntry = { value: string; enteredAt: number };
export type BudgetFields = Partial<Record<Provider, BudgetEntry>>;

// A missing value is unknown. A submitted zero excludes the provider.
// Keep the original entry time even when another field changes or a preview is retried.
export function readBudget(fields: BudgetFields, codexOnly: boolean, now: number) {
  const limits: { provider: Provider; remainingPct: number; fetchedAt: string }[] = [];
  const errors: Partial<Record<Provider, string>> = {};
  let expiresAt: number | undefined;
  for (const provider of providers) {
    if (codexOnly && provider !== "codex") continue;
    const entry = fields[provider];
    if (!entry?.value) continue;
    if (!/^(?:100|[1-9]?[0-9])$/.test(entry.value)) {
      errors[provider] = "Enter a whole number from 0 to 100.";
      continue;
    }
    const until = entry.enteredAt + budgetAgeMs;
    if (!Number.isFinite(until) || now < entry.enteredAt || now >= until) {
      errors[provider] = "Expired. Re-enter the current value or clear it.";
      continue;
    }
    expiresAt = Math.min(expiresAt ?? until, until);
    limits.push({ provider, remainingPct: Number(entry.value), fetchedAt: new Date(entry.enteredAt).toISOString() });
  }
  const invalid = Object.keys(errors).length > 0;
  return { errors, invalid, expiresAt, limits: invalid ? [] : limits };
}
