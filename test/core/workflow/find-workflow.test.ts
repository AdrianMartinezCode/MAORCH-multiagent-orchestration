import { describe, expect, it } from "vitest";
import type { Task } from "../../../src/core/task/domain/model/task.ts";
import { WorkflowNotFoundError } from "../../../src/core/workflow/domain/errors/workflow-not-found.error.ts";
import type { WorkflowRun } from "../../../src/core/workflow/domain/model/workflow-run.ts";
import { FindWorkflowQuery } from "../../../src/core/workflow/queries/find-workflow/find-workflow.query.ts";
import { FindWorkflowUseCase } from "../../../src/core/workflow/queries/find-workflow/find-workflow.use-case.ts";
import {
  listWorkflowTasksOf,
  placesFake,
  recommending,
  shape,
  shapesFake,
  task,
} from "./fakes.ts";

const run = (id: string, createdAt: string): WorkflowRun => ({
  task: id,
  title: id,
  state: "working",
  requestedBy: "human",
  costUsd: 0,
  step: "build",
  stepIndex: 1,
  steps: 2,
  thread: `task:${id}`,
  createdAt,
});

const find = (name: string, naming: Task[] = [], shapes = shapesFake()) => {
  const by = recommending({ lead: ["dev-change"] }, { dev: ["dev-change"] });
  return new FindWorkflowUseCase(
    listWorkflowTasksOf(naming),
    by.listings,
    by.teams,
    placesFake(),
    shapes,
  ).execute(new FindWorkflowQuery(name));
};

describe("FindWorkflowUseCase", () => {
  it("gives a shape with its steps, its runs and who names it", () => {
    const dev = shape("dev-change", ["build:builder", "check"], { runs: 1 });
    const runs = [run("new", "2027-01-02T00:00:00.000Z")];
    expect(find("dev-change", [], shapesFake([dev], runs))).toStrictEqual({
      entry: {
        name: "dev-change",
        owner: "shared",
        description: "dev-change shape",
        steps: 2,
        attachedBy: ["agent:lead", "team:dev"],
      },
      steps: dev.steps,
      runs,
    });
  });

  it("puts a shape's runs and the old runs of its name in one list, newest first", () => {
    const old = (id: string, day: string) =>
      task(id, { createdAt: `2027-01-${day}T00:00:00.000Z` });
    const got = find(
      "dev-change",
      [old("after", "03"), old("before", "01")],
      shapesFake(
        [shape("dev-change")],
        [run("graph", "2027-01-02T00:00:00.000Z")],
      ),
    );
    expect(got.runs.map((r) => r.task)).toStrictEqual([
      "after",
      "graph",
      "before",
    ]);
  });

  it("gives the old runs of a name no shape has, with no step", () => {
    const now = task("now", {
      input:
        "Workflow: gone, file: spec.md\nWorkspace: /repo\n\nAdd a login page\nmore",
      costUsd: 0.5,
      budgetUsd: 2,
    });
    const other = task("other", { input: "Workflow: ghost\n\nx" });
    expect(find("gone", [now, other])).toStrictEqual({
      entry: { name: "gone", owner: "shared", steps: 0, attachedBy: [] },
      steps: [],
      runs: [
        {
          task: "now",
          title: "Add a login page",
          state: "working",
          requestedBy: "human",
          costUsd: 0.5,
          budgetUsd: 2,
          steps: 0,
          thread: "task:now",
          createdAt: now.createdAt,
        },
      ],
    });
  });

  it("refuses a name that no shape and no old run has", () => {
    const execute = () => find("ghost", [task("a")]);
    expect(execute).toThrow(WorkflowNotFoundError);
    expect(execute).toThrow(
      expect.objectContaining({
        kind: "not_found",
        message: "no workflow 'ghost'",
      }),
    );
  });
});
