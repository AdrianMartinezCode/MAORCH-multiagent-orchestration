// The feedback that the turn's task triages, or why it does not (ADR 0126).

import type { Feedback } from "../../domain/model/feedback.ts";
import { triagedFeedback } from "../../domain/model/triage-request.ts";
import type { FindTriagedFeedbackPort } from "../../ports/in/find-triaged-feedback.port.ts";
import type { FeedbackRepository } from "../../ports/out/feedback.repository.ts";
import type { FindTriagedFeedbackQuery } from "./find-triaged-feedback.query.ts";

export class FindTriagedFeedbackUseCase implements FindTriagedFeedbackPort {
  constructor(private readonly feedback: Pick<FeedbackRepository, "get">) {}

  execute({ id, thread }: FindTriagedFeedbackQuery): Feedback {
    return triagedFeedback(this.feedback.get(id), id, thread);
  }
}
