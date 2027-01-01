import type { Workflow } from "../../../../../core/workflow/domain/model/workflow.ts";
import type { WorkflowRepository } from "../../../../../core/workflow/ports/out/workflow.repository.ts";
import type { PlanWorkflowReader } from "../../../ports/out/plan-workflow.reader.ts";

export class DefinitionsPlanWorkflowReader implements PlanWorkflowReader {
  constructor(
    private readonly workflows: Pick<
      WorkflowRepository,
      "workflows" | "workflow"
    >,
  ) {}

  load(dir: string): Workflow {
    return this.workflows.workflow(dir);
  }

  find(name: string): Workflow | null {
    const entry = this.workflows
      .workflows()
      .workflows.find((w) => w.name === name);
    if (!entry) return null;
    try {
      return this.workflows.workflow(entry.dir);
    } catch {
      // A broken folder still shows the stored plan, with agents as written.
      return null;
    }
  }
}
