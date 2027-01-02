import { AgentConfigError } from "../../../shared/agent-config.error.ts";
import { UnreadableWorkflowError } from "../../domain/errors/unreadable-workflow.error.ts";
import { WorkflowNotFoundError } from "../../domain/errors/workflow-not-found.error.ts";
import { renderRouter } from "../../domain/model/workflow-router.ts";
import type { ReadWorkflowPort } from "../../ports/in/read-workflow.port.ts";
import type { WorkflowRepository } from "../../ports/out/workflow.repository.ts";
import type { ReadWorkflowQuery } from "./read-workflow.query.ts";

export class ReadWorkflowUseCase implements ReadWorkflowPort {
  constructor(
    private readonly workflows: Pick<
      WorkflowRepository,
      "workflowAt" | "workflowFile"
    >,
    /** The `agents/` folder, which shared files resolve against. */
    private readonly agentsDir: string,
  ) {}

  execute({ attached, workflow, file }: ReadWorkflowQuery): string {
    const root = workflow.split("/")[0];
    const def = attached?.find((w) => w.name === root);
    const dir = def?.dir;
    if (!dir) throw new WorkflowNotFoundError(workflow);
    try {
      const found = this.workflows.workflowAt(
        dir,
        workflow,
        this.agentsDir,
      );
      if (!found) throw new WorkflowNotFoundError(workflow);
      return file === undefined
        ? renderRouter(found, workflow)
        : this.workflows.workflowFile(found, file);
    } catch (err) {
      if (err instanceof AgentConfigError) {
        throw new UnreadableWorkflowError(err.message);
      }
      throw err;
    }
  }
}
