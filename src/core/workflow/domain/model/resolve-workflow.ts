// Which folder a workflow name means (ADR 0108, 0110). An agent's name is its
// folder, else its team's, else the shared one; a team's name is the team's
// folder, else the shared one. The caller looks which of them holds one.
import { join } from "node:path";
import type { AgentId, TeamId } from "../../../agent/domain/model/agent-id.ts";
import { AgentConfigError } from "../../../shared/agent-config.error.ts";

export type WorkflowOwner =
  | { kind: "agent"; id: AgentId }
  | { kind: "team"; id: TeamId };

/** Where an owner keeps its workflows; `root` holds `agents/`, `teams/` and `workflows/`. */
export function workflowsDirOf(root: string, owner?: WorkflowOwner): string {
  if (!owner) return join(root, "workflows");
  return join(
    root,
    owner.kind === "agent" ? "agents" : "teams",
    owner.id,
    "workflows",
  );
}

/** A folder a name may mean, and whose it is. */
export type WorkflowFolder = {
  dir: string;
  owner: "agent" | "team" | "shared";
};

/** The folders `name` may mean, the first that holds it winning: `owners`', then the shared one. */
export function workflowCandidates(
  root: string,
  owners: WorkflowOwner[],
  name: string,
): WorkflowFolder[] {
  return [
    ...owners.map((owner) => ({
      dir: join(workflowsDirOf(root, owner), name),
      owner: owner.kind,
    })),
    { dir: join(workflowsDirOf(root), name), owner: "shared" },
  ];
}

/** What is wrong when no candidate holds `name`. */
export function workflowNotFound(
  root: string,
  owners: WorkflowOwner[],
  name: string,
): AgentConfigError {
  const first = owners[0];
  return new AgentConfigError(
    join(workflowsDirOf(root, first), name, "WORKFLOW.md"),
    "workflows",
    `workflow "${name}" is in none of ${owners.map((o) => `${o.kind}'s`).join(", ")} workflows/ nor the shared workflows/`,
  );
}
