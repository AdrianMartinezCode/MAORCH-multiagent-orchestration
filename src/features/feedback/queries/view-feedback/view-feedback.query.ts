import type { Feedback } from "../../domain/model/feedback.ts";

export class ViewFeedbackQuery {
  constructor(readonly feedback: Feedback) {}
}
