export interface GitignoreTemplateDto {
  id: string;
  label: string;
  description: string;
  content: string;
}

export const GITIGNORE_TEMPLATES: GitignoreTemplateDto[] = [
  {
    id: "general",
    label: "General / OS",
    description: "OS thumbnails, editor temp files, logs, and local env files",
    content:
      "# OS\n.DS_Store\nThumbs.db\ndesktop.ini\n\n# Logs & temp\n*.log\n*.tmp\n*.bak\n*.swp\n\n# Environment\n.env\n.env.local\n.env.*.local\n",
  },
  {
    id: "node",
    label: "Node / Web",
    description: "node_modules, build output, caches, and lock/debug artifacts",
    content:
      "# Node / Web\nnode_modules/\ndist/\nbuild/\n.next/\n.nuxt/\n.output/\n.cache/\n.vite/\ncoverage/\n*.tsbuildinfo\nnpm-debug.log*\nyarn-error.log*\npnpm-debug.log*\n.env\n.env.local\n",
  },
  {
    id: "rust",
    label: "Rust",
    description: "Cargo target artifacts and backup files",
    content: "# Rust\n/target/\n**/*.rs.bk\n*.pdb\n",
  },
  {
    id: "tauri",
    label: "Tauri",
    description: "Combined Web + Rust/Tauri build outputs",
    content:
      "# Tauri\nnode_modules/\ndist/\nsrc-tauri/target/\nsrc-tauri/gen/schemas/\n*.log\n.env\n.env.local\n",
  },
  {
    id: "python",
    label: "Python",
    description: "Bytecode, virtualenvs, caches, and test/build artifacts",
    content:
      "# Python\n__pycache__/\n*.py[cod]\n*$py.class\n.venv/\nvenv/\nenv/\n.pytest_cache/\n.mypy_cache/\n.ruff_cache/\ndist/\nbuild/\n*.egg-info/\n.env\n",
  },
  {
    id: "go",
    label: "Go",
    description: "Compiled binaries, test artifacts, and workspace files",
    content:
      "# Go\n*.exe\n*.exe~\n*.dll\n*.so\n*.dylib\n*.test\n*.out\n/bin/\ngo.work\n",
  },
  {
    id: "unity",
    label: "Unity / Godot",
    description: "Engine caches, generated libraries, and local builds",
    content:
      "# Unity\n[Ll]ibrary/\n[Tt]emp/\n[Oo]bj/\n[Bb]uild/\n[Bb]uilds/\n[Ll]ogs/\n[Uu]ser[Ss]ettings/\n*.csproj\n*.sln\n\n# Godot\n.godot/\nexport_presets.cfg\n",
  },
  {
    id: "media",
    label: "Design / Media",
    description: "Render caches, proxy files, and autosave backups",
    content:
      "# Design & Media\n*.tmp\n*.bak\n*.autosave\n*Cache/\n*cache/\nRendered/\nProxies/\nAdobe Premiere Pro Auto-Save/\n.DS_Store\nThumbs.db\n",
  },
];

export function findGitignoreTemplate(id: string): string | null {
  const target = id.trim().toLowerCase();
  return (
    GITIGNORE_TEMPLATES.find((t) => t.id.toLowerCase() === target)?.content ??
    null
  );
}

export function mergeGitignoreLines(
  existing: string,
  additions: string[]
): { content: string; addedCount: number } {
  const seen = new Set<string>();
  for (const line of existing.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed && !trimmed.startsWith("#")) {
      seen.add(trimmed);
    }
  }

  const toAppend: string[] = [];
  for (const raw of additions) {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    if (!seen.has(trimmed)) {
      seen.add(trimmed);
      toAppend.push(trimmed);
    }
  }

  if (toAppend.length === 0) {
    return { content: existing, addedCount: 0 };
  }

  let out = existing.replace(/\r\n/g, "\n");
  if (out.length > 0 && !out.endsWith("\n")) {
    out += "\n";
  }
  if (out.length > 0 && !out.endsWith("\n\n")) {
    out += "\n";
  }
  for (const line of toAppend) {
    out += `${line}\n`;
  }

  return { content: out, addedCount: toAppend.length };
}
