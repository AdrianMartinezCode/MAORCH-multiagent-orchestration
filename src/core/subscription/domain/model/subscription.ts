// What outside sessions follow, and how far each was told (ADR 0118).

import type { Caller } from "../../../domain/caller.ts";

/** An outside caller in one Claude session; `session` is "" without a session id. */
export type Subscriber = { caller: Caller; session: string };

export type SubscriptionLevel = "actionable" | "all";

export type Subscription = {
  /** `task:<id>`, `agent:<id>` or `thread:<id>`. */
  target: string;
  /** Which notices wake the session: only those needing it, or every one. */
  level: SubscriptionLevel;
  createdAt: string;
};

export type SubscriberState = {
  /** The `task_events` rowid notices were delivered up to. */
  taskCursor: number;
  /** Approval and question ids already told. */
  told: string[];
};
