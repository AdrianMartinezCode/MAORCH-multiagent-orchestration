import type { ListPendingApprovalsPort } from "../../../approval/ports/in/list-pending-approvals.port.ts";
import { ListPendingApprovalsQuery } from "../../../approval/queries/list-pending-approvals/list-pending-approvals.query.ts";
import type { CheckThreadBusyPort } from "../../../message/ports/in/check-thread-busy.port.ts";
import { CheckThreadBusyQuery } from "../../../message/queries/check-thread-busy/check-thread-busy.query.ts";
import type { ListPendingQuestionsPort } from "../../../question/ports/in/list-pending-questions.port.ts";
import { ListPendingQuestionsQuery } from "../../../question/queries/list-pending-questions/list-pending-questions.query.ts";
import { humanWaits, waitsOnSubtask } from "../../domain/model/task-run.ts";
import type {
  CheckThreadQuietPort,
  ThreadQuiet,
} from "../../ports/in/check-thread-quiet.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import type { CheckThreadQuietQuery } from "./check-thread-quiet.query.ts";

export class CheckThreadQuietUseCase implements CheckThreadQuietPort {
  constructor(
    private readonly tasks: Pick<TaskRepository, "ofThread" | "children">,
    private readonly checkThreadBusy: CheckThreadBusyPort,
    private readonly listPendingApprovals: ListPendingApprovalsPort,
    private readonly listPendingQuestions: ListPendingQuestionsPort,
  ) {}

  execute({ thread, ignoreSubtasks }: CheckThreadQuietQuery): ThreadQuiet {
    const task = this.tasks.ofThread(thread);
    const subtasks = task ? this.tasks.children(task.id) : [];
    const waits = this.waitsOnHuman(thread);
    return {
      quiet:
        !this.checkThreadBusy.execute(new CheckThreadBusyQuery(thread)) &&
        !waits,
      ...(waits && { waitsOnHuman: true as const }),
      openSubtasks: waitsOnSubtask(
        subtasks.filter((s) => !ignoreSubtasks.includes(s.id)),
      ),
    };
  }

  /** Whether something in the thread waits on the human: a question or an approval. */
  private waitsOnHuman(thread: string): boolean {
    const { question, approval } = humanWaits(
      thread,
      this.listPendingQuestions.execute(new ListPendingQuestionsQuery()),
      this.listPendingApprovals.execute(new ListPendingApprovalsQuery()),
    );
    return question !== undefined || approval !== undefined;
  }
}
