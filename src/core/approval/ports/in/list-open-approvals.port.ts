import type { UseCase } from "../../../shared/use-case.ts";
import type { Approval } from "../../domain/model/approval.ts";
import type { ListOpenApprovalsQuery } from "../../queries/list-open-approvals/list-open-approvals.query.ts";

/** Pending, or approved and not used yet; oldest first. */
export interface ListOpenApprovalsPort
  extends UseCase<ListOpenApprovalsQuery, Approval[]> {}
