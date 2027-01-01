// What an agent alone says about the folder a task names for it (ADR 0073).
// Which repo a folder belongs to is the workspace gateway's.

import type { AgentSpec } from "./agent-spec.ts";
import { worksInFolder } from "./runner-kind.ts";

/**
 * Why a new task for `agent` may not name `requested`, or may not leave the
 * workspace out; null when the agent allows it.
 */
export function workspaceRefusal(
  agent: Pick<AgentSpec, "id" | "route" | "workspace">,
  requested: string | undefined,
): string | null {
  if (requested === undefined) {
    return worksInFolder(agent.route) && !agent.workspace
      ? `agent '${agent.id}' has no default workspace; name one of its workspaces`
      : null;
  }
  return worksInFolder(agent.route)
    ? null
    : `agent '${agent.id}' does not work in a folder`;
}
