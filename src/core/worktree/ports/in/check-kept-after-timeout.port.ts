import type { UseCase } from "../../../shared/use-case.ts";
import type { CheckKeptAfterTimeoutQuery } from "../../queries/check-kept-after-timeout/check-kept-after-timeout.query.ts";

/** Whether the thread's task is failed and has a `run.timeout` or `run.stalled` event. */
export interface CheckKeptAfterTimeoutPort
  extends UseCase<CheckKeptAfterTimeoutQuery, boolean> {}
