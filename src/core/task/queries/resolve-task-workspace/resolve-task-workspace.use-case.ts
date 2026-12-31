import type { Definitions } from "../../../../ports/definitions.ts";
import type { Workspace } from "../../../../ports/workspace.ts";
import type { ResolveTaskWorkspacePort } from "../../ports/in/resolve-task-workspace.port.ts";
import type { ResolveTaskWorkspaceQuery } from "./resolve-task-workspace.query.ts";

/**
 * The workspace asked for, normalised to a repo's top (ADR 0073), or why it
 * cannot be. An agent that does not load is left to the gate.
 */
export class ResolveTaskWorkspaceUseCase implements ResolveTaskWorkspacePort {
  constructor(
    private readonly definitions: Pick<Definitions, "spec" | "root">,
    private readonly workspaces: Pick<Workspace, "taskWorkspace">,
  ) {}

  execute({
    agent,
    workspace,
  }: ResolveTaskWorkspaceQuery): { workspace?: string } | { error: string } {
    const target = this.definitions.spec(agent);
    if (!target) return workspace === undefined ? {} : { workspace };
    return this.workspaces.taskWorkspace(
      this.definitions.root.repoDir,
      target,
      workspace,
    );
  }
}
