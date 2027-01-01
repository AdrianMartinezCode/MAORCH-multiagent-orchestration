import type { UseCase } from "../../../shared/use-case.ts";
import type { Approval } from "../../domain/model/approval.ts";
import type { ListApprovalsQuery } from "../../queries/list-approvals/list-approvals.query.ts";

/** The pending approvals in the caller's live task trees, oldest first. */
export interface ListApprovalsPort
  extends UseCase<ListApprovalsQuery, Approval[]> {}
