import { workspaceRefusal } from "../../../agent/domain/model/task-workspace.ts";
import type { FindAgentPort } from "../../../agent/ports/in/find-agent.port.ts";
import { FindAgentQuery } from "../../../agent/queries/find-agent/find-agent.query.ts";
import type { PluginRoot } from "../../../plugin/domain/model/plugin-root.ts";
import { WorkspaceRefusedError } from "../../domain/errors/workspace-refused.error.ts";
import type { ResolveTaskWorkspacePort } from "../../ports/in/resolve-task-workspace.port.ts";
import type { TaskWorkspaceGateway } from "../../ports/out/task-workspace.gateway.ts";
import type { ResolveTaskWorkspaceQuery } from "./resolve-task-workspace.query.ts";

/**
 * The workspace asked for, normalised to a repo's top (ADR 0073); throws when it
 * cannot be. An agent that does not load is left to the gate.
 */
export class ResolveTaskWorkspaceUseCase implements ResolveTaskWorkspacePort {
  constructor(
    private readonly findAgent: FindAgentPort,
    private readonly projectRoot: PluginRoot,
    private readonly workspaces: TaskWorkspaceGateway,
  ) {}

  execute({ agent, workspace }: ResolveTaskWorkspaceQuery): {
    workspace?: string;
  } {
    const target = this.findAgent.execute(new FindAgentQuery(agent));
    if (!target) return workspace === undefined ? {} : { workspace };
    const refusal = workspaceRefusal(target, workspace);
    if (refusal !== null) throw new WorkspaceRefusedError(refusal);
    if (workspace === undefined) return {};
    const found = this.workspaces.repoTop(this.projectRoot.repoDir, workspace);
    if ("error" in found) throw new WorkspaceRefusedError(found.error);
    return found;
  }
}
