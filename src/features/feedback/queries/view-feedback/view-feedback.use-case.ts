// A feedback as it is shown: with the state of its triage task (ADR 0126).

import type { FindTaskChainPort } from "../../../../core/task/ports/in/find-task-chain.port.ts";
import { FindTaskChainQuery } from "../../../../core/task/queries/find-task-chain/find-task-chain.query.ts";
import {
  type FeedbackView,
  feedbackView,
} from "../../domain/model/feedback-view.ts";
import type { ViewFeedbackPort } from "../../ports/in/view-feedback.port.ts";
import type { ViewFeedbackQuery } from "./view-feedback.query.ts";

export class ViewFeedbackUseCase implements ViewFeedbackPort {
  constructor(private readonly findTaskChain: FindTaskChainPort) {}

  execute({ feedback }: ViewFeedbackQuery): FeedbackView {
    const [triage] = feedback.triageTaskId
      ? this.findTaskChain.execute(
          new FindTaskChainQuery(feedback.triageTaskId),
        )
      : [];
    return feedbackView(feedback, triage);
  }
}
