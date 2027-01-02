import type { TeamLoad } from "../../domain/model/team.ts";
import type { LoadTeamsPort } from "../../ports/in/load-teams.port.ts";
import type { TeamRepository } from "../../ports/out/team.repository.ts";
import type { LoadTeamsQuery } from "./load-teams.query.ts";

export class LoadTeamsUseCase implements LoadTeamsPort {
  constructor(private readonly teams: Pick<TeamRepository, "all">) {}

  execute(_query: LoadTeamsQuery): TeamLoad {
    return this.teams.all();
  }
}
