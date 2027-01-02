import type { UseCase } from "../../../shared/use-case.ts";
import type {
  WorkflowEntry,
  WorkflowListing,
} from "../../domain/model/workflow-listing.ts";
import type { ListWorkflowsQuery } from "../../queries/list-workflows/list-workflows.query.ts";

/** The listing, each workflow with how many runs it has and how many are open. */
export type WorkflowsWithRuns = Omit<WorkflowListing, "workflows"> & {
  workflows: (WorkflowEntry & { runs: number; running: number })[];
};

export interface ListWorkflowsPort
  extends UseCase<ListWorkflowsQuery, WorkflowsWithRuns> {}
