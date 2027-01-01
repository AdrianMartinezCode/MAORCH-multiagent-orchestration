// Moves each agent's old MEMORY.md into scoped `imported` topics (ADR 0125).
// Plugin agents have none and are left out.

import { join } from "node:path";
import { AgentNotFoundError } from "../../../../core/agent/domain/errors/agent-not-found.error.ts";
import type { ListAgentListingsPort } from "../../../../core/agent/ports/in/list-agent-listings.port.ts";
import { ListAgentListingsQuery } from "../../../../core/agent/queries/list-agent-listings/list-agent-listings.query.ts";
import type { Clock } from "../../../../core/shared/clock.ts";
import type { ListRecentTasksPort } from "../../../../core/task/ports/in/list-recent-tasks.port.ts";
import { ListRecentTasksQuery } from "../../../../core/task/queries/list-recent-tasks/list-recent-tasks.query.ts";
import { ImportShortfallError } from "../../domain/errors/import-shortfall.error.ts";
import {
  IMPORTED_TOPIC,
  type ImportPlan,
  importShortfall,
  knownRepos,
  planImport,
  repoKeys,
  withImported,
} from "../../domain/model/memory-import.ts";
import { memoryDir } from "../../domain/model/topic-name.ts";
import type { ImportNotesPort } from "../../ports/in/import-notes.port.ts";
import type { TopicRepository } from "../../ports/out/topic.repository.ts";
import type { ImportNotesCommand } from "./import-notes.command.ts";

/** More than any server has: every task's workspace names a repo. */
const MANY_TASKS = 1_000_000;

export class ImportNotesUseCase implements ImportNotesPort {
  constructor(
    private readonly topics: Pick<
      TopicRepository,
      | "readLegacy"
      | "readTopic"
      | "writeTopic"
      | "readLegacyText"
      | "removeLegacy"
      | "projectKey"
    >,
    private readonly listAgentListings: ListAgentListingsPort,
    private readonly listRecentTasks: ListRecentTasksPort,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  execute({
    memoryRoot,
    options,
  }: ImportNotesCommand): { agent: string; plan: ImportPlan }[] {
    const all = this.listAgentListings
      .execute(new ListAgentListingsQuery())
      .filter((a) => a.pluginId === undefined);
    const agents = all.filter(
      (a) => options.agent === undefined || a.id === options.agent,
    );
    if (options.agent !== undefined && agents.length === 0) {
      throw new AgentNotFoundError(`no agent '${options.agent}'`);
    }
    // Keys come from every agent's workspace, not only the ones imported.
    const tasks = this.listRecentTasks.execute(
      new ListRecentTasksQuery(MANY_TASKS),
    );
    const keys = repoKeys(knownRepos(tasks, all));
    const out: { agent: string; plan: ImportPlan }[] = [];
    for (const a of agents) {
      const legacy = this.topics.readLegacy(a.dir);
      if (!legacy) continue;
      const file = join(a.dir, "memory", "MEMORY.md");
      const plan = planImport(file, legacy.notes, keys);
      if (!options.dryRun) this.apply(memoryDir(memoryRoot, a.id), plan);
      out.push({ agent: a.id, plan });
    }
    return out;
  }

  /**
   * Writes the plan's topics, then deletes the legacy file and its empty
   * folder; throws and keeps the file when fewer lines were written than read.
   * A failed import puts the topics back, so a retry duplicates nothing.
   */
  private apply(agentMemDir: string, plan: ImportPlan): void {
    const undo: (() => void)[] = [];
    try {
      let written = this.addImported(
        join(agentMemDir, "role"),
        plan.role,
        undo,
      );
      for (const p of plan.projects) {
        const key = this.topics.projectKey(agentMemDir, p.path, {
          create: true,
        });
        const dir = join(agentMemDir, "projects", key);
        written += this.addImported(dir, p.notes, undo);
      }
      const text = this.topics.readLegacyText(plan.file);
      const lost = importShortfall(plan.file, written, text);
      if (lost) throw new ImportShortfallError(lost);
      this.topics.removeLegacy(plan.file);
    } catch (e) {
      for (const restore of undo) restore();
      throw e;
    }
  }

  /**
   * Appends notes to the `imported` topic in `dir`; returns how many of them the
   * file now holds. `undo` collects what puts the topic back.
   */
  private addImported(
    dir: string,
    notes: string[],
    undo: (() => void)[],
  ): number {
    if (notes.length === 0) return 0;
    const existing = this.topics.readTopic(dir, IMPORTED_TOPIC);
    // With no notes the topic's file is deleted.
    const before = existing ?? withImported(null, []);
    undo.push(() =>
      this.topics.writeTopic(dir, before, new Date(this.clock.now())),
    );
    this.topics.writeTopic(
      dir,
      withImported(existing, notes),
      new Date(this.clock.now()),
    );
    const after = this.topics.readTopic(dir, IMPORTED_TOPIC)?.notes.length ?? 0;
    return after - (existing?.notes.length ?? 0);
  }
}
