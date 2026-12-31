// An outside session relays its human's answer; it counts only once the human
// confirms it on the page (ADR 0144).

import type { Clock } from "../../../../ports/clock.ts";
import type { EventPublisher } from "../../../../ports/events.ts";
import type { Caller } from "../../../domain/caller.ts";
import { DomainError } from "../../../shared/domain.error.ts";
import type { UnitOfWork } from "../../../shared/unit-of-work.ts";
import { Task } from "../../../task/domain/model/task.ts";
import type { CheckThreadEndedPort } from "../../../task/ports/in/check-thread-ended.port.ts";
import type { GetTaskPort } from "../../../task/ports/in/get-task.port.ts";
import { CheckThreadEndedQuery } from "../../../task/queries/check-thread-ended/check-thread-ended.query.ts";
import { GetTaskQuery } from "../../../task/queries/get-task/get-task.query.ts";
import { QuestionNotFoundError } from "../../domain/errors/question-not-found.error.ts";
import { Question } from "../../domain/model/question.ts";
import type { ProposeAnswerPort } from "../../ports/in/propose-answer.port.ts";
import type { QuestionRepository } from "../../ports/out/question.repository.ts";
import type { ProposeAnswerCommand } from "./propose-answer.command.ts";

export class ProposeAnswerUseCase implements ProposeAnswerPort {
  constructor(
    private readonly unitOfWork: UnitOfWork,
    private readonly questions: Pick<QuestionRepository, "get" | "save">,
    private readonly checkThreadEnded: CheckThreadEndedPort,
    private readonly getTask: GetTaskPort,
    private readonly clock: Pick<Clock, "now">,
    private readonly events: EventPublisher,
  ) {}

  execute({ caller, id, answer }: ProposeAnswerCommand): {
    question: Question;
    taskId: string;
  } {
    // `save` checks nothing: the question is read, checked and saved in here.
    const out = this.unitOfWork.run(() => {
      const refused = new QuestionNotFoundError(id, { ofCaller: true });
      const current = this.questions.get(id);
      if (current?.status !== "pending") throw refused;
      const taskId = Task.idOf(current.thread);
      if (
        !taskId ||
        this.checkThreadEnded.execute(
          new CheckThreadEndedQuery(current.thread),
        ) ||
        !this.inTreeOf(caller, taskId)
      ) {
        throw refused;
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
    this.events.emit({ type: "question_proposed", question: out.question });
    return out;
  }

  /** Whether the task is the caller's, or below one of the caller's. */
  private inTreeOf(caller: Caller, taskId: string): boolean {
    try {
      this.getTask.execute(new GetTaskQuery(caller, taskId, 0));
      return true;
    } catch (e) {
      if (e instanceof DomainError) return false;
      throw e;
    }
  }
}
