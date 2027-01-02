import { describe, expect, it } from "vitest";
import type { Team } from "../../../src/core/agent/domain/model/team.ts";
import type { LoadTeamsPort } from "../../../src/core/agent/ports/in/load-teams.port.ts";
import { ListTeamOverviewsQuery } from "../../../src/core/engine/list-team-overviews/list-team-overviews.query.ts";
import { ListTeamOverviewsUseCase } from "../../../src/core/engine/list-team-overviews/list-team-overviews.use-case.ts";
import { AgentConfigError } from "../../../src/core/shared/agent-config.error.ts";
import type { ShapeSummary } from "../../../src/core/workflow/domain/model/shape-runs.ts";
import type { ShapeRunsReader } from "../../../src/core/workflow/ports/out/shape-runs.reader.ts";
import { shape } from "../workflow/fakes.ts";

const aTeam = (id: string, workflowNames: string[] = []): Team => ({
  id,
  name: id,
  description: "d",
  lead: "boss",
  members: ["boss"],
  workflowNames,
  charter: "",
  dir: `/r/teams/${id}`,
});

function useCaseWith(teams: Team[], shapes: ShapeSummary[] = []) {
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
  const shapeRuns: Pick<ShapeRunsReader, "shapes"> = {
    shapes: () => {
      reads.push("workflows");
      return shapes;
    },
  };
  const useCase = new ListTeamOverviewsUseCase(loadTeams, shapeRuns);
  return {
    overviews: () => useCase.execute(new ListTeamOverviewsQuery()),
    reads,
  };
}

describe("ListTeamOverviewsUseCase", () => {
  it("returns each valid team with the shapes its `workflows:` names", () => {
    const dev = aTeam("dev", ["release", "review", "ghost"]);
    const ops = aTeam("ops");
    const mix = aTeam("audio.mix", ["change"]);
    const { overviews } = useCaseWith(
      [dev, ops, mix],
      [shape("audio.change"), shape("release"), shape("review"), shape("ship")],
    );

    expect(overviews()).toEqual([
      { team: dev, workflows: ["release", "review"] },
      { team: ops, workflows: [] },
      { team: mix, workflows: ["audio.change"] },
    ]);
  });

  it("loads the teams before it lists the workflows", () => {
    const { overviews, reads } = useCaseWith([aTeam("dev")]);

    overviews();

    expect(reads).toEqual(["teams", "workflows"]);
  });
});
