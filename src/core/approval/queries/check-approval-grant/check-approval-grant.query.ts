import type { Caller } from "../../../domain/caller.ts";

export class CheckApprovalGrantQuery {
  constructor(readonly caller: Caller) {}
}
