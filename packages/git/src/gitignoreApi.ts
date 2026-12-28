import { getAtervesSdk } from "@aterves/plugin-sdk";
import { joinRel } from "./core";
import {
  findGitignoreTemplate,
  GITIGNORE_TEMPLATES,
  mergeGitignoreLines,
  type GitignoreTemplateDto,
} from "./gitignoreTemplates";
import { PLUGIN_ID, type GitignoreUpdateDto } from "./types";

export function listGitignoreTemplates(): GitignoreTemplateDto[] {
  return GITIGNORE_TEMPLATES;
}

async function resolveGitignoreRelPath(
  workspaceId: string,
  relDir?: string
): Promise<{ repoRoot: string; gitignoreRel: string }> {
  const fsApi = getAtervesSdk().createPluginFs(PLUGIN_ID);
  const found = await fsApi
    .findEnclosing(workspaceId, ".git", relDir || "")
    .catch(() => null);
  const repoRoot = found ?? (relDir || "");
  return {
    repoRoot,
    gitignoreRel: joinRel(repoRoot, ".gitignore"),
  };
}

export async function readGitignore(
  workspaceId: string,
  relDir?: string
): Promise<string> {
  const sdk = getAtervesSdk();
  if (!sdk.runtime.isTauri() || !workspaceId) return "";
  const { gitignoreRel } = await resolveGitignoreRelPath(workspaceId, relDir);
  try {
    return await sdk.createPluginFs(PLUGIN_ID).readText(workspaceId, gitignoreRel);
  } catch {
    return "";
  }
}

export async function applyGitignoreTemplate(
  workspaceId: string,
  templateId: string,
  mode: "append" | "replace",
  relDir?: string
): Promise<GitignoreUpdateDto> {
  const tpl = findGitignoreTemplate(templateId);
  if (!tpl) throw new Error(`Unknown .gitignore template: ${templateId}`);

  const fsApi = getAtervesSdk().createPluginFs(PLUGIN_ID);
  const { gitignoreRel } = await resolveGitignoreRelPath(workspaceId, relDir);
  const existing = await readGitignore(workspaceId, relDir);

  if (mode === "replace") {
    const content = tpl.replace(/\r\n/g, "\n");
    await fsApi.writeText(workspaceId, gitignoreRel, content);
    const ruleCount = content
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith("#")).length;
    return { content, addedCount: ruleCount };
  }

  const merged = mergeGitignoreLines(existing, tpl.split(/\r?\n/));
  if (merged.addedCount > 0) {
    await fsApi.writeText(workspaceId, gitignoreRel, merged.content);
  }
  return merged;
}

export async function addToGitignore(
  workspaceId: string,
  relPaths: string[],
  relDir?: string
): Promise<GitignoreUpdateDto> {
  const fsApi = getAtervesSdk().createPluginFs(PLUGIN_ID);
  const { repoRoot, gitignoreRel } = await resolveGitignoreRelPath(
    workspaceId,
    relDir
  );
  const existing = await readGitignore(workspaceId, relDir);
  const prefix = repoRoot ? `${repoRoot.replace(/\/+$/, "")}/` : "";

  const patterns: string[] = [];
  for (const raw of relPaths) {
    let norm = raw.replace(/\\/g, "/").replace(/^\/+/, "");
    if (prefix && norm.startsWith(prefix)) {
      norm = norm.slice(prefix.length);
    }
    if (!norm) continue;
    const st = await fsApi.stat(workspaceId, raw).catch(() => null);
    patterns.push(st?.isDir && !norm.endsWith("/") ? `${norm}/` : norm);
  }

  const merged = mergeGitignoreLines(existing, patterns);
  if (merged.addedCount > 0) {
    await fsApi.writeText(workspaceId, gitignoreRel, merged.content);
  }
  return merged;
}

