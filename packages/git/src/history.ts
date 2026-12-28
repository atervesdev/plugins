import { getAtervesSdk } from "@aterves/plugin-sdk";
import { repoCwd, runGit } from "./core";
import type { GitCommitDto, GitStashDto } from "./types";

export async function getGitDiff(
  workspaceId: string,
  relPath?: string,
  staged = false,
  relDir?: string
): Promise<string> {
  if (!getAtervesSdk().runtime.isTauri()) return "";
  const args = ["diff"];
  if (staged) args.push("--staged");
  if (relPath) args.push("--", relPath);
  const res = await runGit(args, repoCwd(workspaceId, relDir));
  return res.success ? res.stdout : "";
}

export async function getGitLog(
  workspaceId: string,
  limit = 40,
  relDir?: string
): Promise<GitCommitDto[]> {
  if (!getAtervesSdk().runtime.isTauri()) return [];
  const res = await runGit(
    [
      "log",
      `-${Math.max(1, Math.min(200, limit))}`,
      "--pretty=format:%H%x1f%h%x1f%an%x1f%cr%x1f%s",
    ],
    repoCwd(workspaceId, relDir)
  );
  if (!res.success || !res.stdout.trim()) return [];
  const commits: GitCommitDto[] = [];
  for (const line of res.stdout.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const [hash, shortHash, author, date, message] = line.split("\x1f");
    if (hash) {
      commits.push({
        hash,
        shortHash: shortHash || hash.slice(0, 7),
        author: author || "",
        date: date || "",
        message: message || "",
      });
    }
  }
  return commits;
}

export async function getGitCommitDiff(
  workspaceId: string,
  commitHash: string,
  relDir?: string
): Promise<string> {
  if (!getAtervesSdk().runtime.isTauri() || !commitHash) return "";
  const res = await runGit(
    ["show", "--stat", "--patch", commitHash],
    repoCwd(workspaceId, relDir)
  );
  return res.success ? res.stdout : "";
}

export async function listGitStashes(
  workspaceId: string,
  relDir?: string
): Promise<GitStashDto[]> {
  if (!getAtervesSdk().runtime.isTauri()) return [];
  const res = await runGit(
    ["stash", "list", "--pretty=format:%gd%x1f%cr%x1f%gs"],
    repoCwd(workspaceId, relDir)
  );
  if (!res.success || !res.stdout.trim()) return [];
  const list: GitStashDto[] = [];
  for (const line of res.stdout.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const [stashRef, date, message] = line.split("\x1f");
    if (stashRef) {
      list.push({ stashRef, date: date || "", message: message || "" });
    }
  }
  return list;
}

export async function getGitStashDiff(
  workspaceId: string,
  stashRef: string,
  relDir?: string
): Promise<string> {
  if (!getAtervesSdk().runtime.isTauri() || !stashRef) return "";
  const res = await runGit(
    ["stash", "show", "-p", stashRef],
    repoCwd(workspaceId, relDir)
  );
  return res.success ? res.stdout : "";
}
