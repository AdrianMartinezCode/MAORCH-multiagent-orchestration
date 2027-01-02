// `TopicRepository` on the local disk (ADR 0125): topic files with frontmatter,
// project folders with a `.path` file, and the legacy MEMORY.md.
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { stringify } from "yaml";
import { splitFrontmatter } from "../../../../../adapters/out/definitions/frontmatter.ts";
import {
  keepsNoProject,
  legacyLines,
  type MemoryScope,
  type ProjectFolder,
  type Topic,
} from "../../../domain/model/topic.ts";
import { LEGACY_TOPIC, sanitizeKey } from "../../../domain/model/topic-name.ts";
import type { ProjectRepoReader } from "../../../ports/out/project-repo.reader.ts";
import type { TopicRepository } from "../../../ports/out/topic.repository.ts";
import { GitProjectRepoReader } from "../git/git-project-repo.reader.ts";

const noteLines = (body: string) =>
  body
    .split(/\r?\n/)
    .filter((l) => l.startsWith("- "))
    .map((l) => l.slice(2).trim());

const pathFile = (dir: string) => join(dir, ".path");

export class FsTopicRepository implements TopicRepository {
  constructor(
    private readonly repos: ProjectRepoReader = new GitProjectRepoReader(),
  ) {}

  readTopic(dir: string, name: string): Topic | null {
    const file = join(dir, `${name}.md`);
    if (!existsSync(file)) return null;
    const { data, body } = splitFrontmatter(readFileSync(file, "utf8"), file);
    const d = (data ?? {}) as Record<string, unknown>;
    return {
      name,
      description: typeof d.description === "string" ? d.description : "",
      always: d.load === "always",
      modified: typeof d.modified === "string" ? d.modified : null,
      notes: noteLines(body),
    };
  }

  listTopics(dir: string | null): Topic[] {
    if (dir === null || !existsSync(dir)) return [];
    return readdirSync(dir)
      .filter((f) => f.endsWith(".md"))
      .sort()
      .flatMap((f) => {
        try {
          const t = this.readTopic(dir, f.slice(0, -3));
          return t ? [t] : [];
        } catch {
          return [];
        }
      });
  }

  writeTopic(dir: string, topic: Topic, now: Date): void {
    const file = join(dir, `${topic.name}.md`);
    if (topic.notes.length === 0) {
      rmSync(file, { force: true });
      return;
    }
    mkdirSync(dir, { recursive: true });
    const front = stringify({
      description: topic.description,
      ...(topic.always && { load: "always" }),
      modified: now.toISOString(),
    });
    const notes = topic.notes.map((n) => `- ${n}\n`).join("");
    writeFileSync(file, `---\n${front}---\n${notes}`);
  }

  readLegacy(agentDir: string): Topic | null {
    const file = join(agentDir, "memory", "MEMORY.md");
    if (!existsSync(file)) return null;
    const notes = legacyLines(readFileSync(file, "utf8"));
    if (notes.length === 0) return null;
    return {
      name: LEGACY_TOPIC,
      description: "notes from the old MEMORY.md",
      always: true,
      modified: statSync(file).mtime.toISOString(),
      notes,
      readOnly: true,
    };
  }

  readLegacyText(file: string): string | null {
    return existsSync(file) ? readFileSync(file, "utf8") : null;
  }

  removeLegacy(file: string): void {
    rmSync(file, { force: true });
    const folder = dirname(file);
    // Best-effort: the file is gone, so a caller must not see a failure now
    // (the folder may be a symlink, a mount point or not removable).
    try {
      if (readdirSync(folder).length === 0) rmdirSync(folder);
    } catch {}
  }

  projectKey(
    agentMemDir: string,
    repo: string,
    opts: { create?: boolean; taken?: readonly string[] } = {},
  ): string {
    return this.keyAt(agentMemDir, this.repoOf(repo), opts);
  }

  /** A linked worktree has no project of its own: its notes are the repo's. */
  private repoOf(repo: string): string {
    return resolve(this.repos.projectRepo(resolve(repo)));
  }

  /** `projectKey` of a path `repoOf` gave, so that git is asked once. */
  private keyAt(
    agentMemDir: string,
    path: string,
    opts: { create?: boolean; taken?: readonly string[] },
  ): string {
    const key = this.keyOf(agentMemDir, path, opts.taken ?? []);
    if (opts.create) {
      const dir = join(agentMemDir, "projects", key);
      mkdirSync(dir, { recursive: true });
      if (!existsSync(pathFile(dir))) writeFileSync(pathFile(dir), `${path}\n`);
    }
    return key;
  }

  /** The plain name when it is this repo's, else a folder that is, else a new one. */
  private keyOf(
    agentMemDir: string,
    path: string,
    taken: readonly string[],
  ): string {
    const base = sanitizeKey(path);
    const plain = pathFile(join(agentMemDir, "projects", base));
    const holder = existsSync(plain)
      ? readFileSync(plain, "utf8").trim()
      : null;
    if (holder && resolve(holder) === path) return base;
    // Found by its `.path`, so a repo keeps its folder when a name becomes free.
    const own = this.projects(agentMemDir).find(
      (f) => f.path !== null && resolve(f.path) === path,
    );
    if (own) return own.key;
    if (holder === null && !taken.includes(base)) return base;
    return `${base}-${createHash("sha256").update(path).digest("hex").slice(0, 6)}`;
  }

  scopeDir(
    agentMemDir: string,
    repo: string | null,
    scope: MemoryScope,
    create = false,
  ): string | null {
    if (scope === "role") return join(agentMemDir, "role");
    if (repo === null) return null;
    const path = this.repoOf(repo);
    if (keepsNoProject(path)) return null;
    const key = this.keyAt(agentMemDir, path, { create });
    return join(agentMemDir, "projects", key);
  }

  projects(agentMemDir: string): ProjectFolder[] {
    const projectsDir = join(agentMemDir, "projects");
    if (!existsSync(projectsDir)) return [];
    return readdirSync(projectsDir, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
      .sort()
      .map((key) => {
        const dir = join(projectsDir, key);
        const file = pathFile(dir);
        return {
          key,
          dir,
          path: existsSync(file)
            ? readFileSync(file, "utf8").trim() || null
            : null,
        };
      });
  }

  digest(text: string): string {
    return createHash("sha256").update(text).digest("hex");
  }
}
