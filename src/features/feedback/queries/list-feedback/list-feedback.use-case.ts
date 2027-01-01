// Feedback the caller gave (the human sees all), newest first (ADR 0126).

import type { FindTaskChainPort } from "../../../../core/task/ports/in/find-task-chain.port.ts";
import { FindTaskChainQuery } from "../../../../core/task/queries/find-task-chain/find-task-chain.query.ts";
import { statusOf } from "../../domain/model/feedback-draft.ts";
import {
  type FeedbackView,
  feedbackView,
} from "../../domain/model/feedback-view.ts";
import type { ListFeedbackPort } from "../../ports/in/list-feedback.port.ts";
import type { FeedbackRepository } from "../../ports/out/feedback.repository.ts";
import type { ListFeedbackQuery } from "./list-feedback.query.ts";

export class ListFeedbackUseCase implements ListFeedbackPort {
  constructor(
    private readonly feedback: Pick<FeedbackRepository, "list">,
    private readonly findTaskChain: FindTaskChainPort,
  ) {}

  execute({ caller, filter }: ListFeedbackQuery): FeedbackView[] {
    const { taskId, agent, limit } = filter;
    const status =
      filter.status === undefined ? undefined : statusOf(filter.status);
    return this.feedback
      .list({
        ...(caller !== "human" && { givenBy: caller }),
        ...(taskId && { taskId }),
        ...(agent && { agent }),
        ...(status && { status }),
        limit: limit ?? 50,
      })
      .map((f) =>
        feedbackView(
          f,
          f.triageTaskId
            ? this.findTaskChain.execute(
                new FindTaskChainQuery(f.triageTaskId),
              )[0]
            : null,
        ),
      );
  }
}
