import type { UseCase } from "../../../shared/use-case.ts";
import type { Approval } from "../../domain/model/approval.ts";
import type { ListPendingApprovalsQuery } from "../../queries/list-pending-approvals/list-pending-approvals.query.ts";

/** Every pending approval, oldest first, whoever it waits for. */
export interface ListPendingApprovalsPort
  extends UseCase<ListPendingApprovalsQuery, Approval[]> {}
