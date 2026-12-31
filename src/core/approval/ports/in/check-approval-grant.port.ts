import type { UseCase } from "../../../shared/use-case.ts";
import type { CheckApprovalGrantQuery } from "../../queries/check-approval-grant/check-approval-grant.query.ts";

/** Whether the human granted the caller approvals; read on every call. */
export interface CheckApprovalGrantPort
  extends UseCase<CheckApprovalGrantQuery, boolean> {}
