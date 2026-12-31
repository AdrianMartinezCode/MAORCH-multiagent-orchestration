import type { ApprovalStore } from "../../../../ports/store/approval.ts";
import type { QuestionStore } from "../../../../ports/store/question.ts";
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
    private readonly approvals: Pick<ApprovalStore, "pending">,
    private readonly questions: Pick<QuestionStore, "pending">,
  ) {}

  execute(
    _query: ListTasksWaitingOnHumanQuery,
  ): ReadonlyMap<string, readonly string[]> {
    const waits = new Map<string, string[]>();
    const add = (thread: string, what: string) => {
      const id = Task.idOf(thread);
      if (id) waits.set(id, [...(waits.get(id) ?? []), what]);
    };
    for (const q of this.questions.pending()) {
      add(q.thread, `question ${q.id}`);
    }
    for (const a of this.approvals.pending()) {
      add(a.thread, `approval ${a.id}`);
    }
    return waits;
  }
}
