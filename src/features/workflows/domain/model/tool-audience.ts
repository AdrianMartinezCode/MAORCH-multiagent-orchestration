// Who is offered the `workflow` tool (docs/plan/workflow-graphs/w5-agents.md,
// "The tool `workflow`").

import type { AgentEntry } from "../../../../core/agent/domain/model/agent-entry.ts";
import type { AgentSpec } from "../../../../core/agent/domain/model/agent-spec.ts";

/**
 * An agent that may hand tasks to somebody, or has a workflow recommended to
 * it. `others` are the agents as a list shows them to this one.
 */
export function offersWorkflowTool(
  { id, workflows = [] }: Pick<AgentSpec, "id" | "workflows">,
  others: readonly Pick<AgentEntry, "id" | "acceptsTasks">[],
): boolean {
  return (
    workflows.length > 0 || others.some((o) => o.id !== id && o.acceptsTasks)
  );
}
