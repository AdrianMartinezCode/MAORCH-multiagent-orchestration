import type { PluginRoots } from "../../../core/plugin/domain/model/plugin-root.ts";
import type { Workflow } from "../../../core/workflow/domain/model/workflow.ts";
import type {
  WorkflowListing,
  WorkflowStep,
} from "../../../core/workflow/domain/model/workflow-listing.ts";
import type { WorkflowRepository } from "../../../core/workflow/ports/out/workflow.repository.ts";
import { configRead } from "./config-read.ts";
import { definitionFolders } from "./definition-folders.ts";
import { listWorkflows } from "./workflow-listing.ts";
import {
  loadWorkflow,
  readWorkflowFile,
  workflowAt,
  workflowSteps,
} from "./workflows.ts";

/** The workflow folders of `agentsDir`'s project and of every plugin root. */
export class FsWorkflowRepository implements WorkflowRepository {
  private readonly where: ReturnType<typeof definitionFolders>;

  constructor(agentsDir: string, pluginRoots: PluginRoots = []) {
    this.where = definitionFolders(agentsDir, pluginRoots);
  }

  workflows(): WorkflowListing {
    const listings = this.where
      .folders()
      .map((f) => listWorkflows(f.agentsDir, f.scope));
    return {
      workflows: listings.flatMap((l) => l.workflows),
      errors: listings.flatMap((l) => l.errors),
      unresolved: listings.flatMap((l) => l.unresolved),
    };
  }

  workflow(dir: string): Workflow {
    const o = this.where.ownerOf(dir);
    return configRead(dir, () => loadWorkflow(dir, 1, o.agentsDir, o.scope));
  }

  workflowSteps(dir: string): WorkflowStep[] {
    const o = this.where.ownerOf(dir);
    return configRead(dir, () => workflowSteps(dir, o.agentsDir, o.scope));
  }

  workflowAt(dir: string, path: string, root: string): Workflow | undefined {
    const o = this.where.ownerOf(dir, root);
    return workflowAt({ dir }, path, o.agentsDir, o.scope);
  }

  workflowFile(wf: Workflow, file: string): string {
    return readWorkflowFile(wf, file);
  }
}
