// The `## Memory` section of an agent's context (ADR 0125, 0132): role notes,
// plus the turn's project notes when the turn has a workspace.

import { workspaceOf } from "../../../../core/task/domain/model/task-workspace.ts";
import type { FindThreadTaskPort } from "../../../../core/task/ports/in/find-thread-task.port.ts";
import { FindThreadTaskQuery } from "../../../../core/task/queries/find-thread-task/find-thread-task.query.ts";
import { claudeMemory } from "../../domain/model/claude-memory.ts";
import {
  renderClaudeNotes,
  renderMemory,
} from "../../domain/model/memory-section.ts";
import { memoryDir } from "../../domain/model/topic-name.ts";
import type { GetMemorySectionPort } from "../../ports/in/get-memory-section.port.ts";
import type { PersonalNotesReader } from "../../ports/out/personal-notes.reader.ts";
import type { TopicRepository } from "../../ports/out/topic.repository.ts";
import type { GetMemorySectionQuery } from "./get-memory-section.query.ts";

export class GetMemorySectionUseCase implements GetMemorySectionPort {
  constructor(
    private readonly topics: Pick<
      TopicRepository,
      "readLegacy" | "listTopics" | "projectKey" | "scopeDir"
    >,
    private readonly personalNotes: Pick<PersonalNotesReader, "notesFor">,
    private readonly findThreadTask: FindThreadTaskPort,
  ) {}

  execute({ agent, thread, memoryRoot }: GetMemorySectionQuery): string {
    const repo =
      thread === null
        ? null
        : (workspaceOf(
            this.findThreadTask.execute(new FindThreadTaskQuery(thread)),
            agent,
          )?.repo ?? null);
    const dir = memoryDir(memoryRoot, agent.id);
    const block = renderMemory({
      legacy: this.topics.readLegacy(agent.dir),
      role: this.topics.listTopics(this.topics.scopeDir(dir, null, "role")),
      project:
        repo === null
          ? null
          : {
              key: this.topics.projectKey(dir, repo),
              repo,
              topics: this.topics.listTopics(
                this.topics.scopeDir(dir, repo, "project"),
              ),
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
