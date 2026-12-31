import type {
  Team,
  TeamLoad,
} from "../../../src/core/agent/domain/model/team.ts";
import type { TeamRepository } from "../../../src/core/agent/ports/out/team.repository.ts";
import type { AgentConfigError } from "../../../src/core/shared/agent-config.error.ts";

export class InMemoryTeamRepository implements TeamRepository {
  readonly dir = "/r/teams";

  constructor(
    private readonly teams: Team[],
    private readonly errors: AgentConfigError[] = [],
  ) {}

  put(team: Team): void {
    const at = this.teams.findIndex((t) => t.id === team.id);
    if (at < 0) this.teams.push(team);
    else this.teams[at] = team;
  }

  all(): TeamLoad {
    return { teams: [...this.teams], errors: [...this.errors] };
  }
}
