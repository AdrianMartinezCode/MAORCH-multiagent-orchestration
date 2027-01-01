// One feedback with its task and the rated agent's memory for that task: what
// the curator reads (ADR 0126).

import type { AgentSpec } from "../../../../core/agent/domain/model/agent-spec.ts";
import type { FindAgentPort } from "../../../../core/agent/ports/in/find-agent.port.ts";
import { FindAgentQuery } from "../../../../core/agent/queries/find-agent/find-agent.query.ts";
import type { Task } from "../../../../core/task/domain/model/task.ts";
import { workspaceOf } from "../../../../core/task/domain/model/task-workspace.ts";
import type { FindTaskChainPort } from "../../../../core/task/ports/in/find-task-chain.port.ts";
import type { FindThreadTaskPort } from "../../../../core/task/ports/in/find-thread-task.port.ts";
import type { ListLatestTaskEventsPort } from "../../../../core/task/ports/in/list-latest-task-events.port.ts";
import type { ListSubtasksPort } from "../../../../core/task/ports/in/list-subtasks.port.ts";
import { FindTaskChainQuery } from "../../../../core/task/queries/find-task-chain/find-task-chain.query.ts";
import { FindThreadTaskQuery } from "../../../../core/task/queries/find-thread-task/find-thread-task.query.ts";
import { ListLatestTaskEventsQuery } from "../../../../core/task/queries/list-latest-task-events/list-latest-task-events.query.ts";
import { ListSubtasksQuery } from "../../../../core/task/queries/list-subtasks/list-subtasks.query.ts";
import type { MemoryScope } from "../../../memory/domain/model/topic.ts";
import type { ListScopeTopicsPort } from "../../../memory/ports/in/list-scope-topics.port.ts";
import { ListScopeTopicsQuery } from "../../../memory/queries/list-scope-topics/list-scope-topics.query.ts";
import { FeedbackNotFoundError } from "../../domain/errors/feedback-not-found.error.ts";
import { DETAIL_EVENTS, shownTopic } from "../../domain/model/feedback-view.ts";
import type {
  FeedbackDetails,
  GetFeedbackDetailsPort,
} from "../../ports/in/get-feedback-details.port.ts";
import type { ViewFeedbackPort } from "../../ports/in/view-feedback.port.ts";
import type { FeedbackRepository } from "../../ports/out/feedback.repository.ts";
import { ViewFeedbackQuery } from "../view-feedback/view-feedback.query.ts";
import type { GetFeedbackDetailsQuery } from "./get-feedback-details.query.ts";

export class GetFeedbackDetailsUseCase implements GetFeedbackDetailsPort {
  constructor(
    private readonly feedback: Pick<FeedbackRepository, "get">,
    private readonly findTaskChain: FindTaskChainPort,
    private readonly listLatestTaskEvents: ListLatestTaskEventsPort,
    private readonly listSubtasks: ListSubtasksPort,
    private readonly findAgent: FindAgentPort,
    private readonly findThreadTask: FindThreadTaskPort,
    private readonly listScopeTopics: ListScopeTopicsPort,
    private readonly viewFeedback: ViewFeedbackPort,
  ) {}

  execute({
    feedbackId,
    memoryRoot,
  }: GetFeedbackDetailsQuery): FeedbackDetails {
    const f = this.feedback.get(feedbackId);
    if (!f) throw new FeedbackNotFoundError(feedbackId);
    const task = this.taskOf(f.taskId);
    const view = this.viewFeedback.execute(new ViewFeedbackQuery(f));
    const spec = this.findAgent.execute(new FindAgentQuery(f.agent)) ?? null;
    const repo = spec
      ? this.repoOf(spec, task?.thread ?? `task:${f.taskId}`)
      : null;
    const listed = (scope: MemoryScope) =>
      this.listScopeTopics.execute(
        new ListScopeTopicsQuery(f.agent, memoryRoot, repo, scope),
      );
    // No folder: no project, or a repo that keeps no project memory.
    const project = listed("project");
    return {
      feedback: view,
      task: task
        ? {
            task,
            subtasks: this.listSubtasks.execute(new ListSubtasksQuery(task.id)),
            events: this.listLatestTaskEvents.execute(
              new ListLatestTaskEventsQuery(task.id, DETAIL_EVENTS),
            ),
          }
        : null,
      agent: spec,
      memory: {
        role: listed("role").topics.map(shownTopic),
        project:
          repo && project.folder !== null
            ? { repo, topics: project.topics.map(shownTopic) }
            : null,
      },
    };
  }

  private taskOf(id: string): Task | undefined {
    return this.findTaskChain.execute(new FindTaskChainQuery(id))[0];
  }

  private repoOf(spec: AgentSpec, thread: string): string | null {
    const task = this.findThreadTask.execute(new FindThreadTaskQuery(thread));
    return workspaceOf(task, spec)?.repo ?? null;
  }
}
