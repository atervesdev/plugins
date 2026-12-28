export const PLUGIN_ID = "aterves.git";

export type GitSyncState =
  | "synced"
  | "ahead"
  | "behind"
  | "diverged"
  | "no_upstream"
  | "no_remote";

export interface GitFileStatus {
  relPath: string;
  indexStatus: string;
  worktreeStatus: string;
  badge: string;
}

export interface GitStatusDto {
  isRepo: boolean;
  gitAvailable: boolean;
  repoRoot: string;
  branch: string;
  upstream: string;
  hasRemote: boolean;
  remoteUrl: string;
  syncState: GitSyncState;
  ahead: number;
  behind: number;
  stagedCount: number;
  modifiedCount: number;
  untrackedCount: number;
  lastCheckedUnix: number | null;
  files: GitFileStatus[];
}

export interface GitCommitDto {
  hash: string;
  shortHash: string;
  author: string;
  date: string;
  message: string;
}

export interface GitStashDto {
  stashRef: string;
  date: string;
  message: string;
}

export interface GlobalGitConfigDto {
  gitAvailable: boolean;
  version: string;
  userName: string;
  userEmail: string;
  defaultBranch: string;
  credentialHelper: string;
}

export interface GitPushResultDto {
  output: string;
  status: GitStatusDto;
}

export interface GitCommitResultDto {
  output: string;
  pushOutput: string | null;
  pushError: string | null;
  status: GitStatusDto;
}

export interface GitignoreUpdateDto {
  content: string;
  addedCount: number;
}

export const EMPTY_GIT_STATUS: GitStatusDto = {
  isRepo: false,
  gitAvailable: false,
  repoRoot: "",
  branch: "",
  upstream: "",
  hasRemote: false,
  remoteUrl: "",
  syncState: "no_remote",
  ahead: 0,
  behind: 0,
  stagedCount: 0,
  modifiedCount: 0,
  untrackedCount: 0,
  lastCheckedUnix: null,
  files: [],
};
