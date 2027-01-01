import type { UseCase } from "../../../shared/use-case.ts";
import type { CheckThreadEndedQuery } from "../../queries/check-thread-ended/check-thread-ended.query.ts";

/**
 * Why nothing in the thread can be decided any more: its task ended badly.
 * Null when it can.
 */
export interface CheckThreadEndedPort
  extends UseCase<CheckThreadEndedQuery, string | null> {}
