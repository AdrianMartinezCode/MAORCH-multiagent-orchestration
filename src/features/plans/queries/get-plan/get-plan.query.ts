import type { Workflow } from "../../../../core/workflow/domain/model/workflow.ts";

export class GetPlanQuery {
  constructor(
    /** The workflow the call names, loaded. */
    readonly workflow: Workflow,
    /** The thread the call comes from: a task's thread. */
    readonly thread: string,
    readonly agent: string,
    /** The run's task; picked from the caller's when absent. */
    readonly taskId?: string,
  ) {}
}
