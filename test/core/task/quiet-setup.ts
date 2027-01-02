import { ApplyTaskChangesCommand } from "../../../src/core/task/commands/apply-task-changes/apply-task-changes.command.ts";
import { WithdrawTaskQuestionCommand } from "../../../src/core/task/commands/withdraw-task-question/withdraw-task-question.command.ts";
import { WithdrawTaskQuestionUseCase } from "../../../src/core/task/commands/withdraw-task-question/withdraw-task-question.use-case.ts";
import type { TaskChange } from "../../../src/core/task/domain/model/task-change.ts";
import { FindQuietQuestionQuery } from "../../../src/core/task/queries/find-quiet-question/find-quiet-question.query.ts";
import { FindQuietQuestionUseCase } from "../../../src/core/task/queries/find-quiet-question/find-quiet-question.use-case.ts";
import { setup as base } from "./setup.ts";

/** A working task `a`, and what a test does to it. */
export function setup() {
  const s = base();
  const { thread } = s.task("a");
  const apply = (change: TaskChange) =>
    s.apply.execute(new ApplyTaskChangesCommand([change]));
  const ask = (question = "which?") =>
    apply({
      op: "update",
      taskId: "a",
      state: "input-required",
      message: question,
      quiet: true,
    });
  const reply = (message = "yes", via?: string) =>
    apply({
      op: "reply",
      taskId: "a",
      from: "boss",
      message,
      ...(via && { via }),
    });
  const find = () =>
    new FindQuietQuestionUseCase(s.tasks).execute(
      new FindQuietQuestionQuery("a"),
    );
  const withdraw = (seq: number) =>
    new WithdrawTaskQuestionUseCase(s.tasks, s.moveTask).execute(
      new WithdrawTaskQuestionCommand("a", seq),
    );
  const state = () => s.tasks.get("a")?.state;
  /** Messages queued for the task's agent, in its thread. */
  const toAgent = () =>
    s.queue.messages.filter((m) => m.thread === thread && m.to === "worker");
  return { ...s, thread, apply, ask, reply, find, withdraw, state, toAgent };
}
