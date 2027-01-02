import { projectPath } from "../../../../../adapters/out/git/git-workspace.gateway.ts";
import type { AgentId } from "../../../../../core/agent/domain/model/agent-id.ts";
import { worktreeName } from "../../../../../core/worktree/domain/model/instance-name.ts";
import type { AgentWorktreeGateway } from "../../../ports/out/agent-worktree.gateway.ts";

export class GitAgentWorktreeGateway implements AgentWorktreeGateway {
  branch(agent: AgentId, instance?: string): string | null {
    try {
      return worktreeName(agent, instance).branch;
    } catch {
      return null;
    }
  }

  projectPath(root: string, path: string): string {
    return projectPath(root, path);
  }
}
