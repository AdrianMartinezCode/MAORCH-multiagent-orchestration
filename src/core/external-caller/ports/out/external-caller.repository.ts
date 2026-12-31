// Named outside callers `external:<name>` with lasting tokens (ADR 0066).

import type { ExternalCaller } from "../../domain/model/external-caller.ts";

export interface ExternalCallerRepository {
  /**
   * Stores the caller and what finds it by `token`; the token itself is not
   * kept. Throws ExternalCallerExistsError if the name is taken.
   */
  add(caller: ExternalCaller, token: string): void;
  get(name: string): ExternalCaller | null;
  /** Its last use, grant and trust. An unknown name stores nothing. */
  save(caller: ExternalCaller): void;
  /** By name. */
  list(): ExternalCaller[];
  /** Whether a caller was removed. */
  remove(name: string): boolean;
  /** The caller a token belongs to; null for an unknown token. */
  byToken(token: string): ExternalCaller | null;
}
