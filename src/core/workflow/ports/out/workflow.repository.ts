import type {
  WorkflowListing,
  WorkflowStep,
} from "../../../domain/workflows/listing.ts";
import type { Workflow } from "../../../domain/workflows/workflow.ts";

/**
 * The workflow folders of the project and of its plugins, read fresh on every
 * call (ADR 0108).
 */
export interface WorkflowRepository {
  /** Every workflow folder with its owner, counts and who attaches it. */
  workflows(): WorkflowListing;
  /** The workflow in `dir`; throws `AgentConfigError` when it fails to load. */
  workflow(dir: string): Workflow;
  /** The root files of the workflow in `dir` as steps; throws when it fails to load. */
  workflowSteps(dir: string): WorkflowStep[];
  /**
   * The workflow `path` (`dev-change/hotfix`) under the root folder `dir`, or
   * undefined; shared files resolve against `agentsDir`. Throws when it fails to load.
   */
  workflowAt(
    dir: string,
    path: string,
    agentsDir: string,
  ): Workflow | undefined;
  /** One file of `wf` as the agent reads it; throws on a path the router does not list. */
  workflowFile(wf: Workflow, file: string): string;
}
