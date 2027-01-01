// Reads the topics of one turn and gives them to the `## Memory` block rules in
// `domain/model/memory-section.ts`.
import { renderMemory as section } from "../domain/model/memory-section.ts";
import { listTopics, readLegacy } from "./files.ts";
import { projectKey, scopeDir } from "./names.ts";

export {
  CLAUDE_MAX,
  GUIDANCE,
  INDEX_MAX,
  INLINE_MAX,
  NOTE_MAX,
  PROJECT_OFF,
  renderClaudeNotes,
  TOPIC_NOTES_MAX,
} from "../domain/model/memory-section.ts";

/** The memory block body for a turn on `repo` (null: no project). */
export function renderMemory(
  agentMemDir: string,
  agentDir: string,
  repo: string | null,
): string {
  return section({
    legacy: readLegacy(agentDir),
    role: listTopics(scopeDir(agentMemDir, null, "role")),
    project:
      repo === null
        ? null
        : {
            key: projectKey(agentMemDir, repo),
            repo,
            topics: listTopics(scopeDir(agentMemDir, repo, "project")),
          },
  });
}
