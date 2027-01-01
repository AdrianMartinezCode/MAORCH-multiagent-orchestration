/**
 * A session's running totals as its last committed turn's result gave them
 * (ADR 0175): Claude Code results carry the session's totals so far, also
 * after a resume, so a turn's own share is its result minus these.
 */
export type SessionTotals = {
  readonly sessionId: string;
  readonly costUsd?: number;
  readonly input: number;
  readonly cached: number;
  readonly output: number;
  /**
   * Cost beyond `costUsd` that failed runs already charged to the thread's task
   * (ADR 0192).
   */
  readonly chargedUsd?: number;
};

/** A Claude Code session and the hash of the system prompt it started with. */
export type Session = {
  readonly id: string;
  readonly promptHash: string | null;
  readonly totals?: SessionTotals;
};
