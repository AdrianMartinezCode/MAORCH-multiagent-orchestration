import { describe, expect, it } from "vitest";
import type { Team } from "../../../src/core/agent/domain/model/team.ts";
import type { LoadTeamsPort } from "../../../src/core/agent/ports/in/load-teams.port.ts";
import { ListTeamOverviewsQuery } from "../../../src/core/engine/list-team-overviews/list-team-overviews.query.ts";
import { ListTeamOverviewsUseCase } from "../../../src/core/engine/list-team-overviews/list-team-overviews.use-case.ts";
import { AgentConfigError } from "../../../src/core/shared/agent-config.error.ts";
import type { WorkflowEntry } from "../../../src/core/workflow/domain/model/workflow-listing.ts";
import type { WorkflowRepository } from "../../../src/core/workflow/ports/out/workflow.repository.ts";

const aTeam = (id: string): Team => ({
  id,
  name: id,
  description: "d",
  lead: "boss",
  members: ["boss"],
  workflowNames: [],
  charter: "",
  dir: `/r/teams/${id}`,
});

const entry = (name: string, attachedBy: string[]): WorkflowEntry => ({
  name,
  owner: "shared",
  attachedBy,
  dir: `/r/workflows/${name}`,
});

function useCaseWith(teams: Team[], entries: WorkflowEntry[] = []) {
  const reads: string[] = [];
  const loadTeams: LoadTeamsPort = {
    execute: () => {
      reads.push("teams");
      return {
        teams,
        errors: [new AgentConfigError("/r/teams/x/team.md", "lead", "bad")],
      };
    },
  };
  const workflows: Pick<WorkflowRepository, "workflows"> = {
    workflows: () => {
      reads.push("workflows");
      return { workflows: entries, errors: [], unresolved: [] };
    },
  };
  const useCase = new ListTeamOverviewsUseCase(loadTeams, workflows);
  return {
    overviews: () => useCase.execute(new ListTeamOverviewsQuery()),
    reads,
  };
}

describe("ListTeamOverviewsUseCase", () => {
  it("returns each valid team with the workflows attached to it", () => {
    const dev = aTeam("dev");
    const ops = aTeam("ops");
    const { overviews } = useCaseWith(
      [dev, ops],
      [
        entry("review", ["team:dev"]),
        entry("ship", ["agent:boss"]),
        entry("release", ["team:dev", "team:other"]),
      ],
    );

    expect(overviews()).toEqual([
      { team: dev, workflows: ["review", "release"] },
      { team: ops, workflows: [] },
    ]);
  });

  it("loads the teams before it lists the workflows", () => {
    const { overviews, reads } = useCaseWith([aTeam("dev")]);

    overviews();

    expect(reads).toEqual(["teams", "workflows"]);
  });
});
