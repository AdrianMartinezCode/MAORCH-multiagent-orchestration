// One feedback with its triage task's state, whoever gave it (ADR 0126).

import type { FindTaskChainPort } from "../../../../core/task/ports/in/find-task-chain.port.ts";
import { FindTaskChainQuery } from "../../../../core/task/queries/find-task-chain/find-task-chain.query.ts";
import {
  type FeedbackView,
  feedbackView,
} from "../../domain/model/feedback-view.ts";
import type { GetFeedbackPort } from "../../ports/in/get-feedback.port.ts";
import type { FeedbackRepository } from "../../ports/out/feedback.repository.ts";
import type { GetFeedbackQuery } from "./get-feedback.query.ts";

export class GetFeedbackUseCase implements GetFeedbackPort {
  constructor(
    private readonly feedback: Pick<FeedbackRepository, "get">,
    private readonly findTaskChain: FindTaskChainPort,
  ) {}

  execute({ id }: GetFeedbackQuery): FeedbackView | null {
    const f = this.feedback.get(id);
    if (!f) return null;
    const [triage] = f.triageTaskId
      ? this.findTaskChain.execute(new FindTaskChainQuery(f.triageTaskId))
      : [];
    return feedbackView(f, triage);
  }
}
