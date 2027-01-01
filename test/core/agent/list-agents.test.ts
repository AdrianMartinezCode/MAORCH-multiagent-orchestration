import { describe, expect, it } from "vitest";
import { ListAgentsQuery } from "../../../src/core/agent/queries/list-agents/list-agents.query.ts";
import { ListAgentsUseCase } from "../../../src/core/agent/queries/list-agents/list-agents.use-case.ts";
import type { Caller } from "../../../src/core/shared/caller.ts";
import { anAgentSpec } from "../fakes/an-agent-spec.ts";
import { InMemoryAgentRepository } from "../fakes/in-memory-agent.repository.ts";

describe("ListAgentsUseCase", () => {
  const agents = (from: string[]) =>
    new InMemoryAgentRepository([
      {
        id: "a",
        spec: anAgentSpec({ id: "a", name: "A", acceptsTasksFrom: from }),
      },
    ]);
  const list = (caller: Caller, repository: InMemoryAgentRepository) =>
    new ListAgentsUseCase(repository).execute(
      new ListAgentsQuery(caller, "/repo"),
    );

  it("says whether each agent accepts tasks from the caller", () => {
    for (const [caller, from, accepts] of [
      ["boss", ["*"], true],
      ["boss", ["boss"], true],
      ["external:x", ["external:*"], true],
      ["boss", ["external:*"], false],
      ["boss", [], false],
    ] as const) {
      expect(list(caller, agents([...from]))).toMatchObject([
        { id: "a", name: "A", acceptsTasks: accepts },
      ]);
    }
  });

  it("passes the workspace to the repository", () => {
    const repository = agents([]);
    repository.put({
      id: "p.b",
      spec: anAgentSpec({ id: "p.b", repoDir: "/other" }),
      pluginId: "p",
    });
    expect(list("boss", repository).map((a) => a.id)).toEqual(["a"]);
  });
});
