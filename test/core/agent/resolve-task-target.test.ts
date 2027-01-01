import { describe, expect, it } from "vitest";
import { AgentNotFoundError } from "../../../src/core/agent/domain/errors/agent-not-found.error.ts";
import { ResolveAddressUseCase } from "../../../src/core/agent/queries/resolve-address/resolve-address.use-case.ts";
import { ResolveTaskTargetQuery } from "../../../src/core/agent/queries/resolve-task-target/resolve-task-target.query.ts";
import { ResolveTaskTargetUseCase } from "../../../src/core/agent/queries/resolve-task-target/resolve-task-target.use-case.ts";
import { AgentConfigError } from "../../../src/core/shared/agent-config.error.ts";
import { anAgentSpec } from "../fakes/an-agent-spec.ts";
import { InMemoryAgentRepository } from "../fakes/in-memory-agent.repository.ts";
import { InMemoryTeamRepository } from "../fakes/in-memory-team.repository.ts";

describe("ResolveTaskTargetUseCase", () => {
  const broken = new AgentConfigError("/r/teams/x/team.md", "lead", "bad");
  const resolver = new ResolveTaskTargetUseCase(
    new InMemoryAgentRepository([
      { id: "worker", spec: anAgentSpec({ id: "worker" }) },
      { id: "lead", spec: anAgentSpec({ id: "lead" }) },
      { id: "broken", spec: null },
    ]),
    new ResolveAddressUseCase(
      new InMemoryTeamRepository(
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
      ),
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

  it("says why a broken team file did not load", async () => {
    await expect(resolve("team:x")).rejects.toThrow(AgentNotFoundError);
    await expect(resolve("team:x")).rejects.toThrow(broken.message);
  });

  it("resolves a broken agent that exists", async () => {
    expect(await resolve("broken")).toEqual({ agent: "broken" });
  });
});
