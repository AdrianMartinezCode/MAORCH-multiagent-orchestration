import { AgentConfigError } from "../../../src/core/shared/agent-config.error.ts";
import {
  findSub,
  type Workflow,
} from "../../../src/core/workflow/domain/model/workflow.ts";
import {
  stepsOf,
  type WorkflowListing,
  type WorkflowStep,
} from "../../../src/core/workflow/domain/model/workflow-listing.ts";
import { workflowFileEntry } from "../../../src/core/workflow/domain/model/workflow-router.ts";
import type { WorkflowRepository } from "../../../src/core/workflow/ports/out/workflow.repository.ts";

/** A dir with no workflow given is one that fails to load. */
export class InMemoryWorkflowRepository implements WorkflowRepository {
  constructor(
    private readonly listing: WorkflowListing,
    private readonly loaded: Workflow[],
    /** File bodies, by `<workflow dir>/<path>`. */
    private readonly bodies: ReadonlyMap<string, string>,
  ) {}

  put(wf: Workflow): void {
    const at = this.loaded.findIndex((w) => w.dir === wf.dir);
    if (at < 0) this.loaded.push(wf);
    else this.loaded[at] = wf;
  }

  workflows(): WorkflowListing {
    return {
      ...this.listing,
      workflows: this.listing.workflows.map((entry) => {
        const wf = this.loaded.find((w) => w.dir === entry.dir);
        return wf ? { ...entry, description: wf.description } : entry;
      }),
    };
  }

  workflow(dir: string): Workflow {
    const wf = this.loaded.find((w) => w.dir === dir);
    if (!wf) throw new AgentConfigError(`${dir}/WORKFLOW.md`, null, "broken");
    return wf;
  }

  workflowSteps(dir: string): WorkflowStep[] {
    return stepsOf(this.workflow(dir));
  }

  workflowAt(dir: string, path: string): Workflow | undefined {
    return findSub(this.workflow(dir), path.split("/").slice(1));
  }

  workflowFile(wf: Workflow, file: string): string {
    const { path } = workflowFileEntry(wf, file);
    return this.bodies.get(`${wf.dir}/${path}`) ?? "";
  }
}
