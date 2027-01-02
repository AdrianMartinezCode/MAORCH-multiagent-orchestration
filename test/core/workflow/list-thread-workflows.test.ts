import { describe, expect, it } from "vitest";
import type { Task } from "../../../src/core/task/domain/model/task.ts";
import type {
  TaskPlace,
  ThreadOwnerTask,
} from "../../../src/core/task/domain/model/task-place.ts";
import { FindRunStepsUseCase } from "../../../src/core/workflow/queries/find-run-steps/find-run-steps.use-case.ts";
import { ListThreadWorkflowsQuery } from "../../../src/core/workflow/queries/list-thread-workflows/list-thread-workflows.query.ts";
import { ListThreadWorkflowsUseCase } from "../../../src/core/workflow/queries/list-thread-workflows/list-thread-workflows.use-case.ts";
import {
  fakeWorkflows,
  listSubtasksOf,
  listWorkflowTasksOf,
  ownerPlace,
  placesFake,
  stepPlace,
  task,
} from "./fakes.ts";

/** `newestFirst` is what the workflow tasks are listed as. */
const list = (
  newestFirst: Task[],
  threads: string[],
  places: Record<string, TaskPlace> = {},
  owners: Record<string, ThreadOwnerTask> = {},
) =>
  new ListThreadWorkflowsUseCase(
    listWorkflowTasksOf(newestFirst),
    new FindRunStepsUseCase(
      listSubtasksOf(newestFirst),
      fakeWorkflows(),
      () => undefined,
    ),
    placesFake(places, owners),
  ).execute(new ListThreadWorkflowsQuery(threads));

describe("ListThreadWorkflowsUseCase", () => {
  it("reads the runs first and the text for a thread that is in none", () => {
    const got = list(
      [
        task("old", { thread: "old" }),
        task("step", { thread: "step" }),
        task("other", { thread: "other" }),
        task("before", { thread: "owner" }),
      ],
      ["old", "step", "other", "owner", "prose"],
      {
        step: stepPlace("quick-change", "build"),
        other: ownerPlace("bug-hunt"),
        own: ownerPlace("spec-review"),
        late: ownerPlace("dev-change"),
      },
      {
        owner: { task: "own", createdAt: "2027-01-01T00:00:01.000Z" },
        prose: { task: "late", createdAt: "2027-01-01T00:00:00.000Z" },
      },
    );
    expect(Object.fromEntries(got)).toStrictEqual({
      old: { workflow: "dev-change", step: "spec" },
      step: {
        workflow: "quick-change",
        step: "build",
        title: "build · quick-change",
      },
      other: { workflow: "bug-hunt" },
      owner: { workflow: "spec-review" },
      prose: { workflow: "dev-change" },
    });
  });

  // A step of a folder workflow is in no run: its parent and agent tell of it.
  it("labels an old step's task by its text and agent", () => {
    const got = list(
      [
        task("step", {
          thread: "step",
          agent: "reviewer",
          parentTaskId: "run",
          input: "Workflow: dev-change, file: review.md\nCheck it",
        }),
        task("run", { thread: "run" }),
      ],
      ["step"],
    );
    expect(Object.fromEntries(got)).toStrictEqual({
      step: { workflow: "dev-change", step: "review" },
    });
  });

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
