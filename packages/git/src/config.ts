import { getAtervesSdk } from "@aterves/plugin-sdk";
import { runGit } from "./core";
import type { GlobalGitConfigDto } from "./types";

export async function getGlobalGitConfig(): Promise<GlobalGitConfigDto> {
  const sdk = getAtervesSdk();
  if (!sdk.runtime.isTauri()) {
    return {
      gitAvailable: false,
      version: "",
      userName: "",
      userEmail: "",
      defaultBranch: "",
      credentialHelper: "",
    };
  }
  const ver = await runGit(["--version"]);
  if (!ver.binaryFound) {
    return {
      gitAvailable: false,
      version: "",
      userName: "",
      userEmail: "",
      defaultBranch: "",
      credentialHelper: "",
    };
  }
  const [name, email, branch, cred] = await Promise.all([
    runGit(["config", "--global", "--get", "user.name"]),
    runGit(["config", "--global", "--get", "user.email"]),
    runGit(["config", "--global", "--get", "init.defaultBranch"]),
    runGit(["config", "--global", "--get", "credential.helper"]),
  ]);
  return {
    gitAvailable: true,
    version: ver.success ? ver.stdout.trim() : "",
    userName: name.success ? name.stdout.trim() : "",
    userEmail: email.success ? email.stdout.trim() : "",
    defaultBranch: branch.success ? branch.stdout.trim() : "",
    credentialHelper: cred.success ? cred.stdout.trim() : "",
  };
}

async function writeGlobalConfigKey(key: string, value: string): Promise<void> {
  const trimmed = value.trim();
  if (!trimmed) {
    await runGit(["config", "--global", "--unset", key]);
    return;
  }
  const res = await runGit(["config", "--global", key, trimmed]);
  if (!res.success) {
    throw new Error(res.stderr.trim() || `Failed to set git config ${key}`);
  }
}

export async function setGlobalGitConfig(
  userName: string,
  userEmail: string,
  defaultBranch: string
): Promise<GlobalGitConfigDto> {
  await writeGlobalConfigKey("user.name", userName);
  await writeGlobalConfigKey("user.email", userEmail);
  await writeGlobalConfigKey("init.defaultBranch", defaultBranch);
  return getGlobalGitConfig();
}
