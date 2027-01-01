import { expect, it } from "vitest";
import { WorkspaceRefusedError } from "../../../src/core/task/domain/errors/workspace-refused.error.ts";
import type { TaskWorkspaceGateway } from "../../../src/core/task/ports/out/task-workspace.gateway.ts";
import { ResolveTaskWorkspaceQuery } from "../../../src/core/task/queries/resolve-task-workspace/resolve-task-workspace.query.ts";
import { ResolveTaskWorkspaceUseCase } from "../../../src/core/task/queries/resolve-task-workspace/resolve-task-workspace.use-case.ts";
import { anAgentSpec } from "../fakes/an-agent-spec.ts";

type Answer = ReturnType<TaskWorkspaceGateway["repoTop"]>;

/** Gives `answer` to every question, and keeps what it was asked. */
class FakeWorkspace implements TaskWorkspaceGateway {
  readonly asked: [string, string][] = [];

  constructor(private readonly answer: Answer) {}

  repoTop(root: string, path: string): Answer {
    this.asked.push([root, path]);
    return this.answer;
  }
}

function setup(answer: Answer, spec = anAgentSpec()) {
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
  expect(workspaces.asked).toEqual([["/r", "sub"]]);
});

it("the workspace port's error is thrown", () => {
  const { useCase } = setup({ error: "not in a repo" });
  const query = new ResolveTaskWorkspaceQuery("worker", "sub");
  expect(() => useCase.execute(query)).toThrow(WorkspaceRefusedError);
  expect(() => useCase.execute(query)).toThrow(/^not in a repo$/);
});

it("no folder asked for stays none, and the port is not asked", () => {
  const spec = anAgentSpec({ workspace: "/repo" });
  const { useCase, workspaces } = setup({ error: "must not be asked" }, spec);
  const query = new ResolveTaskWorkspaceQuery("worker");
  expect(useCase.execute(query)).toStrictEqual({});
  expect(workspaces.asked).toEqual([]);
});

it("the agent's own refusal is thrown without asking the port", () => {
  const spec = anAgentSpec({ route: "provider" });
  const { useCase, workspaces } = setup({ workspace: "/repo" }, spec);
  const query = new ResolveTaskWorkspaceQuery("worker", "sub");
  expect(() => useCase.execute(query)).toThrow(WorkspaceRefusedError);
  expect(() => useCase.execute(query)).toThrow(
    /^agent 'worker' does not work in a folder$/,
  );
  expect(workspaces.asked).toEqual([]);
});

it("an agent that does not load is left to the gate", () => {
  const { useCase, workspaces } = setup({ error: "must not be asked" });
  const asked = new ResolveTaskWorkspaceQuery("ghost", "sub");
  expect(useCase.execute(asked)).toStrictEqual({ workspace: "sub" });
  const none = new ResolveTaskWorkspaceQuery("ghost");
  expect(useCase.execute(none)).toStrictEqual({});
  expect(workspaces.asked).toEqual([]);
});
