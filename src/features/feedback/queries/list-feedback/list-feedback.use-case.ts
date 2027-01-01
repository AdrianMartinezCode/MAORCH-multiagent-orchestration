// Feedback the caller gave (the human sees all), newest first (ADR 0126).

import { statusOf } from "../../domain/model/feedback-draft.ts";
import type { FeedbackView } from "../../domain/model/feedback-view.ts";
import type { ListFeedbackPort } from "../../ports/in/list-feedback.port.ts";
import type { ViewFeedbackPort } from "../../ports/in/view-feedback.port.ts";
import type { FeedbackRepository } from "../../ports/out/feedback.repository.ts";
import { ViewFeedbackQuery } from "../view-feedback/view-feedback.query.ts";
import type { ListFeedbackQuery } from "./list-feedback.query.ts";

export class ListFeedbackUseCase implements ListFeedbackPort {
  constructor(
    private readonly feedback: Pick<FeedbackRepository, "list">,
    private readonly viewFeedback: ViewFeedbackPort,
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
      .map((f) => this.viewFeedback.execute(new ViewFeedbackQuery(f)));
  }
}
