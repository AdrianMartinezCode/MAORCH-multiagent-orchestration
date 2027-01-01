import type { Task } from "../../../task/domain/model/task.ts";
import type { WorkflowListing } from "../../domain/model/workflow-listing.ts";

export class FindRunStepsQuery {
  constructor(
    /** Each task with the name of the workflow it is a run of. */
    readonly runs: readonly { name: string; task: Task }[],
    /** The listing when the caller has already read it. */
    readonly listing?: WorkflowListing,
  ) {}
}
