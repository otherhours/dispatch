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

export type FailureRequest = {
  projectIndex: number;
  expectedProject: string;
  iid: number;
  pipelineId: number;
  sha: string;
};

export type FailedJob = {
  id: number;
  name: string;
  stage: string;
  allowed: boolean;
  exitCode?: number;
};

export const maxFailedJobs = 5;

export type FailureResult = {
  issue: "stale" | "unavailable" | "busy" | null;
  truncated: boolean;
  jobs: FailedJob[];
};
