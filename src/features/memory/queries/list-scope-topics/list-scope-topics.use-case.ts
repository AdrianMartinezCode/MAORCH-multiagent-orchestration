// One agent's topics in one scope, for a caller that reviews or shows them.
// It creates nothing on disk.

import { memoryDir } from "../../domain/model/topic-name.ts";
import type {
  ListScopeTopicsPort,
  ScopeTopics,
} from "../../ports/in/list-scope-topics.port.ts";
import type { TopicRepository } from "../../ports/out/topic.repository.ts";
import type { ListScopeTopicsQuery } from "./list-scope-topics.query.ts";

export class ListScopeTopicsUseCase implements ListScopeTopicsPort {
  constructor(
    private readonly topics: Pick<TopicRepository, "scopeDir" | "listTopics">,
  ) {}

  execute({
    agent,
    memoryRoot,
    repo,
    scope,
  }: ListScopeTopicsQuery): ScopeTopics {
    const folder = this.topics.scopeDir(
      memoryDir(memoryRoot, agent),
      repo,
      scope,
    );
    return { folder, topics: this.topics.listTopics(folder) };
  }
}
