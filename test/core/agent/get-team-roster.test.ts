import { describe, expect, it } from "vitest";
import type { Team } from "../../../src/core/agent/domain/model/team.ts";
import { GetTeamRosterQuery } from "../../../src/core/agent/queries/get-team-roster/get-team-roster.query.ts";
import { GetTeamRosterUseCase } from "../../../src/core/agent/queries/get-team-roster/get-team-roster.use-case.ts";
import { ListAgentListingsUseCase } from "../../../src/core/agent/queries/list-agent-listings/list-agent-listings.use-case.ts";
import { LoadTeamsUseCase } from "../../../src/core/agent/queries/load-teams/load-teams.use-case.ts";
import { AgentConfigError } from "../../../src/core/shared/agent-config.error.ts";
import { anAgentSpec } from "../fakes/an-agent-spec.ts";
import { InMemoryAgentRepository } from "../fakes/in-memory-agent.repository.ts";
import { InMemoryTeamRepository } from "../fakes/in-memory-team.repository.ts";

const team = (id: string, members: string[]): Team => ({
  id,
  name: id,
  description: "a team",
  lead: members[0] ?? "",
  members,
  workflowNames: [],
  charter: "",
  dir: `/r/teams/${id}`,
});

const teams = [team("t", ["lead", "dev"]), team("u", ["ops"])];
const error = new AgentConfigError("/r/teams/x/team.md", "lead", "bad");

function roster() {
  const folder = (id: string) => ({ id, spec: anAgentSpec({ id }) });
  return new GetTeamRosterUseCase(
    new LoadTeamsUseCase(new InMemoryTeamRepository(teams, [error])),
    new ListAgentListingsUseCase(
      new InMemoryAgentRepository([
        folder("zed"),
        folder("ops"),
        folder("lead"),
        { id: "broken", spec: null },
        folder("dev"),
        folder("alone"),
      ]),
    ),
  ).execute(new GetTeamRosterQuery());
}

describe("GetTeamRosterUseCase", () => {
  it("gives the teams and errors as loadTeams gives them", () => {
    expect(roster()).toMatchObject({ teams, errors: [error] });
  });

  it("lists in noTeam, sorted, every listing in no team's members, a broken one included", () => {
    expect(roster().noTeam).toEqual(["alone", "broken", "zed"]);
  });
});
