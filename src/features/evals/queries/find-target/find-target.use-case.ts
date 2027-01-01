// An agent or team as a target of the evals team: whether it loads and who
// leads it.

import { namesTeam } from "../../../../core/agent/domain/model/team-address.ts";
import type { FindAgentPort } from "../../../../core/agent/ports/in/find-agent.port.ts";
import type { LoadTeamsPort } from "../../../../core/agent/ports/in/load-teams.port.ts";
import { FindAgentQuery } from "../../../../core/agent/queries/find-agent/find-agent.query.ts";
import { LoadTeamsQuery } from "../../../../core/agent/queries/load-teams/load-teams.query.ts";
import { owningLead, type TargetOwner } from "../../domain/model/proposal.ts";
import type { FindTargetPort } from "../../ports/in/find-target.port.ts";
import type { FindTargetQuery } from "./find-target.query.ts";

export class FindTargetUseCase implements FindTargetPort {
  constructor(
    private readonly findAgent: FindAgentPort,
    private readonly loadTeams: LoadTeamsPort,
  ) {}

  execute({ target }: FindTargetQuery): TargetOwner | null {
    if (
      !namesTeam(target) &&
      this.findAgent.execute(new FindAgentQuery(target)) === null
    ) {
      return null;
    }
    const { teams } = this.loadTeams.execute(new LoadTeamsQuery());
    const lead = owningLead(teams, target);
    return lead === null ? null : { target, lead };
  }
}
