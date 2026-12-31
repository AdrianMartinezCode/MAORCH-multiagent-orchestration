// Whether a caller may take an action on a task, by the task's own state.
import type { ApprovalStore } from "../../../../ports/store/approval.ts";
import type { QuestionStore } from "../../../../ports/store/question.ts";
import type { Caller } from "../../../domain/caller.ts";
import { Task } from "../../domain/model/task.ts";
import type { CheckTaskActionPort } from "../../ports/in/check-task-action.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import type { CheckTaskActionQuery } from "./check-task-action.query.ts";

/**
 * Why `actor` may not take a task action, or null. Checked before the gate:
 * which task an action touches is structure, not policy. Only the task's own
 * agent updates it, from inside its thread. Whose task a reply, cancel or read
 * names goes to the gate as a relation (ADR 0090, 0114).
 */
export class CheckTaskActionUseCase implements CheckTaskActionPort {
  constructor(
    private readonly tasks: Pick<TaskRepository, "get" | "ofThread">,
    private readonly approvals: Pick<ApprovalStore, "pending">,
    private readonly questions: Pick<QuestionStore, "pending">,
  ) {}

  execute({ action, actor, thread }: CheckTaskActionQuery): string | null {
    if (action.kind === "update_task") {
      const task = thread === undefined ? null : this.tasks.ofThread(thread);
      if (!task || task.agent !== actor) {
        return "update_task works only on a task you are doing, from its thread";
      }
      return Task.isFinal(task.state)
        ? `task ${task.id} is ${task.state}`
        : null;
    }
    if (action.kind === "reply_task") {
      const task = this.tasks.get(action.taskId);
      if (!task) return `no task ${action.taskId}`;
      // A working task takes the reply for its next turn (ADR 0146), unless it
      // waits on the human: a reply cannot stand in for their answer (ADR 0144).
      if (task.state === "working") return this.whyHumanOnly(task, actor);
      if (task.state !== "input-required") {
        return `task ${task.id} is ${task.state}, not waiting for input`;
      }
    }
    // Whose task it is goes to the gate as `cancel_task(Relation)` (ADR 0090).
    if (action.kind === "cancel_task") {
      const task = this.tasks.get(action.taskId);
      if (!task) return `no task ${action.taskId}`;
      if (Task.isFinal(task.state)) return `task ${task.id} is ${task.state}`;
    }
    if (action.kind === "create_task" && action.agent === actor) {
      return "an agent cannot hand a task to itself";
    }
    return null;
  }

  /**
   * Why a reply to a working task cannot help: it waits on a question or an
   * approval that only the human answers (ADR 0144), or null.
   */
  private whyHumanOnly(task: Task, actor: Caller): string | null {
    // The oldest question or approval in the thread that waits on the human.
    const q = this.questions.pending().find((x) => x.thread === task.thread);
    if (q) {
      const relay = actor.startsWith("external:")
        ? `; relay your human's own answer with answer_question ${q.id}, which they confirm on the page unless they trust this session's relays`
        : "";
      return `task ${task.id} waits on a human question (${q.id}); only the human can answer it, on the page or with \`pnpm cli answer ${q.id} <option>\`${relay}`;
    }
    const a = this.approvals.pending().find((x) => x.thread === task.thread);
    return a
      ? `task ${task.id} waits on an approval (${a.id}); only the human decides it, on the page or with \`pnpm cli approve ${a.id}\``
      : null;
  }
}
