import type { Announce } from "./node-task.gateway.ts";

export type OwnerThreadState = {
  /** Nothing is queued or claimed, and no question or approval is pending. */
  readonly quiet: boolean;
  /** The thread's task has a subtask that has not ended. */
  readonly openSubtasks: boolean;
  /** A question or an approval in the thread waits for a person. */
  readonly waitsOnHuman?: boolean;
};

/** The threads the engine talks in: of a run's owner and of a node's task. */
export interface OwnerThreadGateway {
  /**
   * A message of the server's own, inside the caller's transaction. Nothing is
   * sent to a thread that has ended.
   */
  send(thread: string, to: string, body: string): Announce;
  quiet(thread: string): OwnerThreadState;
  /** The last thing `agent` said in the thread; empty when it said nothing. */
  lastWords(thread: string, agent: string): string;
}
