// An agent's rating of a subtask it asked for (ADR 0173 §7): stored as source
// agent and status noted, so the feedback agent never triages it.

import type { UnitOfWork } from "../../../../core/shared/unit-of-work.ts";
import { RecordTaskEventCommand } from "../../../../core/task/commands/record-task-event/record-task-event.command.ts";
import { TaskNotFoundError } from "../../../../core/task/domain/errors/task-not-found.error.ts";
import type { FindTaskChainPort } from "../../../../core/task/ports/in/find-task-chain.port.ts";
import type { RecordTaskEventPort } from "../../../../core/task/ports/in/record-task-event.port.ts";
import { FindTaskChainQuery } from "../../../../core/task/queries/find-task-chain/find-task-chain.query.ts";
import {
  categoriesOf,
  checkEnded,
  checkNotTrial,
  checkSubtask,
  givenEvent,
  ratingOf,
  text,
} from "../../domain/model/feedback-draft.ts";
import {
  type FeedbackView,
  feedbackView,
} from "../../domain/model/feedback-view.ts";
import type { RateSubtaskPort } from "../../ports/in/rate-subtask.port.ts";
import type { FeedbackRepository } from "../../ports/out/feedback.repository.ts";
import type { RateSubtaskCommand } from "./rate-subtask.command.ts";

export class RateSubtaskUseCase implements RateSubtaskPort {
  constructor(
    private readonly feedback: Pick<FeedbackRepository, "of" | "upsert">,
    private readonly findTaskChain: FindTaskChainPort,
    private readonly recordTaskEvent: RecordTaskEventPort,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  execute({
    by,
    currentTask,
    taskId,
    given,
  }: RateSubtaskCommand): FeedbackView {
    const [task] = this.findTaskChain.execute(new FindTaskChainQuery(taskId));
    if (!task) throw new TaskNotFoundError(taskId, { ofCaller: false });
    checkSubtask(task, currentTask);
    checkEnded(task);
    const root = this.findTaskChain
      .execute(new FindTaskChainQuery(currentTask))
      .at(-1);
    checkNotTrial(task, root?.requestedBy);
    const rating = ratingOf(given.rating);
    const comment = text(given.comment, "comment");
    const expected = text(given.expected, "expected");
    const categories = categoriesOf(given.categories);
    return this.unitOfWork.run(() => {
      const earlier = this.feedback.of(task.id, by);
      const f = this.feedback.upsert({
        taskId: task.id,
        agent: task.agent,
        givenBy: by,
        source: "agent",
        rating,
        categories,
        ...(comment && { comment }),
        ...(expected && { expected }),
        status: "noted",
      });
      this.recordTaskEvent.execute(
        new RecordTaskEventCommand(
          task.id,
          "feedback.given",
          givenEvent(f, earlier !== null),
        ),
      );
      // A noted rating has no triage task.
      return feedbackView(f, null);
    });
  }
}
