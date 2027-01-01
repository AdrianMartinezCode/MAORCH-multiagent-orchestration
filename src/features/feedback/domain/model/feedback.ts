import type { AgentId } from "../../../../core/agent/domain/model/agent-id.ts";

import type { Caller } from "../../../../core/shared/caller.ts";

import type {
  FeedbackCategory,
  FeedbackSource,
  FeedbackStatus,
  Rating,
  ReactionSettings,
  ReadOutcome,
  Resolution,
} from "./feedback-values.ts";

/** What the rated agent said of a proposed note; `failed` is no usable answer (ADR 0184). */
export type ReviewVerdict = "accept" | "reject" | "unsure" | "failed";

/** Something done about a feedback, kept as its provenance. */
export type FeedbackAction =
  | {
      readonly kind: "memory";
      readonly op: "remember" | "forget";
      readonly agent: AgentId;
      readonly scope: "role" | "project";
      readonly topic: string;
      readonly note: string;
      readonly by: AgentId;
      readonly at: string;
    }
  | {
      readonly kind: "task";
      readonly taskId: string;
      readonly agent: AgentId;
      readonly by: AgentId;
      readonly at: string;
    }
  | {
      /** The rated agent's review of a note proposed for it (ADR 0184). */
      readonly kind: "review";
      readonly op: "remember" | "forget";
      readonly scope: "role" | "project";
      readonly topic: string;
      readonly note: string;
      readonly agent: AgentId;
      readonly verdict: ReviewVerdict;
      readonly reason: string;
      readonly model: string;
      readonly costUsd: number | null;
      /** The triage task the note was proposed in. */
      readonly task: string;
      readonly at: string;
    };

export type Feedback = {
  /** `fb_` + 8 hex. */
  readonly id: string;
  readonly taskId: string;
  /** The agent whose result was rated. */
  readonly agent: AgentId;
  readonly givenBy: Caller;
  readonly source: FeedbackSource;
  readonly rating: Rating;
  readonly categories: readonly FeedbackCategory[];
  readonly comment?: string;
  /** What the right result would have been. */
  readonly expected?: string;
  /** The human's words a reaction rating was read from (ADR 0172). */
  readonly quote?: string;
  readonly status: FeedbackStatus;
  readonly triageTaskId?: string;
  /** The feedback agent's summary of what it did and why. */
  readonly resolution?: string;
  readonly actions: readonly FeedbackAction[];
  readonly createdAt: string;
  readonly updatedAt: string;
};

export type NewFeedback = {
  readonly taskId: string;
  readonly agent: AgentId;
  readonly givenBy: Caller;
  readonly source: FeedbackSource;
  readonly rating: Rating;
  readonly categories: readonly FeedbackCategory[];
  readonly comment?: string;
  readonly expected?: string;
  readonly quote?: string;
  readonly status: FeedbackStatus;
};

export type FeedbackQuery = {
  givenBy?: Caller;
  agent?: AgentId;
  taskId?: string;
  status?: FeedbackStatus;
  limit?: number;
};

/** What became of a message read, set when its read ends. */
export type ReadResult = {
  taskId?: string | null;
  rating: Rating | "none" | null;
  costUsd: number | null;
  outcome: ReadOutcome;
};
