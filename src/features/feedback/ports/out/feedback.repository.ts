// Feedback on a finished task's result (ADR 0126): one record per giver and
// task, updated when the giver sends it again, with what the feedback agent
// did about it. Deciding what to do is not done here (src/features/feedback/).
// The allowed values and their lists (`RATINGS`, ...) are in ../domain/values.ts.

import type { AgentId } from "../../../../core/agent/domain/model/agent-id.ts";
import type { Caller } from "../../../../core/shared/caller.ts";
import type {
  Feedback,
  FeedbackAction,
  FeedbackQuery,
  NewFeedback,
  ReadResult,
  ReviewVerdict,
} from "../../domain/model/feedback.ts";
import type {
  FeedbackCategory,
  FeedbackSource,
  FeedbackStatus,
  Rating,
  ReactionSettings,
  ReadOutcome,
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

/** Whether reactions are read and how much (ADR 0172), kept in the `settings` table. */
export interface ReactionSettingsRepository {
  /** The stored value, or the default (off) when there is none or it cannot be read. */
  get(): ReactionSettings;
  /** Throws on a value out of range. */
  put(settings: ReactionSettings): void;
}

/** The messages read, to read each once, cap the calls a day and measure the cost (ADR 0172). */
export interface ReactionReadRepository {
  /**
   * Notes that the message `key` is being read; false when it already was, so
   * the caller skips it. `at` is the time, ISO, for tests and a pinned clock.
   */
  claim(
    key: string,
    session: string,
    taskId: string | null,
    at?: string,
  ): boolean;
  finish(key: string, result: ReadResult): void;
  /** Reads that called the reader on this UTC day (`YYYY-MM-DD`): every one but those with no candidate task. */
  callsToday(dayUtc: string): number;
}

/** What code that reads or writes feedback takes: the feedback repository, under the name callers use. */
export type FeedbackRepos = { readonly feedback: FeedbackRepository };

/** What the reaction flow takes besides the feedback itself. */
export type ReactionRepos = {
  readonly reactionSettings: ReactionSettingsRepository;
  readonly reactionReads: ReactionReadRepository;
};

// The feature adds its repositories to the store port; core never names them.
declare module "../../../../ports/store/store.ts" {
  interface FeatureRepositories extends FeedbackRepos, ReactionRepos {}
}
