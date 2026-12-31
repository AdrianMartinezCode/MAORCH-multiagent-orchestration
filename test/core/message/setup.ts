import { DismissApprovalsUseCase } from "../../../src/core/approval/commands/dismiss-approvals/dismiss-approvals.use-case.ts";
import { DismissThreadWaitsUseCase } from "../../../src/core/message/commands/dismiss-thread-waits/dismiss-thread-waits.use-case.ts";
import { DismissQuestionsUseCase } from "../../../src/core/question/commands/dismiss-questions/dismiss-questions.use-case.ts";
import { FakeClock } from "../fakes/fake-clock.ts";
import { InMemoryApprovalRepository } from "../fakes/in-memory-approval.repository.ts";
import { InMemoryQuestionRepository } from "../fakes/in-memory-question.repository.ts";

export const AT = "2030-01-01T00:00:00.000Z";

/** The real dismissals over in-memory repositories, at the time `AT`. */
export function waitsSetup() {
  const approvals = new InMemoryApprovalRepository();
  const questions = new InMemoryQuestionRepository();
  const clock = new FakeClock();
  clock.time = Date.parse(AT);
  return {
    approvals,
    questions,
    dismissWaits: new DismissThreadWaitsUseCase(
      new DismissApprovalsUseCase(approvals, clock),
      new DismissQuestionsUseCase(questions, clock),
    ),
  };
}
