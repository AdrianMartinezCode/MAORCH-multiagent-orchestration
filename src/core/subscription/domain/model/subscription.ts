// What outside sessions follow, and how far each was told (ADR 0118).

import type { Caller } from "../../../domain/caller.ts";
import type { Task } from "../../../task/domain/model/task.ts";
import { InvalidTargetError } from "../errors/invalid-target.error.ts";

/** An outside caller in one Claude session; `session` is "" without a session id. */
export type Subscriber = { caller: Caller; session: string };

export type SubscriptionLevel = "actionable" | "all";

export const LEVELS: readonly SubscriptionLevel[] = ["actionable", "all"];

export type Subscription = {
  /** `task:<id>`, `agent:<id>` or `thread:<id>`. */
  readonly target: string;
  /** Which notices wake the session: only those needing it, or every one. */
  readonly level: SubscriptionLevel;
  readonly createdAt: string;
};

export type TargetKind = "task" | "agent" | "thread";

/** A target as stored, and what it names. */
export type ParsedTarget = { target: string; kind: TargetKind; id: string };

export const Subscription = {
  /** Makes every new subscription. The time is passed in. */
  create: ({
    target,
    level,
    at,
  }: {
    target: string;
    level: SubscriptionLevel;
    at: string;
  }): Subscription => ({ target, level, createdAt: at }),

  /** A bare `t_…` id means `task:t_…`. */
  normalizeTarget: (raw: string): string =>
    raw.trim().startsWith("t_") ? `task:${raw.trim()}` : raw.trim(),

  parseTarget(raw: string): ParsedTarget {
    const target = Subscription.normalizeTarget(raw);
    const [kind, ...rest] = target.split(":");
    const id = rest.join(":");
    if ((kind === "task" || kind === "agent" || kind === "thread") && id) {
      return { target, kind, id };
    }
    throw new InvalidTargetError(raw);
  },

  /** Whether the caller created the task or one above it. */
  mayRead: (caller: Caller, chain: readonly Task[]): boolean =>
    chain.some((t) => t.requestedBy === caller),

  /** The subscriptions covering a task the caller may read; empty otherwise. */
  matching: (
    caller: Caller,
    subs: Subscription[],
    chain: readonly Task[],
  ): Subscription[] =>
    Subscription.mayRead(caller, chain)
      ? subs.filter((s) => Subscription.covers(s.target, chain))
      : [],

  /** Whether a target covers the task whose chain is given, the task first. */
  covers(target: string, chain: readonly Task[]): boolean {
    const task = chain[0];
    if (!task) return false;
    const [kind, ...rest] = target.split(":");
    const id = rest.join(":");
    if (kind === "task") return chain.some((t) => t.id === id);
    if (kind === "agent") return task.agent === id;
    if (kind === "thread") return task.thread === id || task.replyThread === id;
    return false;
  },
};

export type SubscriberState = {
  /** The `task_events` rowid notices were delivered up to. */
  taskCursor: number;
  /** Approval and question ids already told. */
  told: string[];
};

/** A session id as Claude Code writes it; anything else is refused. */
export const isSessionId = (s: string): boolean =>
  /^[A-Za-z0-9_-]{1,64}$/.test(s);

/** What a session did through a bridge that sent no session id (ADR 0124). */
export type Claim = {
  subscribe: { target: string; level?: SubscriptionLevel }[];
  unsubscribe: string[];
};

export type ClaimResult = {
  subscribed: string[];
  unsubscribed: string[];
  skipped: string[];
};
