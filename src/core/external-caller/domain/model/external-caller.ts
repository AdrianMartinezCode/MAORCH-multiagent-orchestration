// Named outside callers `external:<name>` with lasting tokens (ADR 0066).

import { InvalidExternalNameError } from "../errors/invalid-external-name.error.ts";

export type ExternalCaller = {
  readonly name: string;
  readonly createdAt: string;
  readonly lastSeenAt?: string;
  /** Whether it may decide approvals in its task trees (ADR 0093). */
  readonly canApprove: boolean;
  /** Whether its relayed answers to questions apply at once, without the page's Confirm (ADR 0146). */
  readonly trustsAnswers: boolean;
};

const NAME = /^[a-z0-9][a-z0-9-]{0,31}$/;

export const ExternalCaller = {
  /** Makes every new caller, so the rule for names is checked in one place. */
  create({
    name,
    at,
    canApprove = false,
  }: {
    name: string;
    at: string;
    canApprove?: boolean;
  }): ExternalCaller {
    if (!NAME.test(name)) throw new InvalidExternalNameError(name);
    return { name, createdAt: at, canApprove, trustsAnswers: false };
  },

  withGrant: (caller: ExternalCaller, on: boolean): ExternalCaller => ({
    ...caller,
    canApprove: on,
  }),

  withTrust: (caller: ExternalCaller, on: boolean): ExternalCaller => ({
    ...caller,
    trustsAnswers: on,
  }),

  /** The caller after a use of its token. */
  seen: (caller: ExternalCaller, at: string): ExternalCaller => ({
    ...caller,
    lastSeenAt: at,
  }),
};
