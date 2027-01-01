import { expect, it } from "vitest";
import type { AgentSpec } from "../../../src/core/agent/domain/model/agent-spec.ts";
import { WorkspaceRefusedError } from "../../../src/core/task/domain/errors/workspace-refused.error.ts";
import type { TaskWorkspaceGateway } from "../../../src/core/task/ports/out/task-workspace.gateway.ts";
import { ResolveTaskWorkspaceQuery } from "../../../src/core/task/queries/resolve-task-workspace/resolve-task-workspace.query.ts";
import { ResolveTaskWorkspaceUseCase } from "../../../src/core/task/queries/resolve-task-workspace/resolve-task-workspace.use-case.ts";
import { anAgentSpec } from "../fakes/an-agent-spec.ts";

type Answer = ReturnType<TaskWorkspaceGateway["taskWorkspace"]>;

const spec = anAgentSpec();

/** Gives `answer` to every question, and keeps what it was asked. */
class FakeWorkspace implements Pick<TaskWorkspaceGateway, "taskWorkspace"> {
  readonly asked: [string, AgentSpec, string | undefined][] = [];

  constructor(private readonly answer: Answer) {}

  taskWorkspace(
    root: string,
    target: AgentSpec,
    requested: string | undefined,
  ): Answer {
    this.asked.push([root, target, requested]);
    return this.answer;
  }
}

function setup(answer: Answer) {
  const workspaces = new FakeWorkspace(answer);
  const useCase = new ResolveTaskWorkspaceUseCase(
    { execute: ({ id }) => (id === spec.id ? spec : null) },
    { definitionsDir: "/r", repoDir: "/r", serverRoot: "/r" },
    workspaces,
  );
  return { useCase, workspaces };
}

it("a loaded agent's workspace is what the workspace port answers", () => {
  const { useCase, workspaces } = setup({ workspace: "/repo" });
  const query = new ResolveTaskWorkspaceQuery("worker", "sub");
  expect(useCase.execute(query)).toStrictEqual({ workspace: "/repo" });
  expect(workspaces.asked).toEqual([["/r", spec, "sub"]]);
});

it("the workspace port's error is thrown", () => {
  const { useCase } = setup({ error: "not in a repo" });
  const query = new ResolveTaskWorkspaceQuery("worker", "sub");
  expect(() => useCase.execute(query)).toThrow(WorkspaceRefusedError);
  expect(() => useCase.execute(query)).toThrow(/^not in a repo$/);
});

it("no workspace from the port stays none, even when a folder was asked for", () => {
  const { useCase } = setup({});
  const query = new ResolveTaskWorkspaceQuery("worker", "sub");
  expect(useCase.execute(query)).toStrictEqual({});
});

it("an agent that does not load is left to the gate", () => {
  const { useCase, workspaces } = setup({ error: "must not be asked" });
  const asked = new ResolveTaskWorkspaceQuery("ghost", "sub");
  expect(useCase.execute(asked)).toStrictEqual({ workspace: "sub" });
  const none = new ResolveTaskWorkspaceQuery("ghost");
  expect(useCase.execute(none)).toStrictEqual({});
  expect(workspaces.asked).toEqual([]);
});
