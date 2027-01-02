// The agents and teams a graph may name, as the core lists them to an agent: a
// plugin's only from a folder inside its repo (ADR 0164).
import type { ListAgentsPort } from "../../../../../core/agent/ports/in/list-agents.port.ts";
import type { ListTeamsPort } from "../../../../../core/agent/ports/in/list-teams.port.ts";
import { ListAgentsQuery } from "../../../../../core/agent/queries/list-agents/list-agents.query.ts";
import { ListTeamsQuery } from "../../../../../core/agent/queries/list-teams/list-teams.query.ts";
import type { ShapeActor } from "../../../domain/model/shape-access.ts";
import type {
  ShapeParts,
  ShapePartsReader,
} from "../../../ports/out/shape-parts.reader.ts";

export class CoreShapePartsReader implements ShapePartsReader {
  constructor(
    private readonly listAgents: ListAgentsPort,
    private readonly listTeams: ListTeamsPort,
  ) {}

  usableBy(actor: ShapeActor, workspace?: string): ShapeParts {
    const caller = actor.kind === "agent" ? actor.agent : "human";
    const agents = this.listAgents.execute(
      new ListAgentsQuery(caller, workspace),
    );
    const teams = this.listTeams.execute(
      new ListTeamsQuery(agents, workspace !== undefined),
    );
    return {
      agents: agents.map((a) => a.id),
      teams: teams.map((t) => `team:${t.id}`),
    };
  }
}
