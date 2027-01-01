// What was done about the feedback a task triages (ADR 0126), with the tasks
// created for a change linked to it.

import type { Clock } from "../../../../core/shared/clock.ts";
import type { UnitOfWork } from "../../../../core/shared/unit-of-work.ts";
import { RecordTaskEventCommand } from "../../../../core/task/commands/record-task-event/record-task-event.command.ts";
import type { FindTaskChainPort } from "../../../../core/task/ports/in/find-task-chain.port.ts";
import type { RecordTaskEventPort } from "../../../../core/task/ports/in/record-task-event.port.ts";
import { FindTaskChainQuery } from "../../../../core/task/queries/find-task-chain/find-task-chain.query.ts";
import type { Feedback } from "../../domain/model/feedback.ts";
import { resolutionOf } from "../../domain/model/feedback-draft.ts";
import {
  newLinks,
  resolutionSummary,
  resolvedEvent,
  triagedFeedback,
} from "../../domain/model/triage-request.ts";
import type { ResolveFeedbackPort } from "../../ports/in/resolve-feedback.port.ts";
import type { FeedbackRepository } from "../../ports/out/feedback.repository.ts";
import type { ResolveFeedbackCommand } from "./resolve-feedback.command.ts";

export class ResolveFeedbackUseCase implements ResolveFeedbackPort {
  constructor(
    private readonly feedback: Pick<
      FeedbackRepository,
      "get" | "addAction" | "resolve"
    >,
    private readonly findTaskChain: FindTaskChainPort,
    private readonly recordTaskEvent: RecordTaskEventPort,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  execute({
    feedbackId,
    thread,
    by,
    resolution,
  }: ResolveFeedbackCommand): Feedback {
    const feedback = triagedFeedback(
      this.feedback.get(feedbackId),
      feedbackId,
      thread,
    );
    const status = resolutionOf(resolution.status);
    const summary = resolutionSummary(resolution.summary);
    const at = new Date(this.clock.now()).toISOString();
    return this.unitOfWork.run(() => {
      for (const taskId of newLinks(feedback, resolution.tasks)) {
        const [task] = this.findTaskChain.execute(
          new FindTaskChainQuery(taskId),
        );
        if (!task) continue;
        this.feedback.addAction(feedbackId, {
          kind: "task",
          taskId,
          agent: task.agent,
          by,
          at,
        });
      }
      const f = this.feedback.resolve(feedbackId, status, summary);
      this.recordTaskEvent.execute(
        new RecordTaskEventCommand(
          f.taskId,
          "feedback.resolved",
          resolvedEvent(f, by),
        ),
      );
      return f;
    });
  }
}
