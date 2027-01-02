// Who is offered the `workflow` tool (docs/plan/workflow-graphs/w5-agents.md,
// "The tool `workflow`").

import type { AgentSpec } from "../../../../core/agent/domain/model/agent-spec.ts";

/**
 * An agent with a workflow recommended to it, by its own file or as the lead of
 * a team, or one that the rules let hand a task to somebody. The name of a
 * workflow that a member has through its team alone is no recommendation: the
 * member gets its steps and starts nothing.
 */
export const offersWorkflowTool = (
  { workflows = [], teamRole }: Pick<AgentSpec, "workflows" | "teamRole">,
  handsTasks: () => boolean,
): boolean =>
  workflows.some((w) => w.from === "agent" || teamRole === "lead") ||
  handsTasks();
