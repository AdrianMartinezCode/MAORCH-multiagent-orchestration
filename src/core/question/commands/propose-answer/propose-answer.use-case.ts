// An outside session relays its human's answer; it counts only once the human
// confirms it on the page (ADR 0144).

import type { Clock } from "../../../shared/clock.ts";
import type { EventPublisher } from "../../../shared/event.publisher.ts";
import type { UnitOfWork } from "../../../shared/unit-of-work.ts";
import { Task } from "../../../task/domain/model/task.ts";
import type { CheckThreadVisiblePort } from "../../../task/ports/in/check-thread-visible.port.ts";
import { CheckThreadVisibleQuery } from "../../../task/queries/check-thread-visible/check-thread-visible.query.ts";
import { PendingQuestionNotFoundError } from "../../domain/errors/pending-question-not-found.error.ts";
import { QuestionAlreadyAnsweredError } from "../../domain/errors/question-already-answered.error.ts";
import { Question } from "../../domain/model/question.ts";
import type { ProposeAnswerPort } from "../../ports/in/propose-answer.port.ts";
import type { QuestionRepository } from "../../ports/out/question.repository.ts";
import type { ProposeAnswerCommand } from "./propose-answer.command.ts";

export class ProposeAnswerUseCase implements ProposeAnswerPort {
  constructor(
    private readonly unitOfWork: UnitOfWork,
    private readonly questions: Pick<QuestionRepository, "get" | "save">,
    private readonly checkThreadVisible: CheckThreadVisiblePort,
    private readonly clock: Pick<Clock, "now">,
    private readonly events: Pick<EventPublisher, "publish">,
  ) {}

  execute({ caller, id, answer }: ProposeAnswerCommand): {
    question: Question;
    taskId: string;
  } {
    // `save` checks nothing: the question is read, checked and saved in here.
    const out = this.unitOfWork.run(() => {
      const refused = new PendingQuestionNotFoundError(id);
      const current = this.questions.get(id);
      // One dismissed with its thread says no more than an unknown one.
      if (!current || current.answeredBy === "cancel") throw refused;
      const taskId = Task.idOf(current.thread);
      if (
        !taskId ||
        !this.checkThreadVisible.execute(
          new CheckThreadVisibleQuery(caller, current.thread),
        )
      ) {
        throw refused;
      }
      // Only inside the caller's trees is it told apart (ADR 0223).
      if (current.status !== "pending") {
        throw new QuestionAlreadyAnsweredError(current);
      }
      const line = Question.answerText(current, answer);
      const text = answer.text?.trim();
      const question = Question.propose(
        current,
        {
          ...(answer.choices?.length && { choices: answer.choices }),
          ...(text && { text }),
          answer: line,
          by: caller,
        },
        new Date(this.clock.now()).toISOString(),
      );
      if (!question) throw refused;
      this.questions.save(question);
      return { question, taskId };
    });
    this.events.publish({ type: "question_proposed", question: out.question });
    return out;
  }
}
