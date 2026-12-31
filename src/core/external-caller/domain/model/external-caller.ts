// Named outside callers `external:<name>` with lasting tokens (ADR 0066).

export type ExternalCaller = {
  name: string;
  createdAt: string;
  lastSeenAt?: string;
  /** Whether it may decide approvals in its task trees (ADR 0093). */
  canApprove: boolean;
  /** Whether its relayed answers to questions apply at once, without the page's Confirm (ADR 0146). */
  trustsAnswers: boolean;
};
