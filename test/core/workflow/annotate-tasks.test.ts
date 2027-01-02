import { describe, expect, it } from "vitest";
import type { Task } from "../../../src/core/task/domain/model/task.ts";
import type { TaskPlace } from "../../../src/core/task/domain/model/task-place.ts";
import { AnnotateTasksQuery } from "../../../src/core/workflow/queries/annotate-tasks/annotate-tasks.query.ts";
import { AnnotateTasksUseCase } from "../../../src/core/workflow/queries/annotate-tasks/annotate-tasks.use-case.ts";
import { ownerPlace, placesFake, stepPlace, task } from "./fakes.ts";

const annotate = (tasks: Task[], places: Record<string, TaskPlace> = {}) =>
  new AnnotateTasksUseCase(placesFake(places)).execute(
    new AnnotateTasksQuery(tasks),
  );

describe("AnnotateTasksUseCase", () => {
  it("reads the runs first and the text for a task that is in none", () => {
    const old = task("old");
    const oldStep = task("old-step", {
      parentTaskId: "old",
      agent: "reviewer",
    });
    const step = task("step", { input: "Workflow: dev-change\n\nBuild" });
    const owner = task("owner", { input: "Please do it" });
    const other = task("other");
    expect([
      ...annotate([old, oldStep, step, owner, other], {
        step: stepPlace("quick-change", "build"),
        owner: ownerPlace("quick-change", "spec-review"),
        other: ownerPlace("bug-hunt"),
      }),
    ]).toStrictEqual([
      ["old", { workflow: "dev-change" }],
      ["old-step", { workflow: "dev-change" }],
      ["step", { workflow: "quick-change", step: "build" }],
      ["owner", { workflow: "quick-change" }],
      ["other", { workflow: "bug-hunt" }],
    ]);
  });

  it("names an old workflow that no shape has", () => {
    const ghost = task("b", { input: "Workflow: ghost\n\nx" });
    expect([...annotate([ghost])]).toStrictEqual([
      ["b", { workflow: "ghost" }],
    ]);
  });

  it("leaves a task that is not a workflow run alone", () => {
    const plain = task("a", { input: "Please run Workflow: dev-change" });
    expect([...annotate([plain])]).toStrictEqual([]);
  });
});
