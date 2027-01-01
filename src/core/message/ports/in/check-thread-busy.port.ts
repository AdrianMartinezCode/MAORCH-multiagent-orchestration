import type { UseCase } from "../../../shared/use-case.ts";
import type { CheckThreadBusyQuery } from "../../queries/check-thread-busy/check-thread-busy.query.ts";

/** Whether a message of the thread is still queued or claimed. */
export interface CheckThreadBusyPort
  extends UseCase<CheckThreadBusyQuery, boolean> {}
