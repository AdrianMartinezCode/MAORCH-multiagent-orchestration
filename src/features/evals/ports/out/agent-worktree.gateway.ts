import type { AgentId } from "../../../../core/agent/domain/model/agent-id.ts";

export interface AgentWorktreeGateway {
  /** The branch of the agent's worktree, its own or the instance's; null when none can be named. */
  branch(agent: AgentId, instance?: string): string | null;
  /** A folder as written in a task or an agent, read from `root`; `~` is the home. */
  projectPath(root: string, path: string): string;
}
