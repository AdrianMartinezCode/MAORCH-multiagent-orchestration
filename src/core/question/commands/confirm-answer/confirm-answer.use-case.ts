import { QuestionNotFoundError } from "../../domain/errors/question-not-found.error.ts";
import { Question } from "../../domain/model/question.ts";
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
    const p = Question.confirmable(current, proposedAt);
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
