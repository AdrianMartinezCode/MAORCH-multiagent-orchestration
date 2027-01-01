import type { Caller } from "../../../shared/caller.ts";
import type { NewApproval } from "../../domain/model/approval.ts";

export class GrantApprovalCommand {
  constructor(
    readonly caller: Caller,
    readonly request: NewApproval,
    readonly reason: string,
  ) {}
}
