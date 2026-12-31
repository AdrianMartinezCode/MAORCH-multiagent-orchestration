import type { NewApproval } from "../../domain/model/approval.ts";

export class RequestApprovalCommand {
  constructor(readonly request: NewApproval) {}
}
