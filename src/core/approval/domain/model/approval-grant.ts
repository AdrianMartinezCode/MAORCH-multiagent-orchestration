// An outside caller sees and decides approvals only with the human's grant
// (ADR 0093).

import type { Caller } from "../../../shared/caller.ts";
import { ApprovalsNotGrantedError } from "../errors/approvals-not-granted.error.ts";

/** Throws for a caller that was not granted it. */
export function requireApprovalGrant(caller: Caller, granted: boolean): void {
  if (!granted) throw new ApprovalsNotGrantedError(caller);
}
