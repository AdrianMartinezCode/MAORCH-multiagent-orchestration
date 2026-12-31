import type { Caller } from "../../../domain/caller.ts";
import { DomainError } from "../../../shared/domain.error.ts";
import { Task } from "../../../task/domain/model/task.ts";
import type { CheckThreadEndedPort } from "../../../task/ports/in/check-thread-ended.port.ts";
import type { GetTaskPort } from "../../../task/ports/in/get-task.port.ts";
import { CheckThreadEndedQuery } from "../../../task/queries/check-thread-ended/check-thread-ended.query.ts";
import { GetTaskQuery } from "../../../task/queries/get-task/get-task.query.ts";
import type { Approval } from "../../domain/model/approval.ts";
import type { ListApprovalsPort } from "../../ports/in/list-approvals.port.ts";
import type { ListPendingApprovalsPort } from "../../ports/in/list-pending-approvals.port.ts";
import { ListPendingApprovalsQuery } from "../list-pending-approvals/list-pending-approvals.query.ts";
import type { ListApprovalsQuery } from "./list-approvals.query.ts";

export class ListApprovalsUseCase implements ListApprovalsPort {
  constructor(
    private readonly listPendingApprovals: ListPendingApprovalsPort,
    private readonly checkThreadEnded: CheckThreadEndedPort,
    private readonly getTask: GetTaskPort,
  ) {}

  execute({ caller }: ListApprovalsQuery): Approval[] {
    return this.listPendingApprovals
      .execute(new ListPendingApprovalsQuery())
      .filter((approval) => this.isIn(approval.thread, caller));
  }

  /** Whether the thread is a live task's, the caller's or below one of theirs. */
  private isIn(thread: string, caller: Caller): boolean {
    const id = Task.idOf(thread);
    if (!id) return false;
    if (this.checkThreadEnded.execute(new CheckThreadEndedQuery(thread))) {
      return false;
    }
    try {
      this.getTask.execute(new GetTaskQuery(caller, id, 0));
      return true;
    } catch (e) {
      if (e instanceof DomainError) return false;
      throw e;
    }
  }
}
