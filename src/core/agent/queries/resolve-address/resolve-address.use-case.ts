import { UnknownTeamError } from "../../domain/errors/unknown-team.error.ts";
import {
  namesTeam,
  resolveTarget,
  type Target,
} from "../../domain/model/team-address.ts";
import type { ResolveAddressPort } from "../../ports/in/resolve-address.port.ts";
import type { TeamRepository } from "../../ports/out/team.repository.ts";
import type { ResolveAddressQuery } from "./resolve-address.query.ts";

export class ResolveAddressUseCase implements ResolveAddressPort {
  constructor(private readonly teams: TeamRepository) {}

  execute({ address }: ResolveAddressQuery): Target {
    // Loading the teams reads files, so only an address that names one does.
    const load = namesTeam(address)
      ? this.teams.all()
      : { teams: [], errors: [] };
    const target = resolveTarget({ teamsDir: this.teams.dir, load }, address);
    if ("error" in target) throw new UnknownTeamError(target.error);
    return target;
  }
}
