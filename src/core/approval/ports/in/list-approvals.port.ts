import type { UseCase } from "../../../shared/use-case.ts";
import type { Approval } from "../../domain/model/approval.ts";
import type { ListApprovalsQuery } from "../../queries/list-approvals/list-approvals.query.ts";

/** Pending approvals, oldest first. */
export interface ListApprovalsPort
  extends UseCase<ListApprovalsQuery, Approval[]> {}
