import { describe, expect, it } from "vitest";
import type { Task } from "../../../src/core/task/domain/model/task.ts";
import { ListWorkflowsQuery } from "../../../src/core/workflow/queries/list-workflows/list-workflows.query.ts";
import { ListWorkflowsUseCase } from "../../../src/core/workflow/queries/list-workflows/list-workflows.use-case.ts";
import {
  entry,
  fakeWorkflows,
  listingOf,
  listWorkflowTasksOf,
  noShapes,
  placesFake,
  task,
} from "./fakes.ts";

const listing = listingOf({ workflows: [entry("dev-change"), entry("loop")] });

/** `naming` are the listed workflow tasks; `others` are only reached as parents. */
const list = (naming: Task[], others: Task[] = [], of = listing) =>
  new ListWorkflowsUseCase(
    listWorkflowTasksOf(naming, others),
    fakeWorkflows(of),
    placesFake(),
    noShapes,
  ).execute(new ListWorkflowsQuery());

describe("ListWorkflowsUseCase", () => {
  it("passes on every entry, with zero runs, and the listing's errors and unresolved names", () => {
    const full = listingOf({
      workflows: [entry("dev-change", { description: "d" })],
      errors: [{ file: "/w/x/WORKFLOW.md", message: "bad", dir: "/w/x" }],
      unresolved: [{ by: "agent:lead", name: "ghost" }],
    });
    expect(list([], [], full)).toStrictEqual({
      workflows: [{ ...full.workflows[0], runs: 0, running: 0 }],
      errors: full.errors,
      unresolved: full.unresolved,
    });
  });

  it("drops an unresolved name that a shape has, also behind its plugin's prefix", () => {
    const full = listingOf({
      unresolved: [
        { by: "agent:lead", name: "quick-change" },
        { by: "agent:acme.a", name: "acme.flow" },
        { by: "agent:lead", name: "ghost" },
      ],
    });
    const got = new ListWorkflowsUseCase(
      listWorkflowTasksOf([], []),
      fakeWorkflows(full),
      placesFake(),
      { ...noShapes, names: () => ["quick-change", "flow"] },
    ).execute(new ListWorkflowsQuery());
    expect(got.unresolved).toStrictEqual([{ by: "agent:lead", name: "ghost" }]);
  });

  it("counts runs and the open ones, not a step's own subtask", () => {
    const got = list([
      task("step", { parentTaskId: "open" }),
      task("open"),
      task("queued", { state: "submitted" }),
      task("done", { state: "completed" }),
      task("l", { input: "Workflow: loop\n\nx", state: "failed" }),
    ]);
    expect(got.workflows).toMatchObject([
      { name: "dev-change", runs: 3, running: 2 },
      { name: "loop", runs: 1, running: 0 },
    ]);
  });

  it("counts a prose request's task once as the run of its steps, open while it is", () => {
    const lead = task("lead", { input: "# Reorganise\n\nuse `dev-change`." });
    const step = { parentTaskId: "lead", state: "completed" as const };
    const got = list([task("s1", step), task("s2", step)], [lead]);
    expect(got.workflows[0]).toMatchObject({ runs: 1, running: 1 });
  });
});
