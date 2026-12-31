import type { TeamEntry } from "../../domain/model/team-entry.ts";
import type { ListTeamsPort } from "../../ports/in/list-teams.port.ts";
import type { TeamRepository } from "../../ports/out/team.repository.ts";
import type { ListTeamsQuery } from "./list-teams.query.ts";

export class ListTeamsUseCase implements ListTeamsPort {
  constructor(private readonly teams: Pick<TeamRepository, "all">) {}

  execute({ agents, scoped }: ListTeamsQuery): TeamEntry[] {
    const { teams } = this.teams.all();
    return (
      scoped ? teams.filter((t) => agents.some((a) => a.id === t.lead)) : teams
    ).map((t) => ({
      id: t.id,
      name: t.name,
      description: t.description,
      lead: t.lead,
      members: t.members,
      acceptsTasks: agents.find((a) => a.id === t.lead)?.acceptsTasks ?? false,
    }));
  }
}
