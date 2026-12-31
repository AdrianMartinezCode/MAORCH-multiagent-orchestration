import { describe, expect, it } from "vitest";
import { AgentNotFoundError } from "../../../src/core/agent/domain/errors/agent-not-found.error.ts";
import { ResolveTaskTargetQuery } from "../../../src/core/agent/queries/resolve-task-target/resolve-task-target.query.ts";
import { ResolveTaskTargetUseCase } from "../../../src/core/agent/queries/resolve-task-target/resolve-task-target.use-case.ts";
import { anAgentSpec } from "../fakes/an-agent-spec.ts";
import { FakeDefinitions } from "../fakes/fake-definitions.ts";

describe("ResolveTaskTargetUseCase", () => {
  const resolver = new ResolveTaskTargetUseCase(
    new FakeDefinitions(
      [anAgentSpec({ id: "worker" }), anAgentSpec({ id: "lead" })],
      [
        {
          id: "t",
          name: "T",
          description: "a team",
          lead: "lead",
          members: ["lead"],
          workflowNames: [],
          charter: "",
          dir: "teams/t",
        },
      ],
    ),
  );
  const resolve = async (agent: string) =>
    resolver.execute(new ResolveTaskTargetQuery(agent));

  it("resolves an agent id to itself", async () => {
    expect(await resolve("worker")).toEqual({ agent: "worker" });
  });

  it("resolves a team to its lead", async () => {
    expect(await resolve("team:t")).toEqual({ agent: "lead", team: "t" });
  });

  it("refuses an unknown team or agent", async () => {
    await expect(resolve("team:no")).rejects.toThrow(AgentNotFoundError);
    await expect(resolve("team:no")).rejects.toThrow("unknown team 'no'");
    await expect(resolve("x")).rejects.toThrow("unknown agent 'x'");
  });
});
