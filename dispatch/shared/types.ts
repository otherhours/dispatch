export type MergeItem = {
  iid: number;
  title: string;
  source: string;
  target: string;
  sameProject?: boolean;
  sha: string;
  updatedAt: string;
  draft: boolean;
  conflict: boolean;
  mergeStatus: string;
  pipeline: string;
  pipelineId: number | null;
};

export type ProjectSnapshot = {
  project: string;
  issue: "unavailable" | "missing-cli" | "timeout" | "invalid" | null;
  truncated: boolean;
  items: MergeItem[];
};

export type DispatchSnapshot = {
  checkedAt: string;
  projects: ProjectSnapshot[];
};
