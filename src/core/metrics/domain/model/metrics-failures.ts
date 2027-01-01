import type { Facts } from "./metrics-facts.ts";

export type FailureRow = {
  at: string;
  /** `delivery`: the message died. `turn`: the turn went through after a try failed. */
  kind: "turn" | "delivery";
  agent: string;
  thread: string;
  text: string;
};

/** How many failures the list keeps, newest first; `summary.failedTurns` has the total. */
export const FAILURES_LIMIT = 50;

/** Dead messages and turns that needed a retry, newest first. */
export function metricsFailures(facts: Facts): FailureRow[] {
  const rows: FailureRow[] = [
    ...facts.fails.map((f) => ({
      at: f.at,
      kind: "delivery" as const,
      agent: f.agent,
      thread: f.thread,
      text: f.error ?? "failed",
    })),
    ...facts.turns.flatMap((t) =>
      t.error
        ? [
            {
              at: t.at,
              kind: "turn" as const,
              agent: t.agent,
              thread: t.thread,
              text: t.error,
            },
          ]
        : [],
    ),
  ];
  rows.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  return rows.slice(0, FAILURES_LIMIT);
}
