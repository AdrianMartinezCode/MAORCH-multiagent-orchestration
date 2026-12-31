import type { ListPendingApprovalsPort } from "../../../approval/ports/in/list-pending-approvals.port.ts";
import { ListPendingApprovalsQuery } from "../../../approval/queries/list-pending-approvals/list-pending-approvals.query.ts";
import type { ListPendingQuestionsPort } from "../../../question/ports/in/list-pending-questions.port.ts";
import { ListPendingQuestionsQuery } from "../../../question/queries/list-pending-questions/list-pending-questions.query.ts";
import { Task } from "../../domain/model/task.ts";
import type { ListTasksWaitingOnHumanPort } from "../../ports/in/list-tasks-waiting-on-human.port.ts";
import type { ListTasksWaitingOnHumanQuery } from "./list-tasks-waiting-on-human.query.ts";

/**
 * A pending question or approval in a task's thread: the task waits on the
 * human, which its state alone does not show (ADR 0174).
 */
export class ListTasksWaitingOnHumanUseCase
  implements ListTasksWaitingOnHumanPort
{
  constructor(
    private readonly listPendingApprovals: ListPendingApprovalsPort,
    private readonly listPendingQuestions: ListPendingQuestionsPort,
  ) {}

  execute(
    _query: ListTasksWaitingOnHumanQuery,
  ): ReadonlyMap<string, readonly string[]> {
    const waits = new Map<string, string[]>();
    const add = (thread: string, what: string) => {
      const id = Task.idOf(thread);
      if (id) waits.set(id, [...(waits.get(id) ?? []), what]);
    };
    for (const q of this.listPendingQuestions.execute(
      new ListPendingQuestionsQuery(),
    )) {
      add(q.thread, `question ${q.id}`);
    }
    for (const a of this.listPendingApprovals.execute(
      new ListPendingApprovalsQuery(),
    )) {
      add(a.thread, `approval ${a.id}`);
    }
    return waits;
  }
}
