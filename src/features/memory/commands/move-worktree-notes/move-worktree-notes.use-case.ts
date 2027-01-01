// Moves the project notes kept under a git worktree's path into its repo's
// folder of the same agent. Nothing is deleted before it is backed up, written
// and read back.

import { join, resolve } from "node:path";
import type { Clock } from "../../../../core/shared/clock.ts";
import { UnknownMoveSelectorError } from "../../domain/errors/unknown-move-selector.error.ts";
import {
  keepsNoProject,
  type ProjectFolder,
  type Topic,
} from "../../domain/model/topic.ts";
import { memoryDir } from "../../domain/model/topic-name.ts";
import {
  differs,
  lostNotes,
  type Move,
  type MovePlan,
  mergeTopics,
  repoFromWorktreePath,
  type SkippedFolder,
  withOutcome,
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
  /** The repo's topics as the plan read them. */
  target: Topic[];
  writes: Topic[];
};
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
    let moves = groups.map((g) => g.move);
    if (!options.dryRun) {
      // Every folder is copied before the first one is written.
      for (const g of groups) this.backup(g, options.backupDir);
      // Every repo's folder takes its name while the sources still hold theirs,
      // so that no removal changes a name the plan read.
      for (const { agentDir, move } of groups) {
        if (this.topics.projectKey(agentDir, move.repo) !== move.targetKey) {
          continue;
        }
        this.topics.projectKey(agentDir, move.repo, { create: true });
      }
      moves = groups.map((g) => this.apply(g));
    }
    return { moves, skipped };
  }

  /** Every project folder that is, or was, a worktree's, or that is not read. */
  private candidates(memoryRoot: string, agents: string[]): Found[] {
    return agents.flatMap((agent) => {
      const agentDir = memoryDir(memoryRoot, agent);
      return this.topics.projects(agentDir).flatMap((folder): Found[] => {
        const { path } = folder;
        if (path === null) return [];
        const at = { ...folder, agent, path };
        if (this.folders.exists(path)) {
          const repo = this.repos.projectRepo(resolve(path));
          if (repo !== resolve(path)) return [{ ...at, repo }];
          // A removed worktree whose folder, or part of it, is still there.
          if (repoFromWorktreePath(repo) !== null && !this.repos.isRepo(repo)) {
            return [
              {
                ...at,
                reason: "at a worktrees path, but not a git worktree",
              },
            ];
          }
          // The repo's own folder, left alone; a second one is only reported.
          const read = this.topics.projectKey(agentDir, repo);
          return read === folder.key
            ? []
            : [
                {
                  ...at,
                  reason: `not read: the repo's notes are in projects/${read}`,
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
      });
    });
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
      } else if (keepsNoProject(f.repo)) {
        leave("its repo keeps no project memory");
      } else if (keepsNoProject(resolve(f.path))) {
        leave("an eval trial's folder, which changes no project notes");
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
    // The folder names the earlier groups of an agent will take.
    const taken = new Map<string, string[]>();
    for (const [id, { repo, sources }] of byTarget) {
      const owner = id.slice(0, id.indexOf("\0"));
      const agentDir = memoryDir(memoryRoot, owner);
      const claimed = taken.get(owner) ?? [];
      const key = this.topics.projectKey(agentDir, repo, { taken: claimed });
      const targetDir = join(agentDir, "projects", key);
      const target = this.topics.listTopics(targetDir);
      const merged = mergeTopics(target, sources);
      const writes = merged.map((m) => m.topic);
      // A topic file of the repo's that cannot be rewritten whole.
      const stray = this.stray(targetDir, writes);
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
      taken.set(owner, [...claimed, key]);
      const index = new Set([...target, ...writes].map((t) => t.name)).size;
      groups.push({
        agentDir,
        sources,
        target,
        writes,
        move: {
          agent: owner,
          repo,
          targetKey: key,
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

  /** A file in `dir` that writing `writes` would not carry over whole. */
  private stray(dir: string, writes: readonly Topic[]) {
    const written = new Set(writes.map((t) => `${t.name}.md`));
    return this.folders.strays(dir).find((s) => written.has(s.file));
  }

  private backup({ agentDir, move, sources }: Group, backupDir: string): void {
    const dirs = [
      ...sources.map((s) => s.key),
      ...(this.folders.exists(join(agentDir, "projects", move.targetKey))
        ? [move.targetKey]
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
  private apply({ agentDir, move, sources, target, writes }: Group): Move {
    let done = move;
    const keep = (at: number, reason: string) => {
      done = withOutcome(done, at, { outcome: "kept", reason });
    };
    try {
      const dir = join(agentDir, "projects", move.targetKey);
      const before = this.topics.listTopics(dir);
      if (
        this.topics.projectKey(agentDir, move.repo) !== move.targetKey ||
        JSON.stringify(before) !== JSON.stringify(target) ||
        this.stray(dir, writes)
      ) {
        sources.forEach((_, i) => {
          keep(i, "the repo's folder changed after the plan; run it again");
        });
        return done;
      }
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
        done = withOutcome(done, i, { outcome: "moved" });
      });
    } catch (error) {
      sources.forEach((_, i) => {
        if (done.sources[i]?.outcome === "planned") {
          keep(i, (error as Error).message);
        }
      });
    }
    return done;
  }
}
