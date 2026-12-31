import type { UseCase } from "../../../shared/use-case.ts";
import type { CheckThreadVisibleQuery } from "../../queries/check-thread-visible/check-thread-visible.query.ts";

/** Whether the thread is a live task's, the caller's or below one of theirs. */
export interface CheckThreadVisiblePort
  extends UseCase<CheckThreadVisibleQuery, boolean> {}
