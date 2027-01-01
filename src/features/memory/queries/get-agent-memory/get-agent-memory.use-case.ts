// One agent's memory in every scope, as the CLI and the API show it (ADR 0125).

import { join } from "node:path";
import {
  agentMemory,
  type MemoryView,
} from "../../domain/model/agent-memory.ts";
import { memoryDir } from "../../domain/model/topic-name.ts";
import type { GetAgentMemoryPort } from "../../ports/in/get-agent-memory.port.ts";
import type { TopicRepository } from "../../ports/out/topic.repository.ts";
import type { GetAgentMemoryQuery } from "./get-agent-memory.query.ts";

export class GetAgentMemoryUseCase implements GetAgentMemoryPort {
  constructor(
    private readonly topics: Pick<
      TopicRepository,
      "readLegacy" | "listTopics" | "projects"
    >,
  ) {}

  execute({ memoryRoot, agent, agentDir }: GetAgentMemoryQuery): MemoryView {
    const dir = memoryDir(memoryRoot, agent);
    return agentMemory({
      dir,
      legacy: this.topics.readLegacy(agentDir),
      role: this.topics.listTopics(join(dir, "role")),
      projects: this.topics.projects(dir).map(({ key, dir, path }) => ({
        key,
        path,
        topics: this.topics.listTopics(dir),
      })),
    });
  }
}
