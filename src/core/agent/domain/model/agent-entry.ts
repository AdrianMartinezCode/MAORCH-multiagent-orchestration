import type { Caller } from "../../../shared/caller.ts";
import { isExternal } from "../../../shared/external-name.ts";
import type { AgentId, TeamId, TeamRole } from "./agent-id.ts";
import type { AgentSpec } from "./agent-spec.ts";

export type AgentEntry = {
  id: AgentId;
  name: string;
  description?: string;
  /** Whether the agent lists this caller (or `*`) in `accepts_tasks_from`. */
  acceptsTasks: boolean;
  /** Where a task works when it names no folder (ADR 0073). */
  workspace?: string;
  /** Folders a task may name, or lie inside. */
  workspaces?: string[];
  /** The team it belongs to and its role there (ADR 0096). */
  team?: TeamId;
  teamRole?: TeamRole;
};

/** Whether the agent lists `caller` (or `*`, or `external:*` for an outside one). */
function acceptsFrom(spec: AgentSpec, caller: Caller): boolean {
  return (spec.acceptsTasksFrom ?? []).some(
    (c) =>
      c === "*" ||
      c === caller ||
      (c === "external:*" && isExternal(caller)),
  );
}

export const AgentEntry = {
  /** `spec` as a list shows it to `caller`. */
  of(spec: AgentSpec, caller: Caller): AgentEntry {
    return {
      id: spec.id,
      name: spec.name,
      ...(spec.description && { description: spec.description }),
      ...(spec.workspace && { workspace: spec.workspace }),
      ...(spec.workspaces && { workspaces: spec.workspaces }),
      ...(spec.team && { team: spec.team, teamRole: spec.teamRole }),
      acceptsTasks: acceptsFrom(spec, caller),
    };
  },
};
