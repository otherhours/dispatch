// Shared by the SDK validation boundary and the dependency-free planner.
export const intents = ["answer", "investigate", "plan", "design", "change", "review", "verify"] as const;
export const complexities = ["small", "standard", "complex"] as const;
export const providers = ["codex", "antigravity"] as const;
export const roles = ["Explorer", "Architect", "Builder", "Designer", "Reviewer", "Verifier"] as const;
export type Provider = typeof providers[number];
export type Role = typeof roles[number];
export const modelId = /^[a-z0-9][a-z0-9._:/+-]{0,159}$/i;
// The draft selector takes a single Codex ID. Never substitute provider paths or aliases.
export const draftModelId = /^(?!(?:auto|default|unknown)$)[a-z0-9][a-z0-9._+-]{0,159}$/i;
export const suggestionIds = ["build", "complex-build", "investigate", "plan", "review", "design", "verify"] as const;
export type SuggestionId = typeof suggestionIds[number];
export const destinationId = /^(?:codex|antigravity)\/[a-zA-Z0-9][a-zA-Z0-9._:/+-]{0,159}$/;
export const maxEvidenceRows = 50;
export const maxSamples = 1_000_000;
export const maxRepairRounds = 2;

export type Evidence = {
  provider: Provider;
  model: string;
  role: Role;
  firstPass: number;
  reworked: number;
  failed: number;
  updatedAt: string;
};
