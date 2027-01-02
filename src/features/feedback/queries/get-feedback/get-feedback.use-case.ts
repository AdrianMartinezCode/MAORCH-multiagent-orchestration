// One feedback with its triage task's state, whoever gave it (ADR 0126).

import type { FeedbackView } from "../../domain/model/feedback-view.ts";
import type { GetFeedbackPort } from "../../ports/in/get-feedback.port.ts";
import type { ViewFeedbackPort } from "../../ports/in/view-feedback.port.ts";
import type { FeedbackRepository } from "../../ports/out/feedback.repository.ts";
import { ViewFeedbackQuery } from "../view-feedback/view-feedback.query.ts";
import type { GetFeedbackQuery } from "./get-feedback.query.ts";

export class GetFeedbackUseCase implements GetFeedbackPort {
  constructor(
    private readonly feedback: Pick<FeedbackRepository, "get">,
    private readonly viewFeedback: ViewFeedbackPort,
  ) {}

  execute({ id }: GetFeedbackQuery): FeedbackView | null {
    const f = this.feedback.get(id);
    return f ? this.viewFeedback.execute(new ViewFeedbackQuery(f)) : null;
  }
}
