import type { UseCase } from "../../../shared/use-case.ts";
import type { Attachment } from "../../domain/model/recommended-shapes.ts";
import type { WorkflowEntry } from "../../domain/model/workflow-listing.ts";
import type { ListWorkflowsQuery } from "../../queries/list-workflows/list-workflows.query.ts";

/** Each workflow with how many runs it has and how many are open. */
export type WorkflowsWithRuns = {
  workflows: (WorkflowEntry & { runs: number; running: number })[];
  /** The names in a `workflows:` that no shape has. */
  unresolved: readonly Attachment[];
};

export interface ListWorkflowsPort
  extends UseCase<ListWorkflowsQuery, WorkflowsWithRuns> {}
