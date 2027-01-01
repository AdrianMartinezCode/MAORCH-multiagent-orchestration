import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { GetTaskTraceQuery } from "../../queries/get-task-trace/get-task-trace.query.ts";

/** The trace as JSON text; null when there is no such task. Throws HeldOutTaskError or TraceOffsetError. */
export interface GetTaskTracePort
  extends UseCase<GetTaskTraceQuery, string | null> {}
