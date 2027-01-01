// Reads one agent's folder and gives it to the view in
// `domain/model/agent-memory.ts` (ADR 0125).
import { join } from "node:path";
import { agentMemory, type MemoryView } from "../domain/model/agent-memory.ts";
import { listTopics, memoryFiles, readLegacy } from "./files.ts";

export type {
  MemoryTopicView,
  MemoryView,
} from "../domain/model/agent-memory.ts";

/** Role topics (legacy first, then by name) and every project's, by key. */
export function memoryView(agentMemDir: string, agentDir: string): MemoryView {
  return agentMemory({
    dir: agentMemDir,
    legacy: readLegacy(agentDir),
    role: listTopics(join(agentMemDir, "role")),
    projects: memoryFiles()
      .projects(agentMemDir)
      .map(({ key, dir, path }) => ({ key, path, topics: listTopics(dir) })),
  });
}
