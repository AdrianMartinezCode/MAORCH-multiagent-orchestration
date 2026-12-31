import { DismissApprovalsCommand } from "../../../approval/commands/dismiss-approvals/dismiss-approvals.command.ts";
import type { DismissApprovalsPort } from "../../../approval/ports/in/dismiss-approvals.port.ts";
import { DismissQuestionsCommand } from "../../../question/commands/dismiss-questions/dismiss-questions.command.ts";
import type { DismissQuestionsPort } from "../../../question/ports/in/dismiss-questions.port.ts";
import type { DismissedWaits } from "../../domain/model/ended-thread.ts";
import type { DismissThreadWaitsPort } from "../../ports/in/dismiss-thread-waits.port.ts";
import type { DismissThreadWaitsCommand } from "./dismiss-thread-waits.command.ts";

/** Runs inside the caller's transaction and publishes nothing. */
export class DismissThreadWaitsUseCase implements DismissThreadWaitsPort {
  constructor(
    private readonly dismissApprovals: DismissApprovalsPort,
    private readonly dismissQuestions: DismissQuestionsPort,
  ) {}

  execute({ thread, reason }: DismissThreadWaitsCommand): DismissedWaits {
    return {
      approvals: this.dismissApprovals.execute(
        new DismissApprovalsCommand(thread, reason),
      ),
      questions: this.dismissQuestions.execute(
        new DismissQuestionsCommand(thread),
      ),
    };
  }
}
