// Every agent's memory and the human's Claude Code notes, grouped by project
// (ADR 0151). Reads only.

import { resolve } from "node:path";
import type { ListAgentListingsPort } from "../../../../core/agent/ports/in/list-agent-listings.port.ts";
import { ListAgentListingsQuery } from "../../../../core/agent/queries/list-agent-listings/list-agent-listings.query.ts";
import type { ListRecentTasksPort } from "../../../../core/task/ports/in/list-recent-tasks.port.ts";
import { ListRecentTasksQuery } from "../../../../core/task/queries/list-recent-tasks/list-recent-tasks.query.ts";
import { knownRepos } from "../../domain/model/memory-import.ts";
import {
  groupOverview,
  type MemoryOverview,
  overviewRepos,
} from "../../domain/model/memory-overview.ts";
import { keepsNoProject } from "../../domain/model/topic.ts";
import type { GetAgentMemoryPort } from "../../ports/in/get-agent-memory.port.ts";
import type { GetMemoryOverviewPort } from "../../ports/in/get-memory-overview.port.ts";
import type { PersonalNotesReader } from "../../ports/out/personal-notes.reader.ts";
import type { ProjectRepoReader } from "../../ports/out/project-repo.reader.ts";
import { GetAgentMemoryQuery } from "../get-agent-memory/get-agent-memory.query.ts";
import type { GetMemoryOverviewQuery } from "./get-memory-overview.query.ts";

/** More than any server has: every task's workspace names a repo. */
const MANY_TASKS = 1_000_000;

export class GetMemoryOverviewUseCase implements GetMemoryOverviewPort {
  constructor(
    private readonly getAgentMemory: GetAgentMemoryPort,
    private readonly personalNotes: Pick<
      PersonalNotesReader,
      "projectsDir" | "notesFor"
    >,
    private readonly listAgentListings: ListAgentListingsPort,
    private readonly listRecentTasks: ListRecentTasksPort,
    private readonly projectRepos: ProjectRepoReader,
  ) {}

  execute({ memoryRoot }: GetMemoryOverviewQuery): MemoryOverview {
    const root = resolve(memoryRoot);
    // Core and plugin agents: a plugin agent's notes show under its qualified id (ADR 0158).
    const agents = this.listAgentListings.execute(new ListAgentListingsQuery());
    const tasks = this.listRecentTasks.execute(
      new ListRecentTasksQuery(MANY_TASKS),
    );
    const views = agents.map((a) => {
      const view = this.getAgentMemory.execute(
        new GetAgentMemoryQuery(root, a.id, a.dir),
      );
      // Old folders of trial repos stay on disk: those stored under a trial's
      // path, and those under a worktree of a trial repo.
      const projects = view.projects.filter((p) => {
        if (p.path === null) return true;
        const path = resolve(p.path);
        return (
          !keepsNoProject(path) &&
          !keepsNoProject(this.projectRepos.projectRepo(path))
        );
      });
      return { id: a.id, view: { ...view, projects } };
    });
    // A worktree workspace is no project of its own, and its repo may be one
    // that keeps no project memory.
    const repos = knownRepos(tasks, agents)
      .map((workspace) => this.projectRepos.projectRepo(workspace))
      .filter((repo) => !keepsNoProject(repo));
    return groupOverview({
      root,
      claudeDir: this.personalNotes.projectsDir,
      agents: views,
      repos,
      claude: new Map(
        overviewRepos(views, repos).map((repo) => [
          repo,
          this.personalNotes.notesFor(repo),
        ]),
      ),
    });
  }
}
