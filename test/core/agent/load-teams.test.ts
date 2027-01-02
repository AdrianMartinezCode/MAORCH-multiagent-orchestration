import { describe, expect, it } from "vitest";
import { LoadTeamsQuery } from "../../../src/core/agent/queries/load-teams/load-teams.query.ts";
import { LoadTeamsUseCase } from "../../../src/core/agent/queries/load-teams/load-teams.use-case.ts";
import { AgentConfigError } from "../../../src/core/shared/agent-config.error.ts";
import { InMemoryTeamRepository } from "../fakes/in-memory-team.repository.ts";

describe("LoadTeamsUseCase", () => {
  it("returns the teams and errors of the repository", () => {
    const team = {
      id: "t",
      name: "T",
      description: "a team",
      lead: "lead",
      members: ["lead"],
      workflowNames: [],
      charter: "",
      dir: "/r/teams/t",
    };
    const error = new AgentConfigError("/r/teams/x/team.md", "lead", "bad");
    const useCase = new LoadTeamsUseCase(
      new InMemoryTeamRepository([team], [error]),
    );

    expect(useCase.execute(new LoadTeamsQuery())).toEqual({
      teams: [team],
      errors: [error],
    });
  });
});
