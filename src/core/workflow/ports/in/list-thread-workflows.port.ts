import type { UseCase } from "../../../shared/use-case.ts";
import type { ListThreadWorkflowsQuery } from "../../queries/list-thread-workflows/list-thread-workflows.query.ts";

/** `workflow` and `step` of each thread's newest workflow task, by thread id. */
export interface ListThreadWorkflowsPort
  extends UseCase<
    ListThreadWorkflowsQuery,
    Map<string, { workflow: string; step?: string }>
  > {}
