import type { EndedThread } from "../../../message/domain/model/ended-thread.ts";
import type { Message } from "../../../message/domain/model/message.ts";
import type { UseCase } from "../../../shared/use-case.ts";
import type { CancelThreadTaskCommand } from "../../commands/cancel-thread-task/cancel-thread-task.command.ts";

/** What the caller publishes and announces after its commit. */
export type CancelledThreadTask = {
  /** The queued message for the task's caller; null when none is told. */
  readonly notice: Message | null;
  /** The subtasks' threads it cancelled. */
  readonly subtasks: EndedThread[];
};

/** The human cancelled a task's thread (ADR 0058). */
export interface CancelThreadTaskPort
  extends UseCase<CancelThreadTaskCommand, CancelledThreadTask> {}
