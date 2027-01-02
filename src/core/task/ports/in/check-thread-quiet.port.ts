import type { UseCase } from "../../../shared/use-case.ts";
import type { CheckThreadQuietQuery } from "../../queries/check-thread-quiet/check-thread-quiet.query.ts";

export type ThreadQuiet = {
  /** No message is queued or claimed, and no question or approval is pending. */
  quiet: boolean;
  /** Set when a question or an approval in the thread waits for a person. */
  waitsOnHuman?: true;
  /** The thread's task has a subtask that has not ended. */
  openSubtasks: boolean;
};

/** Whether a thread still has something to do, or to wait for. */
export interface CheckThreadQuietPort
  extends UseCase<CheckThreadQuietQuery, ThreadQuiet> {}
