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
      kind: "memory";
      op: "remember" | "forget";
      agent: AgentId;
      scope: "role" | "project";
      topic: string;
      note: string;
      by: AgentId;
      at: string;
    }
  | { kind: "task"; taskId: string; agent: AgentId; by: AgentId; at: string }
  | {
      /** The rated agent's review of a note proposed for it (ADR 0184). */
      kind: "review";
      op: "remember" | "forget";
      scope: "role" | "project";
      topic: string;
      note: string;
      agent: AgentId;
      verdict: ReviewVerdict;
      reason: string;
      model: string;
      costUsd: number | null;
      /** The triage task the note was proposed in. */
      task: string;
      at: string;
    };

export type Feedback = {
  /** `fb_` + 8 hex. */
  id: string;
  taskId: string;
  /** The agent whose result was rated. */
  agent: AgentId;
  givenBy: Caller;
  source: FeedbackSource;
  rating: Rating;
  categories: FeedbackCategory[];
  comment?: string;
  /** What the right result would have been. */
  expected?: string;
  /** The human's words a reaction rating was read from (ADR 0172). */
  quote?: string;
  status: FeedbackStatus;
  triageTaskId?: string;
  /** The feedback agent's summary of what it did and why. */
  resolution?: string;
  actions: FeedbackAction[];
  createdAt: string;
  updatedAt: string;
};

export type NewFeedback = {
  taskId: string;
  agent: AgentId;
  givenBy: Caller;
  source: FeedbackSource;
  rating: Rating;
  categories: FeedbackCategory[];
  comment?: string;
  expected?: string;
  quote?: string;
  status: FeedbackStatus;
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
