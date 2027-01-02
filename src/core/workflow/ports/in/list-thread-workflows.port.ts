import type { UseCase } from "../../../shared/use-case.ts";
import type { RunLabel } from "../../domain/model/workflow-run.ts";
import type { ListThreadWorkflowsQuery } from "../../queries/list-thread-workflows/list-thread-workflows.query.ts";

/** The label of each thread's newest workflow task, by thread id. */
export interface ListThreadWorkflowsPort
  extends UseCase<
    ListThreadWorkflowsQuery,
    /** `title` replaces the thread's own: only a step's thread has one. */
    Map<string, RunLabel & { title?: string }>
  > {}
