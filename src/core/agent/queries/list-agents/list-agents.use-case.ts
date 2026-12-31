import type { Definitions } from "../../../../ports/definitions.ts";
import type { Caller } from "../../../domain/caller.ts";
import type { AgentEntry } from "../../domain/model/agent-entry.ts";
import type { AgentSpec } from "../../domain/model/agent-spec.ts";
import type { ListAgentsPort } from "../../ports/in/list-agents.port.ts";
import type { ListAgentsQuery } from "./list-agents.query.ts";

/** Whether the agent lists `caller` (or `*`, or `external:*` for an outside one). */
function acceptsFrom(spec: AgentSpec, caller: Caller): boolean {
  return (spec.acceptsTasksFrom ?? []).some(
    (c) =>
      c === "*" ||
      c === caller ||
      (c === "external:*" && caller.startsWith("external:")),
  );
}

export class ListAgentsUseCase implements ListAgentsPort {
  constructor(private readonly definitions: Pick<Definitions, "specs">) {}

  execute({ caller, workspace }: ListAgentsQuery): AgentEntry[] {
    return this.definitions.specs(workspace).map((s) => ({
      id: s.id,
      name: s.name,
      ...(s.description && { description: s.description }),
      ...(s.workspace && { workspace: s.workspace }),
      ...(s.workspaces && { workspaces: s.workspaces }),
      ...(s.team && { team: s.team, teamRole: s.teamRole }),
      acceptsTasks: acceptsFrom(s, caller),
    }));
  }
}
