import type { UseCase } from "../../../shared/use-case.ts";
import type {
  WorkflowEntry,
  WorkflowStep,
} from "../../domain/model/workflow-listing.ts";
import type { WorkflowRun } from "../../domain/model/workflow-run.ts";
import type { FindWorkflowQuery } from "../../queries/find-workflow/find-workflow.query.ts";

/** One workflow with its steps and its runs, newest first. */
export type WorkflowDetail = {
  entry: WorkflowEntry;
  steps: WorkflowStep[];
  runs: WorkflowRun[];
};

export interface FindWorkflowPort
  extends UseCase<FindWorkflowQuery, WorkflowDetail> {}
