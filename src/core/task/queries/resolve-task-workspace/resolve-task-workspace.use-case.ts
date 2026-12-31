import type { Definitions } from "../../../../ports/definitions.ts";
import type { Workspace } from "../../../../ports/workspace.ts";
import { WorkspaceRefusedError } from "../../domain/errors/workspace-refused.error.ts";
import type { ResolveTaskWorkspacePort } from "../../ports/in/resolve-task-workspace.port.ts";
import type { ResolveTaskWorkspaceQuery } from "./resolve-task-workspace.query.ts";

/**
 * The workspace asked for, normalised to a repo's top (ADR 0073); throws when it
 * cannot be. An agent that does not load is left to the gate.
 */
export class ResolveTaskWorkspaceUseCase implements ResolveTaskWorkspacePort {
  constructor(
    private readonly definitions: Pick<Definitions, "spec" | "root">,
    private readonly workspaces: Pick<Workspace, "taskWorkspace">,
  ) {}

  execute({ agent, workspace }: ResolveTaskWorkspaceQuery): {
    workspace?: string;
  } {
    const target = this.definitions.spec(agent);
    if (!target) return workspace === undefined ? {} : { workspace };
    const found = this.workspaces.taskWorkspace(
      this.definitions.root.repoDir,
      target,
      workspace,
    );
    if ("error" in found) throw new WorkspaceRefusedError(found.error);
    return found;
  }
}
