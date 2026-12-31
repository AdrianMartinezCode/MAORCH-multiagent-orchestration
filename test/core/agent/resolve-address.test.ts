import { describe, expect, it } from "vitest";
import { UnknownTeamError } from "../../../src/core/agent/domain/errors/unknown-team.error.ts";
import { addressedTo } from "../../../src/core/agent/domain/model/team-address.ts";
import type { TeamRepository } from "../../../src/core/agent/ports/out/team.repository.ts";
import { ResolveAddressQuery } from "../../../src/core/agent/queries/resolve-address/resolve-address.query.ts";
import { ResolveAddressUseCase } from "../../../src/core/agent/queries/resolve-address/resolve-address.use-case.ts";
import type { Action } from "../../../src/core/gate/domain/model/action.ts";
import { AgentConfigError } from "../../../src/core/shared/agent-config.error.ts";
import { InMemoryTeamRepository } from "../fakes/in-memory-team.repository.ts";
import { refusal } from "../fakes/refusal.ts";

describe("ResolveAddressUseCase", () => {
  const broken = new AgentConfigError("/r/teams/x/team.md", "lead", "bad");
  const teams = new InMemoryTeamRepository(
    [
      {
        id: "t",
        name: "T",
        description: "a team",
        lead: "lead",
        members: ["lead"],
        workflowNames: [],
        charter: "",
        dir: "/r/teams/t",
      },
    ],
    [broken],
  );
  const resolve = (address: string, repository: TeamRepository = teams) =>
    new ResolveAddressUseCase(repository).execute(
      new ResolveAddressQuery(address),
    );

  it("resolves a plain id to itself without loading the teams", () => {
    let loads = 0;
    const counted: TeamRepository = {
      dir: teams.dir,
      all: () => {
        loads++;
        return teams.all();
      },
    };
    expect(resolve("worker", counted)).toEqual({ agent: "worker" });
    expect(loads).toBe(0);
  });

  it("resolves a team to its lead", () => {
    expect(resolve("team:t")).toEqual({ agent: "lead", team: "t" });
  });

  it("refuses an unknown team as invalid", () => {
    expect(() => resolve("team:no")).toThrow(UnknownTeamError);
    expect(() => resolve("team:no")).toThrow(
      expect.objectContaining({ kind: "invalid" }),
    );
    expect(refusal(() => resolve("team:no"))).toEqual([
      UnknownTeamError,
      "unknown team 'no'",
    ]);
  });

  it("says why a broken team file did not load", () => {
    expect(refusal(() => resolve("team:x"))).toEqual([
      UnknownTeamError,
      `unknown team 'x' (${broken.message})`,
    ]);
  });
});

describe("addressedTo", () => {
  const target = { agent: "lead", team: "t" };
  const message: Action = { kind: "send_message", to: "team:t", body: "hi" };
  const task: Action = { kind: "create_task", agent: "team:t", input: "do" };

  it("sends a message to the team's lead", () => {
    expect(addressedTo(message, target)).toEqual({ ...message, to: "lead" });
  });

  it("creates a task for the team's lead", () => {
    expect(addressedTo(task, target)).toEqual({ ...task, agent: "lead" });
  });

  it("leaves the action unchanged when the address named no team", () => {
    const plain: Action = { kind: "send_message", to: "worker", body: "hi" };
    expect(addressedTo(plain, { agent: "worker" })).toEqual(plain);
  });

  it("leaves another kind of action unchanged", () => {
    const turn: Action = { kind: "turn" };
    expect(addressedTo(turn, target)).toEqual(turn);
  });
});
