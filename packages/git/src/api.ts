import {
  getAtervesSdk,
  type PluginProcessCwd,
  type WorkspaceEntry,
} from "@aterves/plugin-sdk";
import {
  computeSyncState,
  dirCwd,
  emptyStatus,
  extractRepoNameFromUrl,
  joinRel,
  repoCwd,
  runGit,
} from "./core";
import {
  EMPTY_GIT_STATUS,
  PLUGIN_ID,
  type GitCommitResultDto,
  type GitFileStatus,
  type GitPushResultDto,
  type GitStatusDto,
} from "./types";

// Re-export split submodules so existing imports continue to work seamlessly.
export * from "./types";
export * from "./config";
export * from "./history";
export * from "./gitignoreApi";
export type { GitignoreTemplateDto } from "./gitignoreTemplates";

export async function getGitStatus(
  workspaceId: string,
  relDir?: string,
  lastCheckedUnix: number | null = null
): Promise<GitStatusDto> {
  const sdk = getAtervesSdk();
  if (!sdk.runtime.isTauri() || !workspaceId) return EMPTY_GIT_STATUS;

  const fsApi = sdk.createPluginFs(PLUGIN_ID);
  const repoRootRel = await fsApi
    .findEnclosing(workspaceId, ".git", relDir || "")
    .catch(() => null);
  if (repoRootRel === null) {
    return emptyStatus(true);
  }

  const cwd: PluginProcessCwd = {
    mode: "workspace",
    workspaceId,
    relDir: repoRootRel,
  };
  const statusRes = await runGit(
    ["status", "--porcelain=v1", "-b", "-uall"],
    cwd
  );
  if (!statusRes.binaryFound) return emptyStatus(false);
  if (!statusRes.success) return emptyStatus(true);

  const [remRes, urlRes] = await Promise.all([
    runGit(["remote"], cwd),
    runGit(["remote", "get-url", "origin"], cwd),
  ]);
  const hasRemote = remRes.success && remRes.stdout.trim().length > 0;
  const remoteUrl = hasRemote && urlRes.success ? urlRes.stdout.trim() : "";

  let branch = "";
  let upstream = "";
  let ahead = 0;
  let behind = 0;
  let stagedCount = 0;
  let modifiedCount = 0;
  let untrackedCount = 0;
  const files: GitFileStatus[] = [];

  const lines = statusRes.stdout.split(/\r?\n/);
  for (let idx = 0; idx < lines.length; idx += 1) {
    const line = lines[idx];
    if (idx === 0 && line.startsWith("## ")) {
      const header = line.slice(3);
      const splitIdx = header.indexOf("...");
      const mainPart = splitIdx >= 0 ? header.slice(0, splitIdx) : header;
      if (splitIdx >= 0) {
        const rest = header.slice(splitIdx + 3);
        const brIdx = rest.indexOf(" [");
        upstream = (brIdx >= 0 ? rest.slice(0, brIdx) : rest).trim();
      }
      branch = mainPart.replace(/^No commits yet on /, "").trim();
      let upstreamGone = false;
      const bStart = header.indexOf("[");
      const bEnd = bStart >= 0 ? header.indexOf("]", bStart) : -1;
      if (bStart >= 0 && bEnd > bStart) {
        const info = header.slice(bStart + 1, bEnd);
        for (const part of info.split(",")) {
          const p = part.trim();
          if (p === "gone") upstreamGone = true;
          else if (p.startsWith("ahead "))
            ahead = parseInt(p.slice(6).trim(), 10) || 0;
          else if (p.startsWith("behind "))
            behind = parseInt(p.slice(7).trim(), 10) || 0;
        }
      }
      if (upstreamGone) upstream = "";
      continue;
    }

    if (line.length < 4) continue;
    const x = line[0];
    const y = line[1];
    const rawPath = line.slice(3).trim();
    const renamedParts = rawPath.split(" -> ");
    const relPath = renamedParts[renamedParts.length - 1]
      .replace(/^"+|"+$/g, "")
      .replace(/\\/g, "/");

    let badge: string;
    if (x === "?" && y === "?") {
      untrackedCount += 1;
      badge = "?";
    } else {
      if (x !== " " && x !== "?") stagedCount += 1;
      if (y !== " " && y !== "?") modifiedCount += 1;
      if (x === "D" || y === "D") badge = "D";
      else if (x === "A") badge = "A";
      else if (x === "R") badge = "R";
      else if (x === "U" || y === "U") badge = "U";
      else badge = "M";
    }

    files.push({
      relPath,
      indexStatus: x,
      worktreeStatus: y,
      badge,
    });
  }

  return {
    isRepo: true,
    gitAvailable: true,
    repoRoot: repoRootRel,
    branch,
    upstream,
    hasRemote,
    remoteUrl,
    syncState: computeSyncState(hasRemote, upstream, ahead, behind),
    ahead,
    behind,
    stagedCount,
    modifiedCount,
    untrackedCount,
    lastCheckedUnix,
    files,
  };
}

export async function gitCheckRemote(
  workspaceId: string,
  relDir?: string
): Promise<GitStatusDto> {
  const sdk = getAtervesSdk();
  if (!sdk.runtime.isTauri() || !workspaceId) return EMPTY_GIT_STATUS;
  const cwd = repoCwd(workspaceId, relDir);
  const rem = await runGit(["remote"], cwd);
  const nowUnix = Math.floor(Date.now() / 1000);
  if (!rem.success || !rem.stdout.trim()) {
    return getGitStatus(workspaceId, relDir, nowUnix);
  }
  const fetched = await runGit(["fetch", "--prune"], cwd);
  if (!fetched.success) {
    throw new Error(fetched.stderr.trim() || "git fetch failed");
  }
  return getGitStatus(workspaceId, relDir, nowUnix);
}

export async function gitInitRepo(params: {
  workspaceId: string;
  relDir?: string;
  defaultBranch?: string;
  remoteUrl?: string;
  useGlobalConfig: boolean;
  localUserName?: string;
  localUserEmail?: string;
}): Promise<GitStatusDto> {
  const cwd = dirCwd(params.workspaceId, params.relDir);
  const branch = (params.defaultBranch || "main").trim() || "main";

  const initRes = await runGit(["init", "-b", branch], cwd);
  if (!initRes.success) {
    const fallback = await runGit(["init"], cwd);
    if (!fallback.success) {
      throw new Error(
        fallback.stderr.trim() || initRes.stderr.trim() || "git init failed"
      );
    }
    await runGit(["symbolic-ref", "HEAD", `refs/heads/${branch}`], cwd);
  }

  const cleanUrl = params.remoteUrl?.trim();
  if (cleanUrl) {
    const remRes = await runGit(["remote", "add", "origin", cleanUrl], cwd);
    if (!remRes.success) {
      throw new Error(remRes.stderr.trim() || "Failed to add remote origin");
    }
  }

  if (!params.useGlobalConfig) {
    const name = params.localUserName?.trim();
    const email = params.localUserEmail?.trim();
    if (name) await runGit(["config", "--local", "user.name", name], cwd);
    if (email) await runGit(["config", "--local", "user.email", email], cwd);
  }

  return getGitStatus(params.workspaceId, params.relDir, null);
}

export async function gitSetRemote(
  workspaceId: string,
  url: string,
  relDir?: string,
  remoteName = "origin"
): Promise<GitStatusDto> {
  const cleanUrl = url.trim();
  if (!cleanUrl) throw new Error("Remote URL cannot be empty");
  const rem = remoteName.trim() || "origin";
  const cwd = repoCwd(workspaceId, relDir);

  const cur = await runGit(["remote", "get-url", rem], cwd);
  const urlChanged = cur.success && cur.stdout.trim() !== cleanUrl;
  const action = cur.success ? "set-url" : "add";
  const res = await runGit(["remote", action, rem, cleanUrl], cwd);
  if (!res.success) {
    throw new Error(res.stderr.trim() || "Failed to configure remote");
  }

  if (urlChanged) {
    const refs = await runGit(
      ["for-each-ref", "--format=%(refname)", `refs/remotes/${rem}`],
      cwd
    );
    if (refs.success) {
      for (const r of refs.stdout
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean)) {
        await runGit(["update-ref", "-d", r], cwd);
      }
    }
  }

  return getGitStatus(workspaceId, relDir, null);
}

export async function gitCommit(params: {
  workspaceId: string;
  relDir?: string;
  message: string;
  stageAll?: boolean;
  pushAfter?: boolean;
}): Promise<GitCommitResultDto> {
  const msg = params.message.trim();
  if (!msg) throw new Error("Commit message cannot be empty");
  const cwd = repoCwd(params.workspaceId, params.relDir);

  if (params.stageAll ?? true) {
    const addRes = await runGit(["add", "-A"], cwd);
    if (!addRes.success) {
      throw new Error(addRes.stderr.trim() || "git add failed");
    }
  }

  const commitRes = await runGit(["commit", "-m", msg], cwd);
  if (!commitRes.success) {
    throw new Error(
      commitRes.stderr.trim() || commitRes.stdout.trim() || "git commit failed"
    );
  }

  let pushOutput: string | null = null;
  let pushError: string | null = null;
  if (params.pushAfter) {
    const pre = await getGitStatus(params.workspaceId, params.relDir, null);
    const needsUpstream = pre.hasRemote && !pre.upstream;
    const pRes = await runGit(
      needsUpstream ? ["push", "-u", "origin", "HEAD"] : ["push"],
      cwd
    );
    const combined = [pRes.stdout.trim(), pRes.stderr.trim()]
      .filter(Boolean)
      .join("\n");
    if (pRes.success) {
      pushOutput = combined || "Push completed";
    } else {
      pushError = combined || "git push failed";
    }
  }

  const status = await getGitStatus(params.workspaceId, params.relDir, null);
  const output =
    [commitRes.stdout.trim(), commitRes.stderr.trim()]
      .filter(Boolean)
      .join("\n") || "Commit created";
  return { output, pushOutput, pushError, status };
}

export async function gitPush(
  workspaceId: string,
  setUpstream = false,
  relDir?: string
): Promise<GitPushResultDto> {
  const cwd = repoCwd(workspaceId, relDir);
  const args = setUpstream ? ["push", "-u", "origin", "HEAD"] : ["push"];
  const res = await runGit(args, cwd);
  const combined = [res.stdout.trim(), res.stderr.trim()]
    .filter(Boolean)
    .join("\n");
  if (!res.success) {
    throw new Error(combined || "git push failed");
  }
  const status = await getGitStatus(
    workspaceId,
    relDir,
    Math.floor(Date.now() / 1000)
  );
  return { output: combined || "Push completed", status };
}

export async function gitCloneIntoDir(
  workspaceId: string,
  relDir: string | undefined,
  url: string
): Promise<string> {
  const cleanUrl = url.trim();
  const repoName = extractRepoNameFromUrl(cleanUrl);
  const fsApi = getAtervesSdk().createPluginFs(PLUGIN_ID);
  const targetRel = joinRel(relDir || "", repoName);

  const st = await fsApi.stat(workspaceId, targetRel).catch(() => null);
  if (st?.exists) {
    throw new Error(`A folder named "${repoName}" already exists here`);
  }

  const res = await runGit(
    ["clone", "--", cleanUrl, repoName],
    dirCwd(workspaceId, relDir)
  );
  if (!res.success) {
    throw new Error(
      res.stderr.trim() || res.stdout.trim() || "git clone failed"
    );
  }
  return targetRel;
}

export async function gitCloneWorkspace(url: string): Promise<WorkspaceEntry> {
  const sdk = getAtervesSdk();
  const cleanUrl = url.trim();
  const repoName = extractRepoNameFromUrl(cleanUrl);
  const res = await runGit(["clone", "--", cleanUrl, repoName], {
    mode: "workspacesRoot",
  });
  if (!res.success) {
    throw new Error(
      res.stderr.trim() || res.stdout.trim() || "git clone failed"
    );
  }
  return sdk.workspace.registerClonedDir(PLUGIN_ID, repoName);
}
