// What stops new steps of a run, and what ends it for its owner's turns.

/** `max_thread_turns` of rules/core/limits.pl, which `turn_limit/1` reads. */
export const THREAD_TURNS = 30;

/** Turns kept so that the owner can still read the report and answer. */
export const KEPT_TURNS = 3;

export type UsedUpLimit = "budget" | "hours";

/** The reason of an attempt that waits for one of these. */
export const USED: Readonly<Record<UsedUpLimit, string>> = {
  budget: "the budget of the run is used up",
  hours: "the time of the run is over",
};
