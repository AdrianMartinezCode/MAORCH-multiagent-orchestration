// The rated agent's topics in one scope. Memory has no query that lists them
// for a task's project yet, so feedback declares what it reads and memory's
// topic repository satisfies it.

import type { MemoryScope, Topic } from "../../../memory/domain/model/topic.ts";

export interface RatedTopicsReader {
  /** The folder of one scope; null for the project scope with no project. */
  scopeDir(
    agentMem: string,
    repo: string | null,
    scope: MemoryScope,
  ): string | null;
  listTopics(dir: string | null): Topic[];
}
