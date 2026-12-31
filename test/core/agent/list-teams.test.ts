import { describe, expect, it } from "vitest";
import type { Team } from "../../../src/core/agent/domain/model/team.ts";
import { ListTeamsQuery } from "../../../src/core/agent/queries/list-teams/list-teams.query.ts";
import { ListTeamsUseCase } from "../../../src/core/agent/queries/list-teams/list-teams.use-case.ts";
import { InMemoryTeamRepository } from "../fakes/in-memory-team.repository.ts";

describe("ListTeamsUseCase", () => {
  const team = (id: string, lead: string): Team => ({
    id,
    name: id.toUpperCase(),
    description: `team ${id}`,
    lead,
    members: [lead, "worker"],
    workflowNames: [],
    charter: "",
    dir: `/r/teams/${id}`,
  });
  const entry = (id: string, lead: string, acceptsTasks: boolean) => ({
    id,
    name: id.toUpperCase(),
    description: `team ${id}`,
    lead,
    members: [lead, "worker"],
    acceptsTasks,
  });
  const useCase = new ListTeamsUseCase(
    new InMemoryTeamRepository([
      team("open", "a"),
      team("closed", "b"),
      team("hidden", "c"),
    ]),
  );
  const agents = [
    { id: "a", name: "A", acceptsTasks: true },
    { id: "b", name: "B", acceptsTasks: false },
  ];
  const list = (scoped: boolean) =>
    useCase.execute(new ListTeamsQuery(agents, scoped));

  it("takes acceptsTasks from the lead, false for a lead not in agents", () => {
    expect(list(false)).toStrictEqual([
      entry("open", "a", true),
      entry("closed", "b", false),
      entry("hidden", "c", false),
    ]);
  });

  it("drops the teams whose lead is not in agents when scoped", () => {
    expect(list(true)).toStrictEqual([
      entry("open", "a", true),
      entry("closed", "b", false),
    ]);
  });
});
