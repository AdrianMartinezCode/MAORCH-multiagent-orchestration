// A rating read from the human's reaction to a finished task (ADR 0172): a
// plain note that starts no triage and overwrites no rating given on purpose.

import type { UnitOfWork } from "../../../../core/shared/unit-of-work.ts";
import { RecordTaskEventCommand } from "../../../../core/task/commands/record-task-event/record-task-event.command.ts";
import { Task } from "../../../../core/task/domain/model/task.ts";
import type { GetTaskPort } from "../../../../core/task/ports/in/get-task.port.ts";
import type { RecordTaskEventPort } from "../../../../core/task/ports/in/record-task-event.port.ts";
import { GetTaskQuery } from "../../../../core/task/queries/get-task/get-task.query.ts";
import type { Feedback } from "../../domain/model/feedback.ts";
import {
  givenEvent,
  mayRecordReaction,
  reactionText,
} from "../../domain/model/feedback-draft.ts";
import type { RecordReactionPort } from "../../ports/in/record-reaction.port.ts";
import type { FeedbackRepository } from "../../ports/out/feedback.repository.ts";
import type { RecordReactionCommand } from "./record-reaction.command.ts";

export class RecordReactionUseCase implements RecordReactionPort {
  constructor(
    private readonly feedback: Pick<FeedbackRepository, "list" | "upsert">,
    private readonly getTask: GetTaskPort,
    private readonly recordTaskEvent: RecordTaskEventPort,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  execute({ caller, reaction }: RecordReactionCommand): Feedback | null {
    const { task } = this.getTask.execute(
      new GetTaskQuery(caller, reaction.taskId, 0),
    );
    if (!Task.isFinal(task.state)) return null;
    return this.unitOfWork.run(() => {
      const given = this.feedback.list({ taskId: task.id, limit: 1000 });
      if (!mayRecordReaction(given)) return null;
      const lesson = reactionText(reaction.lesson);
      const quote = reactionText(reaction.quote);
      const f = this.feedback.upsert({
        taskId: task.id,
        agent: task.agent,
        givenBy: caller,
        source: "reaction",
        rating: reaction.rating,
        categories: [],
        ...(lesson && { comment: lesson }),
        ...(quote && { quote }),
        status: "noted",
      });
      const updated = given.some((g) => g.givenBy === caller);
      this.recordTaskEvent.execute(
        new RecordTaskEventCommand(task.id, "feedback.given", {
          ...givenEvent(f, updated),
          source: "reaction",
        }),
      );
      return f;
    });
  }
}
