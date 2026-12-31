import { describe, expect, it } from "vitest";
import { ListAgentsQuery } from "../../../src/core/agent/queries/list-agents/list-agents.query.ts";
import { ListAgentsUseCase } from "../../../src/core/agent/queries/list-agents/list-agents.use-case.ts";
import type { Caller } from "../../../src/core/domain/caller.ts";
import { anAgentSpec } from "../fakes/an-agent-spec.ts";
import { FakeDefinitions } from "../fakes/fake-definitions.ts";

describe("ListAgentsUseCase", () => {
  const definitions = (from: string[]) =>
    new FakeDefinitions([
      anAgentSpec({ id: "a", name: "A", acceptsTasksFrom: from }),
    ]);
  const list = (caller: Caller, fake: FakeDefinitions) =>
    new ListAgentsUseCase(fake).execute(new ListAgentsQuery(caller, "/repo"));

  it("says whether each agent accepts tasks from the caller", () => {
    for (const [caller, from, accepts] of [
      ["boss", ["*"], true],
      ["boss", ["boss"], true],
      ["external:x", ["external:*"], true],
      ["boss", ["external:*"], false],
      ["boss", [], false],
    ] as const) {
      expect(list(caller, definitions([...from]))).toMatchObject([
        { id: "a", name: "A", acceptsTasks: accepts },
      ]);
    }
  });

  it("passes the workspace to the definitions", () => {
    const fake = definitions([]);
    list("boss", fake);
    expect(fake.askedWorkspaces).toEqual(["/repo"]);
  });
});
