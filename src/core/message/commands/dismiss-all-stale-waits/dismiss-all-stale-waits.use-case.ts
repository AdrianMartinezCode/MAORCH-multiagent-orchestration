import type { Approval } from "../../../approval/domain/model/approval.ts";
import type { ListOpenApprovalsPort } from "../../../approval/ports/in/list-open-approvals.port.ts";
import { ListOpenApprovalsQuery } from "../../../approval/queries/list-open-approvals/list-open-approvals.query.ts";
import type { Question } from "../../../question/domain/model/question.ts";
import type { ListPendingQuestionsPort } from "../../../question/ports/in/list-pending-questions.port.ts";
import { ListPendingQuestionsQuery } from "../../../question/queries/list-pending-questions/list-pending-questions.query.ts";
import type { UnitOfWork } from "../../../shared/unit-of-work.ts";
import type { DismissedWaits } from "../../domain/model/ended-thread.ts";
import type { DismissAllStaleWaitsPort } from "../../ports/in/dismiss-all-stale-waits.port.ts";
import type { DismissStaleWaitsPort } from "../../ports/in/dismiss-stale-waits.port.ts";
import { DismissStaleWaitsCommand } from "../dismiss-stale-waits/dismiss-stale-waits.command.ts";
import type { DismissAllStaleWaitsCommand } from "./dismiss-all-stale-waits.command.ts";

export class DismissAllStaleWaitsUseCase implements DismissAllStaleWaitsPort {
  constructor(
    private readonly unitOfWork: UnitOfWork,
    private readonly listOpenApprovals: ListOpenApprovalsPort,
    private readonly listPendingQuestions: ListPendingQuestionsPort,
    private readonly dismissStaleWaits: DismissStaleWaitsPort,
  ) {}

  execute(_command: DismissAllStaleWaitsCommand): DismissedWaits {
    return this.unitOfWork.run(() => {
      const threads = new Set(
        [
          ...this.listOpenApprovals.execute(new ListOpenApprovalsQuery()),
          ...this.listPendingQuestions.execute(new ListPendingQuestionsQuery()),
        ].map((waiting) => waiting.thread),
      );
      const approvals: Approval[] = [];
      const questions: Question[] = [];
      for (const thread of threads) {
        const stale = this.dismissStaleWaits.execute(
          new DismissStaleWaitsCommand(thread),
        );
        if (!stale) continue;
        approvals.push(...stale.approvals);
        questions.push(...stale.questions);
      }
      return { approvals, questions };
    });
  }
}
