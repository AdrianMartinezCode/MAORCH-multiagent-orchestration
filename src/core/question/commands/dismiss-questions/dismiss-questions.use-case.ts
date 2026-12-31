import type { Clock } from "../../../../ports/clock.ts";
import { Question } from "../../domain/model/question.ts";
import type { DismissQuestionsPort } from "../../ports/in/dismiss-questions.port.ts";
import type { QuestionRepository } from "../../ports/out/question.repository.ts";
import type { DismissQuestionsCommand } from "./dismiss-questions.command.ts";

/** Runs inside the caller's transaction. */
export class DismissQuestionsUseCase implements DismissQuestionsPort {
  constructor(
    private readonly questions: Pick<
      QuestionRepository,
      "pendingOfThread" | "save"
    >,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  execute({ thread }: DismissQuestionsCommand): Question[] {
    const at = new Date(this.clock.now()).toISOString();
    const dismissed: Question[] = [];
    for (const question of this.questions.pendingOfThread(thread)) {
      const closed = Question.dismiss(question, at);
      if (!closed) continue;
      this.questions.save(closed);
      dismissed.push(closed);
    }
    return dismissed;
  }
}
