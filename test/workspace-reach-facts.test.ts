// The facts behind workspace reach (ADR 0164): plugin_repo/2 from a plugin
// agent's repo, acting_workspace/1 from the task facts, and the workspace a
// caller acts in.
import { describe, expect, it } from "vitest";
import { agentFacts, contextFacts } from "../src/adapters/out/swipl/facts.ts";
import type { AgentSpec } from "../src/core/agent/domain/model/agent-spec.ts";
import type { Task } from "../src/core/task/domain/model/task.ts";
import { actingWorkspace } from "../src/core/task/domain/model/task-workspace.ts";
import { FindDelegationFactsQuery } from "../src/core/task/queries/find-delegation-facts/find-delegation-facts.query.ts";
import { FindDelegationFactsUseCase } from "../src/core/task/queries/find-delegation-facts/find-delegation-facts.use-case.ts";
import type { Repositories } from "../src/main/repositories.ts";

const spec = (id: string, extra: Partial<AgentSpec> = {}) =>
  ({
    id,
    route: "claude-code",
    canMessage: [],
    bash: [],
    ...extra,
  }) as unknown as AgentSpec;

const task = (id: string, workspace?: string): Task =>
  ({
    id,
    agent: "a",
    requestedBy: "human",
    ...(workspace && { workspace }),
  }) as unknown as Task;

const store = (...tasks: Task[]) =>
  ({
    tasks: {
      get: (id: string) => tasks.find((t) => t.id === id) ?? null,
      ofThread: (thread: string) =>
        tasks.find((t) => `task:${t.id}` === thread) ?? null,
      chain: (id: string) => tasks.filter((t) => t.id === id),
      openCount: () => 0,
      children: () => [],
    },
  }) as unknown as Pick<Repositories, "tasks">;

const delegationFacts = (
  { tasks }: Pick<Repositories, "tasks">,
  thread: string,
) =>
  new FindDelegationFactsUseCase(tasks).execute(
    new FindDelegationFactsQuery("builder", thread),
  );

describe("plugin_repo/2", () => {
  it("is one fact per plugin, from its agents' repo", () => {
    const facts = agentFacts([
      spec("audio.mixer", { plugin: "audio", repoDir: "/nowhere/audio" }),
      spec("audio.helper", { plugin: "audio", repoDir: "/nowhere/audio" }),
      spec("text.x", { plugin: "text", repoDir: "/nowhere/text" }),
      spec("builder"),
    ]).filter((f) => f.name === "plugin_repo");
    expect(facts).toEqual([
      { name: "plugin_repo", args: ["audio", "/nowhere/audio"] },
      { name: "plugin_repo", args: ["text", "/nowhere/text"] },
    ]);
  });

  it("has none for core's agents", () => {
    const facts = agentFacts([spec("builder")]);
    expect(facts.some((f) => f.name === "plugin_repo")).toBe(false);
  });
});

describe("acting_workspace/1", () => {
  it("comes from the task facts' workspace", () => {
    const facts = contextFacts({
      agent: "builder",
      action: { kind: "turn" },
      task: { workspace: "/nowhere/audio" },
    });
    expect(facts).toContainEqual({
      name: "acting_workspace",
      args: ["/nowhere/audio"],
    });
  });

  it("is absent without one", () => {
    const facts = contextFacts({
      agent: "builder",
      action: { kind: "turn" },
      task: { depth: 0 },
    });
    expect(facts.some((f) => f.name === "acting_workspace")).toBe(false);
  });
});

describe("the workspace a caller acts in", () => {
  it("is the task's workspace", () => {
    const s = store(task("t_1", "/nowhere/audio"));
    expect(
      actingWorkspace(s.tasks.ofThread("task:t_1"), {
        workspace: "/nowhere/core",
      }),
    ).toBe("/nowhere/audio");
    expect(delegationFacts(s, "task:t_1").workspace).toBe("/nowhere/audio");
  });

  it("is the agent's default workspace when the task names none", () => {
    const s = store(task("t_1"));
    expect(
      actingWorkspace(s.tasks.ofThread("task:t_1"), {
        workspace: "/nowhere/core",
      }),
    ).toBe("/nowhere/core");
    expect(delegationFacts(s, "task:t_1").workspace).toBeUndefined();
  });

  it("is none outside any task", () => {
    const s = store(task("t_1", "/nowhere/audio"));
    expect(
      actingWorkspace(s.tasks.ofThread("thread-7"), {
        workspace: "/nowhere/core",
      }),
    ).toBeUndefined();
    expect(
      actingWorkspace(s.tasks.ofThread("task:t_9"), {
        workspace: "/nowhere/core",
      }),
    ).toBeUndefined();
  });
});
