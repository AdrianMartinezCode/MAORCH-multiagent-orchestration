import type { Clock } from "../../../shared/clock.ts";
import { Question } from "../../domain/model/question.ts";
import type { WithdrawQuestionPort } from "../../ports/in/withdraw-question.port.ts";
import type { QuestionRepository } from "../../ports/out/question.repository.ts";
import type { WithdrawQuestionCommand } from "./withdraw-question.command.ts";

/** Runs inside the caller's transaction. */
export class WithdrawQuestionUseCase implements WithdrawQuestionPort {
  constructor(
    private readonly questions: Pick<QuestionRepository, "get" | "save">,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  execute({ id }: WithdrawQuestionCommand): Question | null {
    const current = this.questions.get(id);
    if (!current?.quiet) return null;
    const closed = Question.dismiss(
      current,
      new Date(this.clock.now()).toISOString(),
    );
    if (closed) this.questions.save(closed);
    return closed;
  }
}
