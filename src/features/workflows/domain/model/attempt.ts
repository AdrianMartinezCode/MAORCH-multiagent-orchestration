// An attempt: one row of work that the engine has to do for a run
// (docs/plan/workflow-graphs/w4-engine.md, "The parts"): a node, its execution,
// the item of a `for_each`, and the try. The domain's state says that an
// execution runs; the attempt says how far the engine is with it. Nothing
// deletes one.

import type { RunValues } from "./run.ts";

/** What tells one attempt from every other. */
export type AttemptKey = {
  readonly runId: string;
  readonly node: string;
  /** The number of the node's execution, from 1. */
  readonly execution: number;
  /** The index of the item of a `for_each`. */
  readonly item?: number;
  /** From 1, one more after each error. */
  readonly try: number;
};

export type AttemptState = "waiting" | "running" | "held" | "ended";

/** The one thing an attempt is carried out by. */
export type AttemptWork = {
  /** `run` is a nested run, `message` one to the owner. */
  readonly kind: "task" | "run" | "question" | "message";
  readonly id: string;
};

export type Attempt = AttemptKey & {
  readonly state: AttemptState;
  /** Why it waits or is held. */
  readonly reason?: string;
  readonly by?: AttemptWork;
  readonly outcome?: string;
  readonly outputs?: RunValues;
  readonly error?: string;
  readonly costUsd: number;
  readonly startedAt?: string;
  readonly endedAt?: string;
  /** Whether the owner was told what needs it. */
  readonly told: boolean;
  /** The agent of the node was asked for its missing `finish_node`. */
  readonly reminded: boolean;
  /** The owner was reminded that this waits for it. */
  readonly ownerReminded?: true;
  /** The gate rule that wants an approval for this step. */
  readonly askedRule?: string;
  /** The approval for `askedRule` was given; it holds for this one task. */
  readonly approved?: true;
};

/**
 * Whether an attempt in `from` may change into one in `to`. An ended one never
 * changes, not even to stay ended, and what runs was handed out, so it does not
 * wait again.
 */
export function stateMayFollow(from: AttemptState, to: AttemptState): boolean {
  if (from === "ended") return false;
  return !(from === "running" && to === "waiting");
}
