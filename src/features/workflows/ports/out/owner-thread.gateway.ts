import type { Announce } from "./node-task.gateway.ts";

export type OwnerThreadState = {
  /** Nothing is queued or claimed, and no question or approval is pending. */
  readonly quiet: boolean;
  /** The thread's task has a subtask that has not ended. */
  readonly openSubtasks: boolean;
};

/** The thread in which the engine talks to a run's owner. */
export interface OwnerThreadGateway {
  /**
   * A message of the server's own, inside the caller's transaction. Nothing is
   * sent to a thread that has ended.
   */
  send(thread: string, to: string, body: string): Announce;
  quiet(thread: string): OwnerThreadState;
}
