import { workspaceOf } from "../../../../core/task/domain/model/task-workspace.ts";
import type { FindThreadTaskPort } from "../../../../core/task/ports/in/find-thread-task.port.ts";
import { FindThreadTaskQuery } from "../../../../core/task/queries/find-thread-task/find-thread-task.query.ts";
import { TopicNotFoundError } from "../../domain/errors/topic-not-found.error.ts";
import { requiredDir, type Topic } from "../../domain/model/topic.ts";
import {
  checkTopic,
  LEGACY_TOPIC,
  memoryDir,
} from "../../domain/model/topic-name.ts";
import type { RecallTopicPort } from "../../ports/in/recall-topic.port.ts";
import type { TopicRepository } from "../../ports/out/topic.repository.ts";
import type { RecallTopicQuery } from "./recall-topic.query.ts";

export class RecallTopicUseCase implements RecallTopicPort {
  constructor(
    private readonly topics: Pick<
      TopicRepository,
      "readTopic" | "listTopics" | "scopeDir"
    >,
    private readonly findThreadTask: FindThreadTaskPort,
  ) {}

  execute({ turn, scope, topic }: RecallTopicQuery): Topic {
    const task = this.findThreadTask.execute(
      new FindThreadTaskQuery(turn.thread),
    );
    const repo = workspaceOf(task, turn.agent)?.repo ?? null;
    const agentMem = memoryDir(turn.memoryRoot, turn.agent.id);
    const dir = requiredDir(this.topics.scopeDir(agentMem, repo, scope));
    // A name that is no writable topic never reaches a path.
    const found =
      topic === LEGACY_TOPIC || checkTopic(topic)
        ? null
        : this.topics.readTopic(dir, topic);
    if (!found) {
      const names = this.topics.listTopics(dir).map((t) => t.name);
      throw new TopicNotFoundError(scope, topic, names);
    }
    return found;
  }
}
