import { QuestionClosedError } from "../../domain/errors/question-closed.error.ts";
import { QuestionNotFoundError } from "../../domain/errors/question-not-found.error.ts";
import type { Question } from "../../domain/model/question.ts";
import type { AnswerQuestionPort } from "../../ports/in/answer-question.port.ts";
import type { ConfirmAnswerPort } from "../../ports/in/confirm-answer.port.ts";
import type { QuestionRepository } from "../../ports/out/question.repository.ts";
import { AnswerQuestionCommand } from "../answer-question/answer-question.command.ts";
import type { ConfirmAnswerCommand } from "./confirm-answer.command.ts";

export class ConfirmAnswerUseCase implements ConfirmAnswerPort {
  constructor(
    private readonly questions: Pick<QuestionRepository, "get">,
    private readonly answerQuestion: AnswerQuestionPort,
  ) {}

  execute({ id, proposedAt, how }: ConfirmAnswerCommand): {
    question: Question;
  } {
    // No `await` up to `answerQuestion`, so nothing swaps the proposal between.
    const current = this.questions.get(id);
    if (!current) throw new QuestionNotFoundError(id);
    if (current.status !== "pending") {
      throw new QuestionClosedError(`question ${id} is already answered`);
    }
    const p = current.proposal;
    if (!p) throw new QuestionClosedError(`question ${id} has no proposal`);
    if (p.at !== proposedAt) {
      throw new QuestionClosedError(
        `the proposal on question ${id} changed; look at it again`,
      );
    }
    const { question } = this.answerQuestion.execute(
      new AnswerQuestionCommand(
        id,
        {
          ...(p.choices && { choices: p.choices }),
          ...(p.text && { text: p.text }),
        },
        { by: p.by, how },
      ),
    );
    return { question };
  }
}
