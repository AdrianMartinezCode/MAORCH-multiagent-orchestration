import { describe, expect, it } from "vitest";
import type { Task } from "../../../src/core/task/domain/model/task.ts";
import type {
  TaskPlace,
  ThreadOwnerTask,
} from "../../../src/core/task/domain/model/task-place.ts";
import { ListThreadWorkflowsQuery } from "../../../src/core/workflow/queries/list-thread-workflows/list-thread-workflows.query.ts";
import { ListThreadWorkflowsUseCase } from "../../../src/core/workflow/queries/list-thread-workflows/list-thread-workflows.use-case.ts";
import {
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
      old: { workflow: "dev-change" },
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

  it("gives each thread the workflow of its newest workflow task", () => {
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
        ["one", { workflow: "dev-change" }],
        ["two", { workflow: "dev-change" }],
      ]),
    );
  });

  it("leaves out threads not asked for and threads with no workflow task", () => {
    const got = list([task("a", { thread: "one" })], ["plain"]);
    expect(got.size).toBe(0);
  });
});
