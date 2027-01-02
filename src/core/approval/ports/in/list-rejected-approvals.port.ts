import type { UseCase } from "../../../shared/use-case.ts";
import type { Approval } from "../../domain/model/approval.ts";
import type { ListRejectedApprovalsQuery } from "../../queries/list-rejected-approvals/list-rejected-approvals.query.ts";

/** The requests a person rejected: `Approval.rejectedByPerson`. */
export interface ListRejectedApprovalsPort
  extends UseCase<ListRejectedApprovalsQuery, Approval[]> {}
