// What a finished task shows the caller of its feedback (ADR 0126).

import type { FindTaskChainPort } from "../../../../core/task/ports/in/find-task-chain.port.ts";
import { FindTaskChainQuery } from "../../../../core/task/queries/find-task-chain/find-task-chain.query.ts";
import { ratable } from "../../domain/model/feedback-draft.ts";
import type { FeedbackView } from "../../domain/model/feedback-view.ts";
import type { FindTaskFeedbackPort } from "../../ports/in/find-task-feedback.port.ts";
import type { ViewFeedbackPort } from "../../ports/in/view-feedback.port.ts";
import type { FeedbackRepository } from "../../ports/out/feedback.repository.ts";
import { ViewFeedbackQuery } from "../view-feedback/view-feedback.query.ts";
import type { FindTaskFeedbackQuery } from "./find-task-feedback.query.ts";

export class FindTaskFeedbackUseCase implements FindTaskFeedbackPort {
  constructor(
    private readonly feedback: Pick<FeedbackRepository, "of">,
    private readonly findTaskChain: FindTaskChainPort,
    private readonly viewFeedback: ViewFeedbackPort,
  ) {}

  execute({
    taskId,
    caller,
  }: FindTaskFeedbackQuery): { given: FeedbackView | null } | null {
    const [task] = this.findTaskChain.execute(new FindTaskChainQuery(taskId));
    if (!task || !ratable(task)) return null;
    const f = this.feedback.of(task.id, caller);
    if (!f) return { given: null };
    return { given: this.viewFeedback.execute(new ViewFeedbackQuery(f)) };
  }
}
