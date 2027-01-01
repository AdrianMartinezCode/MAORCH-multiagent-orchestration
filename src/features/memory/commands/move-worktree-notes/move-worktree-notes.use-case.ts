// Moves the project notes kept under a git worktree's path into its repo's
// folder of the same agent. Nothing is deleted before it is backed up, written
// and read back.

import { join, resolve } from "node:path";
import type { Clock } from "../../../../core/shared/clock.ts";
import { UnknownMoveSelectorError } from "../../domain/errors/unknown-move-selector.error.ts";
import type { ProjectFolder, Topic } from "../../domain/model/topic.ts";
import { memoryDir, sanitizeKey } from "../../domain/model/topic-name.ts";
import {
  differs,
  lostNotes,
  type Move,
  type MovePlan,
  mergeTopics,
  type Rename,
  repoFromWorktreePath,
  type SkippedFolder,
} from "../../domain/model/worktree-move.ts";
import type { MoveWorktreeNotesPort } from "../../ports/in/move-worktree-notes.port.ts";
import type { MemoryFolderRepository } from "../../ports/out/memory-folder.repository.ts";
import type { ProjectRepoReader } from "../../ports/out/project-repo.reader.ts";
import type { TopicRepository } from "../../ports/out/topic.repository.ts";
import type { MoveWorktreeNotesCommand } from "./move-worktree-notes.command.ts";

type Source = ProjectFolder & { path: string; gone?: true; topics: Topic[] };
type Group = {
  move: Move;
  agentDir: string;
  sources: Source[];
  writes: Topic[];
};
type Renaming = { key: string; dir: string; to: string; repo: string };
type Found = ProjectFolder & {
  agent: string;
  path: string;
} & ({ repo: string; gone?: true } | { reason: string });

export class MoveWorktreeNotesUseCase implements MoveWorktreeNotesPort {
  constructor(
    private readonly topics: Pick<
      TopicRepository,
      "readTopic" | "listTopics" | "writeTopic" | "projectKey" | "projects"
    >,
    private readonly folders: MemoryFolderRepository,
    private readonly repos: ProjectRepoReader,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  execute({ memoryRoot, options }: MoveWorktreeNotesCommand): MovePlan {
    const { groups, skipped } = this.plan(memoryRoot, options);
    const moves = groups.map((g) => g.move);
    const agents =
      options.agent === undefined
        ? this.folders.agents(memoryRoot)
        : [options.agent];
    const named = (agent: string, found: Renaming[]): Rename[] =>
      found.map((r) => ({ agent, from: r.key, to: r.to, path: r.repo }));
    if (options.dryRun) {
      // What the run would rename, once the moved folders are gone.
      const renames = agents.flatMap((agent) => {
        const freed = moves
          .filter((m) => m.agent === agent)
          .flatMap((m) => m.sources.map((s) => s.key));
        const agentDir = memoryDir(memoryRoot, agent);
        return named(agent, this.renames(agentDir, new Set(freed)));
      });
      for (const m of moves) {
        const own = renames.find(
          (r) => r.agent === m.agent && r.from === m.targetKey,
        );
        if (own) m.targetKey = own.to;
      }
      return { moves, skipped, renames };
    }
    const renames: Rename[] = [];
    const rekey = (agent: string) =>
      renames.push(...named(agent, this.rekey(memoryDir(memoryRoot, agent))));
    // First what a run cut short between a removal and its rename left.
    agents.forEach(rekey);
    // Every folder is copied before the first one is written.
    for (const g of groups) this.backup(g, options.backupDir);
    for (const g of groups) {
      this.apply(g);
      // Before the next group looks its folder up: a removal frees a name.
      rekey(g.move.agent);
    }
    for (const { agentDir, move } of groups) {
      move.targetKey = this.topics.projectKey(agentDir, move.repo);
    }
    return { moves, skipped, renames };
  }

  /** Every project folder that is, or was, a worktree's. */
  private candidates(memoryRoot: string, agents: string[]): Found[] {
    return agents.flatMap((agent) =>
      this.topics
        .projects(memoryDir(memoryRoot, agent))
        .flatMap((folder): Found[] => {
          const { path } = folder;
          if (path === null) return [];
          const at = { ...folder, agent, path };
          if (this.folders.exists(path)) {
            const repo = this.repos.projectRepo(resolve(path));
            if (repo !== resolve(path)) return [{ ...at, repo }];
            // A removed worktree whose folder, or part of it, is still there.
            return repoFromWorktreePath(repo) === null ||
              this.repos.isRepo(repo)
              ? []
              : [
                  {
                    ...at,
                    reason: "at a worktrees path, but not a git worktree",
                  },
                ];
          }
          const named = repoFromWorktreePath(path);
          if (named === null) {
            return [
              { ...at, reason: "missing on disk and not a worktrees path" },
            ];
          }
          return this.repos.isRepo(named)
            ? [{ ...at, repo: this.repos.projectRepo(named), gone: true }]
            : [{ ...at, reason: `missing, and ${named} is not a git repo` }];
        }),
    );
  }

  private plan(
    memoryRoot: string,
    { agent, only, skip }: MoveWorktreeNotesCommand["options"],
  ): { groups: Group[]; skipped: SkippedFolder[] } {
    const agents = this.folders.agents(memoryRoot);
    const all = this.candidates(memoryRoot, agents);
    const names = (f: Found) => [f.agent, f.key, `${f.agent}/${f.key}`, f.path];
    // A mistyped name would move what the human meant to hold back.
    if (agent !== undefined && !agents.includes(agent)) {
      throw new UnknownMoveSelectorError(`no memory of agent '${agent}'`);
    }
    for (const s of [...only, ...skip]) {
      if (!agents.includes(s) && !all.some((f) => names(f).includes(s))) {
        throw new UnknownMoveSelectorError(
          `'${s}' names no agent and no worktree folder`,
        );
      }
    }
    const skipped: SkippedFolder[] = [];
    const byTarget = new Map<string, { repo: string; sources: Source[] }>();
    for (const f of all) {
      if (agent !== undefined && f.agent !== agent) continue;
      const leave = (reason: string) =>
        skipped.push({ agent: f.agent, key: f.key, path: f.path, reason });
      if (names(f).some((n) => skip.includes(n))) {
        leave("held back by --skip");
      } else if (only.length > 0 && !names(f).some((n) => only.includes(n))) {
        leave("not selected by --only");
      } else if ("reason" in f) {
        leave(f.reason);
      } else {
        const [stray] = this.folders.strays(f.dir);
        if (stray) {
          leave(`${stray.file} ${stray.reason}`);
          continue;
        }
        const id = `${f.agent}\0${f.repo}`;
        const group = byTarget.get(id) ?? { repo: f.repo, sources: [] };
        group.sources.push({ ...f, topics: this.topics.listTopics(f.dir) });
        byTarget.set(id, group);
      }
    }
    const groups: Group[] = [];
    for (const [id, { repo, sources }] of byTarget) {
      const owner = id.slice(0, id.indexOf("\0"));
      const agentDir = memoryDir(memoryRoot, owner);
      // A run cut short can leave the repo's notes under a name it does not read.
      const held = this.renames(agentDir).find((r) => r.repo === repo);
      const current = held?.key ?? this.topics.projectKey(agentDir, repo);
      const targetDir = join(agentDir, "projects", current);
      const target = this.topics.listTopics(targetDir);
      const merged = mergeTopics(target, sources);
      const written = new Set(merged.map((m) => `${m.topic.name}.md`));
      // A topic file of the repo's that cannot be rewritten whole.
      const stray = this.folders
        .strays(targetDir)
        .find((s) => written.has(s.file));
      if (stray) {
        for (const s of sources) {
          skipped.push({
            agent: owner,
            key: s.key,
            path: s.path,
            reason: `the repo's ${stray.file} ${stray.reason}`,
          });
        }
        continue;
      }
      // A worktree named like the repo holds the plain key until it is gone.
      const base = sanitizeKey(repo);
      const index = new Set([
        ...target.map((t) => t.name),
        ...merged.map((m) => m.topic.name),
      ]).size;
      groups.push({
        agentDir,
        sources,
        writes: merged.map((m) => m.topic),
        move: {
          agent: owner,
          repo,
          targetKey:
            held || sources.some((s) => s.key === base) ? base : current,
          index: this.topics.listTopics(join(agentDir, "role")).length + index,
          sources: sources.map((s) => ({
            key: s.key,
            path: s.path,
            ...(s.gone && { gone: s.gone }),
            topics: s.topics.map((t) => ({
              name: t.name,
              notes: t.notes.length,
            })),
            outcome: "planned",
          })),
          topics: merged.map((m) => m.report),
        },
      });
    }
    return { groups, skipped };
  }

  private backup({ agentDir, move, sources }: Group, backupDir: string): void {
    const target = this.topics.projectKey(agentDir, move.repo);
    const dirs = [
      ...sources.map((s) => s.key),
      ...(this.folders.exists(join(agentDir, "projects", target))
        ? [target]
        : []),
    ];
    for (const key of dirs) {
      this.folders.copy(
        join(agentDir, "projects", key),
        join(backupDir, move.agent, "projects", key),
      );
    }
  }

  /** Writes one repo's topics, then removes each source whose notes read back. */
  private apply({ agentDir, move, sources, writes }: Group): void {
    const keep = (at: number, reason: string) => {
      const source = move.sources[at] as Move["sources"][number];
      Object.assign(source, { outcome: "kept", reason });
    };
    try {
      const key = this.topics.projectKey(agentDir, move.repo, { create: true });
      const dir = join(agentDir, "projects", key);
      const before = this.topics.listTopics(dir);
      for (const topic of writes) {
        const modified = Date.parse(topic.modified ?? "");
        this.topics.writeTopic(
          dir,
          topic,
          new Date(Number.isNaN(modified) ? this.clock.now() : modified),
        );
      }
      const after = this.topics.listTopics(dir);
      const wrong =
        lostNotes(before, after).length > 0 ||
        writes.some((w) =>
          differs(
            w,
            after.find((t) => t.name === w.name),
          ),
        );
      sources.forEach((s, i) => {
        // Read again: a note saved since the plan keeps its folder.
        const lost = lostNotes(this.topics.listTopics(s.dir), after);
        if (wrong || lost.length > 0 || this.folders.strays(s.dir).length > 0) {
          keep(i, "the written notes do not match; see the backup");
          return;
        }
        this.folders.remove(s.dir);
        Object.assign(move.sources[i] as object, { outcome: "moved" });
      });
    } catch (error) {
      sources.forEach((_, i) => {
        if (move.sources[i]?.outcome === "planned") {
          keep(i, (error as Error).message);
        }
      });
    }
  }

  /**
   * A repo that shared its name with a removed folder had the `<name>-<hex>`
   * key, and is looked up by the plain name as soon as that is free. These are
   * the folders to rename once `freed` are gone.
   */
  private renames(
    agentDir: string,
    freed: ReadonlySet<string> = new Set(),
  ): Renaming[] {
    const folders = this.topics.projects(agentDir);
    const taken = new Set(
      folders.map((f) => f.key).filter((k) => !freed.has(k)),
    );
    return folders.flatMap(({ key, dir, path }): Renaming[] => {
      if (path === null || !/-[0-9a-f]{6}$/.test(key) || freed.has(key)) {
        return [];
      }
      const repo = resolve(path);
      // Not a worktree's folder, held back or gone: only a repo is renamed.
      if (this.repos.projectRepo(repo) !== repo) return [];
      if (repoFromWorktreePath(path) !== null && !this.repos.isRepo(repo)) {
        return [];
      }
      const to = sanitizeKey(repo);
      if (taken.has(to)) return [];
      taken.add(to);
      return [{ key, dir, to, repo }];
    });
  }

  private rekey(agentDir: string): Renaming[] {
    const found = this.renames(agentDir);
    for (const { dir, to } of found) {
      this.folders.rename(dir, join(agentDir, "projects", to));
    }
    return found;
  }
}
