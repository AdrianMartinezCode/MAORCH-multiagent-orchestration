import { describe, expect, it } from "vitest";
import { FindTargetQuery } from "../../../src/features/evals/queries/find-target/find-target.query.ts";
import { FindTargetUseCase } from "../../../src/features/evals/queries/find-target/find-target.use-case.ts";
import { anAgentSpec } from "../fakes/an-agent-spec.ts";
import { aTeam, FakeAgents, FakeTeams } from "./report-fakes.ts";

const find = (target: string) =>
  new FindTargetUseCase(
    new FakeAgents([anAgentSpec(), anAgentSpec({ id: "loner" })]),
    new FakeTeams([aTeam()]),
  ).execute(new FindTargetQuery(target));

describe("FindTargetUseCase", () => {
  it("gives a team that loads its lead", () => {
    expect(find("team:dev")).toEqual({ target: "team:dev", lead: "boss" });
  });

  it("gives an agent in a team that team's lead", () => {
    expect(find("worker")).toEqual({ target: "worker", lead: "boss" });
  });

  it("gives an agent in no team to ops", () => {
    expect(find("loner")).toEqual({ target: "loner", lead: "ops" });
  });

  it("answers null for an unknown team or agent", () => {
    expect(find("team:ghost")).toBeNull();
    expect(find("ghost")).toBeNull();
  });
});
