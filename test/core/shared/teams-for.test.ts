// `teamsFor` reads the teams only for a `team:<id>` address, so what names a
// plain agent never touches the teams folder.
import { describe, expect, it } from "vitest";
import type { TeamLoad } from "../../../src/core/agent/domain/model/team.ts";
import type { Action } from "../../../src/core/domain/action.ts";
import { AgentConfigError } from "../../../src/core/shared/agent-config.error.ts";
import { teamsFor } from "../../../src/core/shared/teams-for.ts";

const LOAD: TeamLoad = {
  teams: [],
  errors: [new AgentConfigError("teams/dev/team.md", null, "broken")],
};
const LOADED = { teamsDir: "teams", load: LOAD };
const NOT_LOADED = { teamsDir: "teams", load: { teams: [], errors: [] } };

/** Definitions that count the reads of the teams. */
function definitions() {
  const defs = {
    teamsDir: "teams",
    reads: 0,
    teams(): TeamLoad {
      defs.reads += 1;
      return LOAD;
    },
  };
  return defs;
}

describe("teamsFor", () => {
  it("does not read the teams for a plain id", () => {
    const defs = definitions();
    expect(teamsFor(defs, "dev")).toEqual(NOT_LOADED);
    expect(defs.reads).toBe(0);
  });

  it("reads the teams once for team:<id>", () => {
    const defs = definitions();
    expect(teamsFor(defs, "team:dev")).toEqual(LOADED);
    expect(defs.reads).toBe(1);
  });

  it("reads the teams for a send_message to a team", () => {
    const defs = definitions();
    const action: Action = { kind: "send_message", to: "team:dev", body: "hi" };
    expect(teamsFor(defs, action)).toEqual(LOADED);
    expect(defs.reads).toBe(1);
  });

  it("reads the teams for a create_task for a team", () => {
    const defs = definitions();
    const action: Action = {
      kind: "create_task",
      agent: "team:dev",
      input: "do it",
    };
    expect(teamsFor(defs, action)).toEqual(LOADED);
    expect(defs.reads).toBe(1);
  });

  it("does not read the teams for a send_message to a plain id", () => {
    const defs = definitions();
    const action: Action = { kind: "send_message", to: "b", body: "hi" };
    expect(teamsFor(defs, action)).toEqual(NOT_LOADED);
    expect(defs.reads).toBe(0);
  });

  it("does not read the teams for an action that has no address", () => {
    const defs = definitions();
    expect(teamsFor(defs, { kind: "turn" })).toEqual(NOT_LOADED);
    expect(defs.reads).toBe(0);
  });
});
