import { describe, expect, it } from "vitest";
import type { Task } from "../../../src/core/task/domain/model/task.ts";
import { FindRunStepsUseCase } from "../../../src/core/workflow/queries/find-run-steps/find-run-steps.use-case.ts";
import { ListThreadWorkflowsQuery } from "../../../src/core/workflow/queries/list-thread-workflows/list-thread-workflows.query.ts";
import { ListThreadWorkflowsUseCase } from "../../../src/core/workflow/queries/list-thread-workflows/list-thread-workflows.use-case.ts";
import {
  fakeWorkflows,
  listSubtasksOf,
  listWorkflowTasksOf,
  task,
} from "./fakes.ts";

/** `newestFirst` is what the workflow tasks are listed as. */
const list = (newestFirst: Task[], threads: string[]) =>
  new ListThreadWorkflowsUseCase(
    listWorkflowTasksOf(newestFirst),
    new FindRunStepsUseCase(
      listSubtasksOf(newestFirst),
      fakeWorkflows(),
      () => undefined,
    ),
  ).execute(new ListThreadWorkflowsQuery(threads));

describe("ListThreadWorkflowsUseCase", () => {
  it("gives each thread the workflow and step of its newest workflow task", () => {
    const got = list(
      [
        task("new", { thread: "one", agent: "reviewer" }),
        task("old", { thread: "one", input: "Workflow: ghost\n\nx" }),
        task("other", { thread: "two" }),
      ],
      ["one", "two"],
    );
    expect(got).toStrictEqual(
      new Map([
        ["one", { workflow: "dev-change", step: "review" }],
        ["two", { workflow: "dev-change", step: "spec" }],
      ]),
    );
  });

  it("keeps the workflow and drops the step when the step is ambiguous", () => {
    const got = list([task("a", { thread: "one", agent: "builder" })], ["one"]);
    expect(got.get("one")).toStrictEqual({ workflow: "dev-change" });
  });

  it("leaves out threads not asked for and threads with no workflow task", () => {
    const got = list([task("a", { thread: "one" })], ["plain"]);
    expect(got.size).toBe(0);
  });
});
