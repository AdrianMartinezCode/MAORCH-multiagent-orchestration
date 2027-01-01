// What outside sessions follow, and how far each was told (ADR 0118).

import type { Caller } from "../../../shared/caller.ts";
import type { Task } from "../../../task/domain/model/task.ts";
import { taskRelation } from "../../../task/domain/model/task-relation.ts";
import { InvalidTargetError } from "../errors/invalid-target.error.ts";

/** An outside caller in one Claude session; `session` is "" without a session id. */
export type Subscriber = { caller: Caller; session: string };

export type SubscriptionLevel = "actionable" | "all";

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

/** The kind and id a normalized target names; null for a bad one. */
function split(target: string): { kind: TargetKind; id: string } | null {
  const [kind, ...rest] = target.split(":");
  const id = rest.join(":");
  if ((kind === "task" || kind === "agent" || kind === "thread") && id) {
    return { kind, id };
  }
  return null;
}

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

  /**
   * Where a subscribe at `from` starts a session, so that it hears only what
   * comes next (ADR 0118): a new one at `from`; a known one that follows
   * nothing there too, its cursor never going back. Null keeps what is stored,
   * for a session that still follows something.
   */
  startAt(
    state: SubscriberState | null,
    followed: readonly Subscription[],
    from: number,
  ): SubscriberState | null {
    if (!state) return { taskCursor: from, told: [] };
    return followed.length === 0
      ? { ...state, taskCursor: Math.max(state.taskCursor, from) }
      : null;
  },

  /**
   * What is stored for `asked`: a target already followed keeps its first
   * `createdAt` and takes the new level.
   */
  repeated(
    followed: readonly Subscription[],
    asked: Subscription,
  ): Subscription {
    const known = followed.find((s) => s.target === asked.target);
    return known ? { ...known, level: asked.level } : asked;
  },

  /** A bare `t_…` id means `task:t_…`. */
  normalizeTarget: (raw: string): string =>
    raw.trim().startsWith("t_") ? `task:${raw.trim()}` : raw.trim(),

  parseTarget(raw: string): ParsedTarget {
    const target = Subscription.normalizeTarget(raw);
    const parts = split(target);
    if (!parts) throw new InvalidTargetError(raw);
    return { target, ...parts };
  },

  /** The task a `task:<id>` target names; null for any other. */
  taskIdOf(target: string): string | null {
    const parts = split(target);
    return parts?.kind === "task" ? parts.id : null;
  },

  /** Whether the caller created the task or one above it. */
  mayRead(caller: Caller, chain: readonly Task[]): boolean {
    const relation = taskRelation(chain, caller);
    return relation === "own" || relation === "below";
  },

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
    const parts = split(target);
    if (!parts) return false;
    const { kind, id } = parts;
    if (kind === "task") return chain.some((t) => t.id === id);
    if (kind === "agent") return task.agent === id;
    return task.thread === id || task.replyThread === id;
  },
};

export type SubscriberState = {
  /** The `task_events` rowid notices were delivered up to. */
  readonly taskCursor: number;
  /** Approval and question ids already told. */
  readonly told: readonly string[];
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
