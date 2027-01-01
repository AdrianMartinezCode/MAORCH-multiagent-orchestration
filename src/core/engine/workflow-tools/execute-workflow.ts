import type { FeatureTool } from "../../../features/types.ts";
import { DomainError } from "../../shared/domain.error.ts";
import { ReadWorkflowQuery } from "../../workflow/queries/read-workflow/read-workflow.query.ts";
import { asRead } from "./workflow-action.ts";

/** The folder is read on every call, so an edit shows at once. The gate has already allowed the path. */
export const executeWorkflow: NonNullable<FeatureTool["execute"]> = (
  action,
  ctx,
) => {
  const { workflow, file } = asRead(action);
  try {
    return ctx.readWorkflow.execute(
      new ReadWorkflowQuery(ctx.spec.workflows, workflow, file),
    );
  } catch (err) {
    if (err instanceof DomainError) return `error: ${err.message}`;
    throw err;
  }
};
