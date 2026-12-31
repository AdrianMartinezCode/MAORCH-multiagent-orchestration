// Named outside callers `external:<name>` with lasting tokens (ADR 0066).

import type { ExternalCaller } from "../../domain/model/external-caller.ts";

export interface ExternalCallerRepository {
  /** Creates the caller and returns its token, which is never shown again. Throws if the name is taken or invalid. */
  add(
    name: string,
    opts?: { canApprove?: boolean },
  ): { external: ExternalCaller; token: string };
  get(name: string): ExternalCaller | null;
  /** Only the CLI calls this. False when there is no such caller. */
  setCanApprove(name: string, on: boolean): boolean;
  /** Only the CLI calls this. False when there is no such caller. */
  setTrustAnswers(name: string, on: boolean): boolean;
  list(): ExternalCaller[];
  /** Whether a caller was removed. */
  remove(name: string): boolean;
  /** The caller a token belongs to, marking it seen; null for an unknown token. */
  byToken(token: string | undefined): ExternalCaller | null;
}
