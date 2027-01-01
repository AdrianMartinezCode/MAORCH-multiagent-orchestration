// Feedback on a finished task's result (ADR 0126): one record per giver and
// task, updated when the giver sends it again, with what the feedback agent
// did about it. Deciding what to do is not done here.

import type { Caller } from "../../../../core/shared/caller.ts";
import type {
  Feedback,
  FeedbackAction,
  FeedbackQuery,
  NewFeedback,
} from "../../domain/model/feedback.ts";
import type {
  FeedbackStatus,
  Resolution,
} from "../../domain/model/feedback-values.ts";

export interface FeedbackRepository {
  get(id: string): Feedback | null;
  /** The giver's feedback on a task, if any. */
  of(taskId: string, givenBy: Caller): Feedback | null;
  /** Newest first. */
  list(q?: FeedbackQuery): Feedback[];
  /** The feedback whose triage task this is, if any. */
  byTriageTask(taskId: string): Feedback | null;
  /**
   * Stores new feedback, or replaces the giver's earlier feedback on the task:
   * the id stays, the outcome is cleared.
   */
  upsert(f: NewFeedback): Feedback;
  setTriage(
    id: string,
    triageTaskId: string | null,
    status: FeedbackStatus,
  ): Feedback;
  addAction(id: string, action: FeedbackAction): Feedback;
  resolve(id: string, status: Resolution, resolution: string): Feedback;
}

/** What code that reads or writes feedback takes: the feedback repository, under the name callers use. */
export type FeedbackRepos = { readonly feedback: FeedbackRepository };

// The feature adds its repositories to the store port; core never names them.
declare module "../../../../ports/store/store.ts" {
  interface FeatureRepositories extends FeedbackRepos {}
}
