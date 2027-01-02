// The `## Memory` section of an agent's context (ADR 0125, 0132): role notes,
// plus the turn's project notes when the turn has a workspace.

import { workspaceOf } from "../../../../core/task/domain/model/task-workspace.ts";
import { claudeMemory } from "../../domain/model/claude-memory.ts";
import { memoryProject } from "../../domain/model/memory-project.ts";
import {
  renderClaudeNotes,
  renderMemory,
} from "../../domain/model/memory-section.ts";
import { keepsNoProject } from "../../domain/model/topic.ts";
import { memoryDir } from "../../domain/model/topic-name.ts";
import type { GetMemorySectionPort } from "../../ports/in/get-memory-section.port.ts";
import type { PersonalNotesReader } from "../../ports/out/personal-notes.reader.ts";
import type { ProjectRepoReader } from "../../ports/out/project-repo.reader.ts";
import type { TopicRepository } from "../../ports/out/topic.repository.ts";
import type { GetMemorySectionQuery } from "./get-memory-section.query.ts";

export class GetMemorySectionUseCase implements GetMemorySectionPort {
  constructor(
    private readonly topics: Pick<
      TopicRepository,
      "readLegacy" | "listTopics" | "projectKey" | "scopeDir"
    >,
    private readonly personalNotes: Pick<PersonalNotesReader, "notesFor">,
    private readonly repos: ProjectRepoReader,
  ) {}

  execute({ agent, turn, memoryRoot }: GetMemorySectionQuery): string {
    const workspace =
      turn === null ? null : (workspaceOf(turn.task, agent)?.repo ?? null);
    const dir = memoryDir(memoryRoot, agent.id);
    const project =
      workspace === null
        ? null
        : memoryProject(this.repos, this.topics, dir, workspace);
    const repo = project?.repo ?? null;
    const block = renderMemory({
      legacy: this.topics.readLegacy(agent.dir),
      role: this.topics.listTopics(this.topics.scopeDir(dir, null, "role")),
      project:
        project === null
          ? null
          : {
              key: project.key,
              repo: project.repo,
              topics: this.topics.listTopics(
                this.topics.scopeDir(dir, project.repo, "project"),
              ),
              // A trial replaying a real repo: asked of the workspace itself.
              readOnly: workspace !== null && keepsNoProject(workspace),
            },
    }).trim();
    if (!block) return "";
    // Only an agent with `claude_memory: read` sees the human's notes (ADR 0151).
    const claude =
      repo !== null && claudeMemory(agent)
        ? renderClaudeNotes(this.personalNotes.notesFor(repo))
        : "";
    return claude ? `## Memory\n${block}\n\n${claude}` : `## Memory\n${block}`;
  }
}
