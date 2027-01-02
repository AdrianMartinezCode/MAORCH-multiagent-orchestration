import { describe, expect, it, vi } from "vitest";
import type { Task } from "../../../src/core/task/domain/model/task.ts";
import { WorkflowNotFoundError } from "../../../src/core/workflow/domain/errors/workflow-not-found.error.ts";
import { FindRunStepsUseCase } from "../../../src/core/workflow/queries/find-run-steps/find-run-steps.use-case.ts";
import { FindWorkflowQuery } from "../../../src/core/workflow/queries/find-workflow/find-workflow.query.ts";
import { FindWorkflowUseCase } from "../../../src/core/workflow/queries/find-workflow/find-workflow.use-case.ts";
import {
  devChange,
  entry,
  fakeWorkflows,
  listingOf,
  listSubtasksOf,
  listWorkflowTasksOf,
  noShapes,
  placesFake,
  task,
} from "./fakes.ts";

const noKinds = () => undefined;

/** `all` is oldest first; its workflow tasks are listed newest first. */
const useCase = (
  all: Task[] = [],
  workflows = fakeWorkflows(),
  kinds: ConstructorParameters<typeof FindWorkflowUseCase>[3] = noKinds,
) => {
  const subtasks = listSubtasksOf(all);
  return new FindWorkflowUseCase(
    listWorkflowTasksOf(
      all.filter((t) => t.input.startsWith("Workflow: ")).reverse(),
      all,
    ),
    subtasks,
    workflows,
    kinds,
    new FindRunStepsUseCase(subtasks, workflows, kinds),
    placesFake(),
    noShapes,
  );
};

describe("FindWorkflowUseCase", () => {
  it("gives the first entry of the name with its body and steps", () => {
    const first = entry("dev-change");
    const listing = listingOf({
      workflows: [
        first,
        entry("dev-change", { owner: "team", ownerId: "dev", dir: "/w/two" }),
      ],
    });
    const got = useCase([], fakeWorkflows(listing)).execute(
      new FindWorkflowQuery("dev-change"),
    );
    expect(got.entry).toStrictEqual(first);
    expect(got.errors).toStrictEqual([]);
    expect(got.body).toBe(devChange.body);
    expect(got.steps.map((s) => s.id)).toStrictEqual([
      "spec",
      "build",
      "review",
      "fix",
    ]);
    expect(got.runs).toStrictEqual([]);
    expect(got.kindView).toBeUndefined();
  });

  it("lists the runs newest first with step, position and cost", () => {
    const old = task("old", {
      input: "Workflow: dev-change\n\nOld request",
      state: "completed",
      createdAt: "2026-12-01T00:00:00.000Z",
    });
    const now = task("now", {
      input:
        "Workflow: dev-change, file: spec.md\nWorkspace: /repo\n\nAdd a login page\nmore",
      costUsd: 0.5,
      budgetUsd: 2,
    });
    const child = task("child", { parentTaskId: "now", agent: "reviewer" });
    const other = task("other", { input: "Workflow: ghost\n\nx" });
    const got = useCase([old, now, child, other]).execute(
      new FindWorkflowQuery("dev-change"),
    );
    expect(got.runs).toStrictEqual([
      {
        task: "now",
        title: "Add a login page",
        state: "working",
        requestedBy: "human",
        costUsd: 0.5,
        budgetUsd: 2,
        step: "review",
        stepIndex: 3,
        steps: 4,
        thread: "task:now",
        createdAt: now.createdAt,
      },
      {
        task: "old",
        title: "Old request",
        state: "completed",
        requestedBy: "human",
        costUsd: 0,
        steps: 4,
        thread: "task:old",
        createdAt: old.createdAt,
      },
    ]);
  });

  it("gives a broken folder its own errors and no body, steps or kind view", () => {
    const listing = listingOf({
      workflows: [entry("broken")],
      errors: [
        { file: "/w/broken/a.md", message: "bad agent", dir: "/w/broken" },
        { file: "/w/x/a.md", message: "not mine", dir: "/w/x" },
      ],
    });
    const run = task("a", { input: "Workflow: broken\n\nx" });
    const got = useCase([run], fakeWorkflows(listing)).execute(
      new FindWorkflowQuery("broken"),
    );
    expect(got.errors).toStrictEqual(["bad agent"]);
    expect(got.body).toBe("");
    expect(got.steps).toStrictEqual([]);
    expect(got.kindView).toBeUndefined();
    expect(got.runs).toMatchObject([{ task: "a", steps: 0 }]);
  });

  it("rethrows an error of workflowSteps() that is not a broken folder's", () => {
    // With listing errors the count is the only call of workflowSteps().
    const errors = [{ file: "a.md", message: "bad", dir: "/w/dev-change" }];
    const workflows = fakeWorkflows(listingOf({ errors }));
    workflows.workflowSteps.mockImplementation(() => {
      throw new Error("boom");
    });
    // The run steps are stubbed: the count of steps is this query's own read.
    const own = new FindWorkflowUseCase(
      listWorkflowTasksOf([]),
      listSubtasksOf([]),
      workflows,
      noKinds,
      { execute: () => new Map() },
      placesFake(),
      noShapes,
    );
    const execute = () => own.execute(new FindWorkflowQuery("dev-change"));
    expect(execute).toThrow("boom");
  });

  it("rethrows an error of workflow() that is not a broken folder's", () => {
    const workflows = fakeWorkflows();
    workflows.workflow.mockImplementation(() => {
      throw new Error("boom");
    });
    const execute = () =>
      useCase([], workflows).execute(new FindWorkflowQuery("dev-change"));
    expect(execute).toThrow("boom");
  });

  it("refuses a name no workflow has", () => {
    const execute = () => useCase().execute(new FindWorkflowQuery("ghost"));
    expect(execute).toThrow(WorkflowNotFoundError);
    expect(execute).toThrow(
      expect.objectContaining({
        kind: "not_found",
        message: "no workflow 'ghost'",
      }),
    );
  });

  it("takes another kind's view of the workflow and its runs", () => {
    const view = vi.fn(() => ({ plans: 1 }));
    const run = task("a", { input: "Workflow: adaptive\n\nx" });
    const got = useCase([run], fakeWorkflows(), (kind) =>
      kind === "adaptive" ? { view } : undefined,
    ).execute(new FindWorkflowQuery("adaptive"));
    expect(got.kindView).toStrictEqual({ plans: 1 });
    expect(view).toHaveBeenCalledWith(
      expect.objectContaining({ name: "adaptive" }),
      got.runs,
    );
  });

  it("views a verification loop as its settings, files and loop runs", () => {
    const run = task("a", { input: "Workflow: loop\n\nx" });
    const child = (id: string, agent: string, file: string, over = {}) =>
      task(id, {
        parentTaskId: "a",
        agent,
        input: `Workflow: loop, file: ${file}, iteration: 1/3\n\nx`,
        ...over,
      });
    const got = useCase([
      run,
      child("m", "builder", "make.md", { state: "completed" }),
      child("v", "reviewer", "verify.md"),
    ]).execute(new FindWorkflowQuery("loop"));
    expect(got.runs).toMatchObject([
      { task: "a", step: "verify", stepIndex: 1, steps: 3 },
    ]);
    expect(got.kindView).toMatchObject({
      settings: {
        maxIterations: 3,
        onExhausted: "escalate",
        protectedPaths: [],
      },
      maker: { file: "make.md", agent: "builder" },
      verifiers: [{ file: "verify.md", agent: "reviewer", check: "model" }],
      runs: [
        {
          task: "a",
          maxIterations: 3,
          outcome: "running",
          chip: "verify 1/3",
          iterations: [{ n: 1, verdict: "pending" }],
        },
      ],
    });
  });
});
