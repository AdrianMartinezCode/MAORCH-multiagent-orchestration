import type { UseCase } from "../../../shared/use-case.ts";
import type {
  WorkflowEntry,
  WorkflowStep,
} from "../../domain/model/workflow-listing.ts";
import type { WorkflowRun } from "../../domain/model/workflow-run.ts";
import type { FindWorkflowQuery } from "../../queries/find-workflow/find-workflow.query.ts";

/** One workflow with its runs; a broken folder has errors and no body, steps or `kindView`. */
export type WorkflowDetail = {
  entry: WorkflowEntry;
  errors: string[];
  body: string;
  steps: WorkflowStep[];
  runs: WorkflowRun[];
  kindView?: unknown;
};

export interface FindWorkflowPort
  extends UseCase<FindWorkflowQuery, WorkflowDetail> {}
