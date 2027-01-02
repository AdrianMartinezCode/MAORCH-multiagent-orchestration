import type { Task } from "../../../../core/task/domain/model/task.ts";
import type { TaskOpening } from "../../../../core/task/domain/model/task-change.ts";
import type { AskingMessage } from "../../domain/model/run-opening.ts";
import type { OwnerTask } from "./owner-task.reader.ts";

/** A task that is not stored yet, and what a run's checks read of it. */
export type NewOwnerTask = {
  readonly task: Task;
  readonly owner: OwnerTask;
};

/** The task that a start in a conversation opens for its run. */
export interface NewOwnerTaskGateway {
  message(id: string): AskingMessage | null;
  /** The tasks already opened for the conversation, oldest first. */
  openedFrom(thread: string): readonly Task[];
  /**
   * The repo that a task of the agent would have for `folder`, or for the
   * agent's default workspace without one; the problem when there is none.
   */
  repo(
    agent: string,
    folder: string | undefined,
  ): { readonly repo: string } | { readonly problem: string };
  /** The gate's answer on a task of the agent that names the repo. */
  mayWorkIn(agent: string, repo: string): boolean;
  /**
   * The task as it would be: asked for by the human, with the agent's budget
   * and, when given, the repo. `cause` is the message the turn answers.
   */
  toBe(ask: {
    readonly agent: string;
    readonly thread: string;
    readonly cause: string;
    readonly tainted: boolean;
    readonly workspace?: string;
  }): NewOwnerTask;
  /**
   * Stores it and sends its first message, in the caller's transaction.
   * Call the returned function after the commit: it announces them.
   */
  create(task: Task, input: string, opening: () => TaskOpening): () => void;
}
